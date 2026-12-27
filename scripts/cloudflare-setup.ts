/**
 * Configures one environment's public/admin Worker pair in the Beyond Physical Fitness
 * Cloudflare account: whole-host admin Access, runtime secrets, a private
 * admin placeholder until its first deploy, and optionally Workers Builds commands.
 *
 *   node scripts/cloudflare-setup.ts dev                    # dry run: lists changes only
 *   node scripts/cloudflare-setup.ts production --apply --admin-email owner@example.com
 *   node scripts/cloudflare-setup.ts production --apply --configure-builds
 *
 * Safe to rerun: it only changes what is missing or different. See docs/content-editor.md.
 */
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  cloudflareEnvironments,
  type CloudflareEnvironmentName,
} from "../cloudflare-environments.ts";

const accountId = "c77537b7d9000450bab3006336f2f1f8";
const accessTeamDomain = "https://falling-mud-a83d.cloudflareaccess.com";
const tokenPermissions =
  "Access: Apps and Policies Edit, Access: Organizations, Identity Providers, and Groups Write, Workers Scripts Edit and (with --configure-builds) Workers Builds Configuration Edit for the Beyond Physical Fitness account. Builds rejects account-owned tokens, so create it under My Profile → API Tokens";

const environmentSetup = {
  dev: {
    accessAppName: "Beyond Physical Fitness – Dev Admin",
    accessPolicyName: "Beyond Physical Fitness – Dev Editors",
    adminHost: "admin-dev.beyondphysicalfitness.com",
    buildTarget: "",
  },
  production: {
    accessAppName: "Beyond Physical Fitness – Admin",
    accessPolicyName: "Beyond Physical Fitness – Production Editors",
    adminHost: "admin.beyondphysicalfitness.com",
    buildTarget: "BPF_DEPLOY_TARGET=production ",
  },
} as const;

const serviceTokenSecret = "BPF_CONTENT_SERVICE_TOKEN";
const shopifyTokenSecret = "SHOPIFY_STOREFRONT_ACCESS_TOKEN";
const accessTeamSecret = "CF_ACCESS_TEAM_DOMAIN";
const accessAudSecret = "CF_ACCESS_AUD";
type SecretName =
  | typeof serviceTokenSecret
  | typeof shopifyTokenSecret
  | typeof accessTeamSecret
  | typeof accessAudSecret;

const placeholderModule =
  'export default { fetch: () => new Response("Not deployed yet", { status: 503 }) };';

export type Api = (method: string, path: string, body?: unknown) => Promise<unknown>;

type BuildCommands = { build_command: string; deploy_command: string };
type BuildEnvironmentVariables = Record<
  string,
  { is_secret: boolean; value: string | null } | null
>;
type BuildSettings = Partial<BuildCommands> & {
  build_token_uuid?: string;
  root_directory?: string;
  build_caching_enabled?: boolean;
  path_includes?: string[];
  path_excludes?: string[];
  environment_variables?: BuildEnvironmentVariables;
};
type BuildConfig = {
  git_repository: {
    repo_id: string;
    repo_name: string;
    provider_type: string;
    provider_account_id: string;
    provider_account_name: string;
    grant_id?: string | null;
    branch: string;
  };
  production_settings: BuildSettings;
  previews_enabled: boolean;
  previews_base_config?: BuildSettings;
};
type WorkerState = {
  name: string;
  id: string;
  deployed: boolean;
  workersDev: boolean;
  previewUrls: boolean;
  secrets: string[];
  previewSecrets: string[];
  /** Null when not connected to Workers Builds, or not read (without --configure-builds). */
  build: BuildConfig | null;
};
type AccessApp = {
  id: string;
  name: string;
  aud: string;
  destinations?: { type?: string; uri?: string; worker_id?: string }[];
  self_hosted_domains?: string[];
};
type AccessIdentityProvider = { id: string; name: string; type: string };
type AccessRule = Record<string, unknown>;
type AccessPolicy = {
  id: string;
  name: string;
  reusable?: boolean;
  decision?: string;
  include?: AccessRule[];
  exclude?: AccessRule[];
  require?: AccessRule[];
};

export type SetupState = {
  environment: CloudflareEnvironmentName;
  public: WorkerState;
  admin: WorkerState;
  accessApp: AccessApp | null;
  identityProviders: AccessIdentityProvider[];
  accessPolicies: AccessPolicy[];
};

type SecretUpdate = {
  label: string;
  worker: string;
  scope: "worker" | "previews";
  names: SecretName[];
};
type BuildUpdate = { label: string; method: "POST" | "PATCH"; path: string; body: object };

export type SetupPlan = {
  createAccessProvider: boolean;
  createAccessPolicy: boolean;
  createAccessApp: boolean;
  clearAdminSecrets: SecretName[];
  uploadAdminPlaceholder: boolean;
  /** workers.dev stays off; Preview URLs open only where Access already protects them. */
  adminPreviewUrls: boolean;
  setAdminUrls: boolean;
  secrets: SecretUpdate[];
  builds: BuildUpdate[];
  warnings: string[];
  blockers: string[];
};

export type PlanOptions = {
  adminEmails: string[];
  configureBuilds: boolean;
  rotateServiceToken: boolean;
  shopifyToken: string | undefined;
};

class CloudflareError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export { CloudflareError };

// Secret texts a request submits, so error output can never repeat them.
function submittedSecrets(body: unknown): string[] {
  if (typeof body !== "object" || body === null || body instanceof FormData) return [];
  const { type, text } = body as { type?: unknown; text?: unknown };
  const own = type === "secret_text" && typeof text === "string" && text ? [text] : [];
  return [...own, ...Object.values(body).flatMap(submittedSecrets)];
}

export function cloudflareApi(token: string, fetchImpl: typeof fetch = fetch): Api {
  return async (method, path, body) => {
    // Preview Base settings live on the Worker resource and use JSON Merge Patch, so other
    // Preview variables and secrets stay unchanged.
    const merge = method === "PATCH" && path.startsWith("/workers/workers/");
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    let payload: BodyInit | undefined;
    if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined) {
      headers["Content-Type"] = merge ? "application/merge-patch+json" : "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}${path}`,
      { method, headers, ...(payload === undefined ? {} : { body: payload }) },
    );
    const json = (await response.json().catch(() => null)) as {
      success?: boolean;
      result?: unknown;
      errors?: { code: number; message: string }[];
    } | null;
    if (response.ok && json?.success) return json.result;
    // Provider messages may echo submitted values, so secret-bearing requests report only
    // error codes, and known secrets are removed from any remaining text.
    const secrets = submittedSecrets(body);
    const details = [token, ...secrets]
      .filter(Boolean)
      .reduce(
        (text, secret) => text.replaceAll(secret, "[redacted]"),
        (json?.errors ?? [])
          .map((e) => (secrets.length > 0 ? String(e.code) : `${e.code} ${e.message}`))
          .join("; "),
      );
    const hint =
      response.status === 401 || response.status === 403
        ? ` Check CLOUDFLARE_API_TOKEN has ${tokenPermissions}.`
        : "";
    throw new CloudflareError(
      `${method} ${path} failed (HTTP ${response.status}${details ? `: ${details}` : ""}).${hint}`,
      response.status,
    );
  };
}

async function orNotFound<T>(request: Promise<unknown>): Promise<T | null> {
  try {
    return (await request) as T;
  } catch (error) {
    if (error instanceof CloudflareError && error.status === 404) return null;
    throw error;
  }
}

// The list is paged (20 per page by default), so read every page; a same-named policy on a
// later page must still block reuse.
async function listAccessPolicies(api: Api): Promise<AccessPolicy[]> {
  const pageSize = 1000;
  const policies: AccessPolicy[] = [];
  for (let page = 1; ; page++) {
    const batch = (await api(
      "GET",
      `/access/policies?page=${page}&per_page=${pageSize}`,
    )) as AccessPolicy[];
    policies.push(...batch);
    if (batch.length < pageSize) return policies;
  }
}

async function readWorker(
  api: Api,
  name: string,
  readBuilds: boolean,
): Promise<WorkerState | null> {
  const worker = await orNotFound<{
    id: string;
    subdomain?: { enabled?: boolean; previews_enabled?: boolean };
    previews_base_config?: { env?: Record<string, { type: string }> };
  }>(api("GET", `/workers/workers/${name}`));
  if (!worker) return null;
  const [secrets, build] = await Promise.all([
    orNotFound<{ name: string }[]>(api("GET", `/workers/scripts/${name}/secrets`)),
    // Builds settings need an extra token permission, so they are read only when configuring.
    readBuilds ? orNotFound<BuildConfig>(api("GET", `/builds/workers/${worker.id}`)) : null,
  ]);
  return {
    name,
    id: worker.id,
    // A Worker created without code has no script yet, so its secrets cannot be listed.
    deployed: secrets !== null,
    workersDev: Boolean(worker.subdomain?.enabled),
    previewUrls: Boolean(worker.subdomain?.previews_enabled),
    secrets: (secrets ?? []).map((secret) => secret.name),
    previewSecrets: Object.entries(worker.previews_base_config?.env ?? {})
      .filter(([, binding]) => binding.type === "secret_text")
      .map(([name]) => name),
    build,
  };
}

export async function readState(
  api: Api,
  environment: CloudflareEnvironmentName,
  { configureBuilds = false }: { configureBuilds?: boolean } = {},
): Promise<SetupState> {
  const workers = cloudflareEnvironments[environment];
  const appName = environmentSetup[environment].accessAppName;
  const [publicWorker, adminWorker, apps, identityProviders, accessPolicies] = await Promise.all([
    readWorker(api, workers.publicWorker, configureBuilds),
    readWorker(api, workers.adminWorker, configureBuilds),
    api("GET", `/access/apps?exact=true&name=${encodeURIComponent(appName)}`) as Promise<
      AccessApp[]
    >,
    api("GET", "/access/identity_providers") as Promise<AccessIdentityProvider[]>,
    listAccessPolicies(api),
  ]);
  if (!publicWorker || !adminWorker) {
    const missing = [
      ...(publicWorker ? [] : [workers.publicWorker]),
      ...(adminWorker ? [] : [workers.adminWorker]),
    ];
    throw new Error(
      `Nothing was changed: create ${missing.join(" and ")} in the Beyond Physical Fitness account first. The public Worker must already be deployed; the admin Worker may be empty.`,
    );
  }
  return {
    environment,
    public: publicWorker,
    admin: adminWorker,
    accessApp: apps.find((app) => app.name === appName) ?? null,
    identityProviders,
    accessPolicies,
  };
}

function buildCommand(environment: CloudflareEnvironmentName, app: "public" | "admin") {
  return `${environmentSetup[environment].buildTarget}bun run build:${app}`;
}

function sameCommands(current: BuildSettings | undefined, wanted: BuildSettings) {
  return (
    current?.build_command === wanted.build_command &&
    current?.deploy_command === wanted.deploy_command
  );
}

function sameEnvironmentVariables(
  current: BuildEnvironmentVariables | undefined,
  wanted: BuildEnvironmentVariables | undefined,
) {
  return Object.entries(wanted ?? {}).every(([name, wantedValue]) => {
    const currentValue = current?.[name];
    return (
      wantedValue !== null &&
      currentValue?.is_secret === wantedValue.is_secret &&
      currentValue.value === wantedValue.value
    );
  });
}

function settingsPatch(current: BuildSettings | undefined, wanted: BuildSettings) {
  if (!sameCommands(current, wanted)) return { ...wanted };
  if (!sameEnvironmentVariables(current?.environment_variables, wanted.environment_variables)) {
    return { environment_variables: wanted.environment_variables };
  }
  return {};
}

function buildPatch(
  current: BuildConfig,
  branch: string,
  production: BuildSettings,
  previews: BuildSettings | null,
) {
  const patch: Record<string, unknown> = {};
  if (current.git_repository.branch !== branch) patch["git_repository"] = { branch };
  const productionPatch = settingsPatch(current.production_settings, production);
  if (Object.keys(productionPatch).length > 0) {
    patch["production_settings"] = productionPatch;
  }
  if (previews) {
    if (!current.previews_enabled || !sameCommands(current.previews_base_config, previews)) {
      if (!current.previews_enabled) patch["previews_enabled"] = true;
      // Cloudflare rejects a first-time Previews setup that omits any build setting. Previews
      // keep the settings they already have; production's fill in only what is missing.
      const base = current.previews_base_config;
      const settings = current.production_settings;
      patch["previews_base_config"] = {
        ...previews,
        build_token_uuid: base?.build_token_uuid ?? settings.build_token_uuid,
        root_directory: base?.root_directory ?? settings.root_directory ?? "/",
        build_caching_enabled:
          base?.build_caching_enabled ?? settings.build_caching_enabled ?? true,
        path_includes: base?.path_includes ?? settings.path_includes ?? ["*"],
        path_excludes: base?.path_excludes ?? settings.path_excludes ?? [],
      };
    } else {
      const previewPatch = settingsPatch(current.previews_base_config, previews);
      if (Object.keys(previewPatch).length > 0) {
        patch["previews_base_config"] = previewPatch;
      }
    }
  } else if (current.previews_enabled) {
    patch["previews_enabled"] = false;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

// Cloudflare applies Previews Base changes only to Previews created afterwards.
function stalePreviews(worker: string, kept: string) {
  return `Existing ${worker} Previews keep ${kept}. Delete each one listed for ${worker} in the Cloudflare dashboard with \`npx wrangler preview delete --worker-name ${worker} --name <preview-name>\` so the next push rebuilds it from the Previews Base.`;
}

function planBuilds(
  state: SetupState,
  blockers: string[],
  warnings: string[],
  adminPreviewUrls: boolean,
): BuildUpdate[] {
  const { environment } = state;
  const { branch, previews } = cloudflareEnvironments[environment];
  const publicBuild = state.public.build;
  if (!publicBuild) {
    blockers.push(
      `Connect ${state.public.name} to GitHub in Workers → Settings → Build first; the admin Worker reuses that connection.`,
    );
    return [];
  }

  const publicCommands = { build_command: buildCommand(environment, "public") };
  const adminProduction = {
    build_command: buildCommand(environment, "admin"),
    deploy_command:
      "bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json",
    environment_variables: {
      BPF_ADMIN_PREVIEW_URLS_ENABLED: {
        is_secret: false,
        value: String(adminPreviewUrls),
      },
    },
  };
  // Previews share the dev D1, so they never apply a branch's unmerged migrations.
  const adminPreviews = {
    build_command: adminProduction.build_command,
    deploy_command: "npx wrangler preview --config apps/admin/.output/server/wrangler.json",
    environment_variables: adminProduction.environment_variables,
  };
  const updates: BuildUpdate[] = [];

  const publicPatch = buildPatch(
    publicBuild,
    branch,
    {
      ...publicCommands,
      deploy_command: "npx wrangler deploy --config apps/public/.output/server/wrangler.json",
    },
    previews
      ? {
          ...publicCommands,
          deploy_command: "npx wrangler preview --config apps/public/.output/server/wrangler.json",
        }
      : null,
  );
  if (publicPatch) {
    updates.push({
      label: state.public.name,
      method: "PATCH",
      path: `/builds/workers/${state.public.id}`,
      body: publicPatch,
    });
    if ("previews_base_config" in publicPatch) {
      warnings.push(stalePreviews(state.public.name, "their previous build settings"));
    }
  }

  if (state.admin.build) {
    const adminPatch = buildPatch(
      state.admin.build,
      branch,
      adminProduction,
      previews ? adminPreviews : null,
    );
    if (adminPatch) {
      updates.push({
        label: state.admin.name,
        method: "PATCH",
        path: `/builds/workers/${state.admin.id}`,
        body: adminPatch,
      });
      if ("previews_base_config" in adminPatch && state.admin.build.previews_enabled) {
        warnings.push(stalePreviews(state.admin.name, "their previous build settings"));
      }
    }
  } else {
    const { grant_id: grantId, ...repository } = publicBuild.git_repository;
    const settings = publicBuild.production_settings;
    updates.push({
      label: state.admin.name,
      method: "POST",
      path: "/builds/workers",
      body: {
        script_tag: state.admin.id,
        git_repository: { ...repository, branch, ...(grantId ? { grant_id: grantId } : {}) },
        production_settings: {
          ...adminProduction,
          build_token_uuid: settings.build_token_uuid,
          root_directory: settings.root_directory ?? "/",
          build_caching_enabled: settings.build_caching_enabled ?? true,
          path_includes: settings.path_includes ?? ["*"],
          path_excludes: settings.path_excludes ?? [],
        },
        previews_enabled: previews,
        previews_base_config: {
          ...adminPreviews,
          build_token_uuid: settings.build_token_uuid,
          root_directory: settings.root_directory ?? "/",
          build_caching_enabled: settings.build_caching_enabled ?? true,
          path_includes: settings.path_includes ?? ["*"],
          path_excludes: settings.path_excludes ?? [],
        },
      },
    });
  }
  if (updates.some((update) => update.label === state.admin.name)) {
    warnings.push(
      `The ${state.admin.name} deploy runs \`bun run db:migrate\`, so its Workers Builds API token (Settings → Build; this script reuses ${state.public.name}'s when connecting) needs Workers Scripts Edit and D1 Edit. Cloudflare's generated build token lacks D1 Edit. This build token is separate from CLOUDFLARE_API_TOKEN.`,
    );
  }
  return updates;
}

// Cloudflare ignores the deprecated self_hosted_domains once an app has destinations.
function coversWholeHost(app: AccessApp, host: string) {
  if (app.destinations?.length) {
    return app.destinations.some(
      (destination) => destination.type === "public" && destination.uri?.toLowerCase() === host,
    );
  }
  return app.self_hosted_domains?.some((domain) => domain.toLowerCase() === host) ?? false;
}

function coversAdminPreviews(app: AccessApp, adminId: string) {
  return (
    app.destinations?.some(
      (destination) => destination.type === "preview_worker" && destination.worker_id === adminId,
    ) ?? false
  );
}

function ruleEmail(rule: AccessRule) {
  const selector = rule["email"];
  if (Object.keys(rule).length !== 1 || typeof selector !== "object" || selector === null) {
    return undefined;
  }
  const { email } = selector as { email?: unknown };
  return typeof email === "string" ? email.toLowerCase() : undefined;
}

function allowsExactly(policy: AccessPolicy, adminEmails: string[]) {
  const wanted = new Set(adminEmails.map((email) => email.toLowerCase()));
  const allowed = new Set((policy.include ?? []).map(ruleEmail));
  return (
    policy.decision === "allow" &&
    !policy.require?.length &&
    !policy.exclude?.length &&
    wanted.size > 0 &&
    allowed.size === wanted.size &&
    [...allowed].every((email) => email !== undefined && wanted.has(email))
  );
}

// An interrupted run can leave the named policy behind, so a new Access app reuses it only
// when it is the only one and allows exactly the requested addresses.
function existingEditorPolicy(state: SetupState, adminEmails: string[]) {
  const { accessPolicyName } = environmentSetup[state.environment];
  const [policy, ...others] = state.accessPolicies.filter(
    (candidate) => candidate.name === accessPolicyName && candidate.reusable !== false,
  );
  return {
    exists: policy !== undefined,
    match: policy && others.length === 0 && allowsExactly(policy, adminEmails) ? policy : undefined,
  };
}

export function planSetup(state: SetupState, options: PlanOptions): SetupPlan {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const createAccessApp = state.accessApp === null;
  const setup = environmentSetup[state.environment];
  if (!state.public.deployed) {
    blockers.push(
      `Deploy ${state.public.name} before running setup: its secrets cannot be set until it has code, and this script never uploads code to the public Worker.`,
    );
  }
  const identityProvider = state.identityProviders.find(
    (provider) => provider.type === "onetimepin",
  );
  const editorPolicy = existingEditorPolicy(state, options.adminEmails);
  const createAccessProvider = createAccessApp && identityProvider === undefined;
  const createAccessPolicy = createAccessApp && !editorPolicy.exists;
  if (createAccessApp && options.adminEmails.length === 0) {
    blockers.push(
      "The Access app does not exist yet: pass --admin-email for each person allowed into the editor.",
    );
  } else if (createAccessApp && editorPolicy.exists && !editorPolicy.match) {
    blockers.push(
      `Reusable Access policy "${setup.accessPolicyName}" already exists, but it is not one allow policy for exactly the --admin-email addresses with no other rules. Review it under Zero Trust → Access → Policies, then delete it or pass its exact addresses; this script never edits existing policies.`,
    );
  }
  const accessApp = state.accessApp;
  if (accessApp && !coversWholeHost(accessApp, setup.adminHost)) {
    (options.configureBuilds ? blockers : warnings).push(
      `Protect the entire ${setup.adminHost} hostname in the existing Zero Trust Access application before configuring builds or routing traffic. Keep its identity provider and policies.`,
    );
  }
  const { previews } = cloudflareEnvironments[state.environment];
  const previewsProtected =
    createAccessApp || (accessApp !== null && coversAdminPreviews(accessApp, state.admin.id));
  if (previews && !previewsProtected) {
    (options.configureBuilds ? blockers : warnings).push(
      `Add a preview_worker destination for ${state.admin.name} (Worker ID ${state.admin.id}) to the existing Zero Trust Access application before configuring builds, so admin Previews require the same sign-in. Keep its identity provider and policies.`,
    );
  }
  const adminPreviewUrls = previews && previewsProtected;

  // The admin Worker is written last so it acts as the sentinel: any interrupted run leaves
  // it without a secret, and the next run regenerates the value for every target.
  const targets = [
    {
      label: `${state.public.name} (Production)`,
      worker: state.public.name,
      scope: "worker" as const,
      present: state.public.secrets,
      admin: false,
      serviceToken: true,
    },
    ...(previews
      ? [
          {
            label: `${state.public.name} (Previews Base)`,
            worker: state.public.name,
            scope: "previews" as const,
            present: state.public.previewSecrets,
            admin: false,
            serviceToken: true,
          },
          // Service bindings never reach a Preview, so admin Previews need no service token.
          {
            label: `${state.admin.name} (Previews Base)`,
            worker: state.admin.name,
            scope: "previews" as const,
            present: state.admin.previewSecrets,
            admin: true,
            serviceToken: false,
          },
        ]
      : []),
    {
      label: state.admin.name,
      worker: state.admin.name,
      scope: "worker" as const,
      present: state.admin.secrets,
      admin: true,
      serviceToken: true,
    },
  ];
  // The pair must share one value, and existing values cannot be read back, so any gap
  // (including a not-yet-deployed admin Worker) generates a new value for every target.
  const newServiceToken =
    options.rotateServiceToken ||
    targets.some((t) => t.serviceToken && !t.present.includes(serviceTokenSecret));
  const secrets = targets
    .map(({ present, admin, serviceToken, ...target }) => {
      const names: SecretName[] = [];
      if (serviceToken && newServiceToken) names.push(serviceTokenSecret);
      if (!admin && !present.includes(shopifyTokenSecret)) names.push(shopifyTokenSecret);
      if (admin && !present.includes(accessTeamSecret)) names.push(accessTeamSecret);
      if (admin && (createAccessApp || !present.includes(accessAudSecret)))
        names.push(accessAudSecret);
      return { ...target, names };
    })
    .filter((target) => target.names.length > 0);
  if (secrets.some((t) => t.names.includes(shopifyTokenSecret)) && !options.shopifyToken) {
    blockers.push(
      `Set the ${shopifyTokenSecret} environment variable to this store's Headless public Storefront token.`,
    );
  }
  // Values cannot be read back, so remove the admin copy before replacing it elsewhere.
  const clearAdminSecrets: SecretName[] = [];
  if (newServiceToken && state.admin.secrets.includes(serviceTokenSecret)) {
    clearAdminSecrets.push(serviceTokenSecret);
  }
  if (createAccessApp && state.admin.secrets.includes(accessAudSecret)) {
    clearAdminSecrets.push(accessAudSecret);
  }
  if (clearAdminSecrets.includes(serviceTokenSecret)) {
    warnings.push(
      `Published content on ${state.public.name} is unavailable while ${serviceTokenSecret} is replaced, from removing the old value until the new one reaches ${state.admin.name}. Apply during a maintenance window; if the run stops early, rerun setup to restore it.`,
    );
  }
  if (newServiceToken && state.public.previewSecrets.includes(serviceTokenSecret)) {
    warnings.push(
      stalePreviews(
        state.public.name,
        `the previous ${serviceTokenSecret} and cannot load published content`,
      ),
    );
  }
  if (createAccessApp && state.admin.previewSecrets.includes(accessAudSecret)) {
    warnings.push(
      stalePreviews(state.admin.name, `the previous ${accessAudSecret} and reject every sign-in`),
    );
  }
  const builds = options.configureBuilds
    ? planBuilds(state, blockers, warnings, adminPreviewUrls)
    : [];

  return {
    createAccessProvider,
    createAccessPolicy,
    createAccessApp,
    clearAdminSecrets,
    uploadAdminPlaceholder: !state.admin.deployed,
    adminPreviewUrls,
    setAdminUrls: state.admin.workersDev || state.admin.previewUrls !== adminPreviewUrls,
    secrets,
    builds,
    warnings,
    blockers,
  };
}

function describeBuild(update: BuildUpdate) {
  const body = update.body as {
    git_repository?: { branch?: string };
    production_settings?: Partial<BuildCommands>;
    previews_enabled?: boolean;
    previews_base_config?: Partial<BuildCommands>;
  };
  const parts: string[] = [];
  if (body.git_repository?.branch) parts.push(`branch ${body.git_repository.branch}`);
  if (body.production_settings?.build_command) {
    parts.push(
      `build "${body.production_settings.build_command}"`,
      `deploy "${body.production_settings.deploy_command}"`,
    );
  }
  if (body.previews_enabled !== undefined) {
    parts.push(`Previews ${body.previews_enabled ? "on" : "off"}`);
  }
  if (update.method === "PATCH" && body.previews_base_config?.build_command) {
    parts.push(`Preview build "${body.previews_base_config.build_command}"`);
  }
  const action =
    update.method === "POST" ? "Connect Workers Builds for" : "Update Workers Builds for";
  return `${action} ${update.label}: ${parts.join(", ")}.`;
}

export function describePlan(state: SetupState, plan: SetupPlan, options: PlanOptions): string[] {
  const setup = environmentSetup[state.environment];
  const lines: string[] = [];
  if (plan.clearAdminSecrets.length > 0) {
    lines.push(
      `Remove ${plan.clearAdminSecrets.join(", ")} from ${state.admin.name} first, so an interrupted run is repaired by rerunning.`,
    );
  }
  if (plan.createAccessProvider) {
    lines.push("Create the Email PIN sign-in provider.");
  }
  if (plan.createAccessPolicy) {
    lines.push(
      `Create reusable Access policy "${setup.accessPolicyName}", allowing ${options.adminEmails.length} email address(es).`,
    );
  }
  if (plan.createAccessApp) {
    lines.push(
      `Create Access app "${setup.accessAppName}" for ${setup.adminHost}${plan.adminPreviewUrls ? ` and ${state.admin.name} Previews` : ""}, using Email PIN and the reusable policy.`,
    );
  }
  if (plan.uploadAdminPlaceholder) {
    lines.push(
      `Upload a private placeholder to ${state.admin.name} (returns 503) so its secrets can be set before the first build.`,
    );
  }
  if (plan.setAdminUrls || plan.uploadAdminPlaceholder) {
    lines.push(
      `Turn workers.dev off and preview URLs ${plan.adminPreviewUrls ? "on" : "off"} for ${state.admin.name}.`,
    );
  }
  for (const update of plan.secrets) {
    lines.push(`Set ${update.names.join(", ")} on ${update.label}.`);
  }
  for (const update of plan.builds) lines.push(describeBuild(update));
  return lines;
}

async function uploadPlaceholder(api: Api, worker: string) {
  const form = new FormData();
  form.set(
    "metadata",
    new Blob(
      [JSON.stringify({ main_module: "placeholder.mjs", compatibility_date: "2026-01-01" })],
      {
        type: "application/json",
      },
    ),
  );
  form.set(
    "placeholder.mjs",
    new Blob([placeholderModule], { type: "application/javascript+module" }),
    "placeholder.mjs",
  );
  await api("PUT", `/workers/scripts/${worker}`, form);
}

export type ApplyInputs = {
  adminEmails: string[];
  shopifyToken: string | undefined;
  generateServiceToken: () => string;
  log: (line: string) => void;
};

export async function applyPlan(
  api: Api,
  state: SetupState,
  plan: SetupPlan,
  inputs: ApplyInputs,
): Promise<void> {
  if (plan.blockers.length > 0) {
    throw new Error(`Nothing was changed:\n- ${plan.blockers.join("\n- ")}`);
  }
  const setup = environmentSetup[state.environment];

  if (plan.clearAdminSecrets.length > 0) {
    await api("PATCH", `/workers/scripts/${state.admin.name}/secrets-bulk`, {
      secrets: Object.fromEntries(plan.clearAdminSecrets.map((name) => [name, null])),
    });
    inputs.log(`Removed ${plan.clearAdminSecrets.join(", ")} from ${state.admin.name}.`);
  }
  let identityProvider = state.identityProviders.find((provider) => provider.type === "onetimepin");
  let accessPolicy = existingEditorPolicy(state, inputs.adminEmails).match;
  if (plan.createAccessProvider) {
    const createdProvider = await api("POST", "/access/identity_providers", {
      name: "Email PIN",
      type: "onetimepin",
      config: {},
    });
    if (
      typeof createdProvider !== "object" ||
      createdProvider === null ||
      !("id" in createdProvider) ||
      typeof createdProvider.id !== "string" ||
      createdProvider.id.length === 0
    ) {
      throw new Error("Cloudflare did not return an ID for the Email PIN sign-in provider.");
    }
    identityProvider = { id: createdProvider.id, name: "Email PIN", type: "onetimepin" };
    inputs.log("Created the Email PIN sign-in provider.");
  }
  if (plan.createAccessPolicy) {
    const createdPolicy = await api("POST", "/access/policies", {
      name: environmentSetup[state.environment].accessPolicyName,
      decision: "allow",
      include: inputs.adminEmails.map((email) => ({ email: { email } })),
      exclude: [],
      require: [],
    });
    if (
      typeof createdPolicy !== "object" ||
      createdPolicy === null ||
      !("id" in createdPolicy) ||
      typeof createdPolicy.id !== "string" ||
      createdPolicy.id.length === 0
    ) {
      throw new Error("Cloudflare did not return an ID for the reusable Access policy.");
    }
    accessPolicy = {
      id: createdPolicy.id,
      name: environmentSetup[state.environment].accessPolicyName,
      reusable: true,
    };
    inputs.log(
      `Created reusable Access policy "${environmentSetup[state.environment].accessPolicyName}".`,
    );
  }

  let aud = state.accessApp?.aud;
  if (plan.createAccessApp) {
    if (!identityProvider || !accessPolicy) {
      throw new Error("Email PIN provider or a matching reusable Access policy is missing.");
    }
    const createdApp = await api("POST", "/access/apps", {
      type: "self_hosted",
      name: setup.accessAppName,
      domain: setup.adminHost,
      destinations: [
        { type: "public", uri: setup.adminHost },
        ...(plan.adminPreviewUrls ? [{ type: "preview_worker", worker_id: state.admin.id }] : []),
      ],
      allowed_idps: [identityProvider.id],
      session_duration: "8h",
      http_only_cookie_attribute: true,
      policies: [{ id: accessPolicy.id, precedence: 1 }],
    });
    if (
      typeof createdApp !== "object" ||
      createdApp === null ||
      !("aud" in createdApp) ||
      typeof createdApp.aud !== "string" ||
      createdApp.aud.length === 0
    ) {
      throw new Error("Cloudflare did not return an audience for the Access application.");
    }
    aud = createdApp.aud;
    inputs.log(`Created Access app "${setup.accessAppName}".`);
  }

  if (plan.uploadAdminPlaceholder) {
    await uploadPlaceholder(api, state.admin.name);
    inputs.log(`Uploaded a private placeholder to ${state.admin.name}.`);
  }
  if (plan.setAdminUrls || plan.uploadAdminPlaceholder) {
    await api("POST", `/workers/scripts/${state.admin.name}/subdomain`, {
      enabled: false,
      previews_enabled: plan.adminPreviewUrls,
    });
    inputs.log(
      `workers.dev is off and preview URLs are ${plan.adminPreviewUrls ? "on" : "off"} for ${state.admin.name}.`,
    );
  }

  const needsServiceToken = plan.secrets.some((t) => t.names.includes(serviceTokenSecret));
  const values: Record<SecretName, string | undefined> = {
    [serviceTokenSecret]: needsServiceToken ? inputs.generateServiceToken() : undefined,
    [shopifyTokenSecret]: inputs.shopifyToken,
    [accessTeamSecret]: accessTeamDomain,
    [accessAudSecret]: aud,
  };
  for (const update of plan.secrets) {
    const entries = update.names.map((name) => {
      const text = values[name];
      if (!text) throw new Error(`No value is available for ${name} on ${update.label}.`);
      return [name, text] as const;
    });
    if (update.scope === "worker") {
      await api("PATCH", `/workers/scripts/${update.worker}/secrets-bulk`, {
        secrets: Object.fromEntries(
          entries.map(([name, text]) => [name, { name, type: "secret_text", text }]),
        ),
      });
    } else {
      await api("PATCH", `/workers/workers/${update.worker}`, {
        previews_base_config: {
          env: Object.fromEntries(
            entries.map(([name, text]) => [name, { type: "secret_text", text }]),
          ),
        },
      });
    }
    inputs.log(`Set ${update.names.join(", ")} on ${update.label}.`);
  }

  for (const update of plan.builds) {
    await api(update.method, update.path, update.body);
    inputs.log(`Saved Workers Builds settings for ${update.label}.`);
  }
}

const usage =
  "Usage: node scripts/cloudflare-setup.ts <dev|production> [--apply] [--configure-builds] [--admin-email you@example.com ...] [--rotate-service-token]";

export async function main(argv: string[], env: NodeJS.ProcessEnv, fetchImpl: typeof fetch) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      apply: { type: "boolean", default: false },
      "configure-builds": { type: "boolean", default: false },
      "admin-email": { type: "string", multiple: true, default: [] },
      "rotate-service-token": { type: "boolean", default: false },
    },
  });
  const environment = positionals[0];
  if (positionals.length !== 1 || (environment !== "dev" && environment !== "production")) {
    throw new Error(usage);
  }
  const adminEmails = values["admin-email"].flatMap((value) =>
    value
      .split(",")
      .map((email) => email.trim())
      .filter(Boolean),
  );
  const invalid = adminEmails.filter((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (invalid.length > 0) throw new Error(`Not an email address: ${invalid.join(", ")}`);
  const token = env["CLOUDFLARE_API_TOKEN"];
  if (!token) {
    throw new Error(`Set CLOUDFLARE_API_TOKEN to an API token with ${tokenPermissions}.`);
  }

  const api = cloudflareApi(token, fetchImpl);
  const options: PlanOptions = {
    adminEmails,
    configureBuilds: values["configure-builds"],
    rotateServiceToken: values["rotate-service-token"],
    shopifyToken: env[shopifyTokenSecret] || undefined,
  };
  const state = await readState(api, environment, { configureBuilds: options.configureBuilds });
  const plan = planSetup(state, options);
  const changes = describePlan(state, plan, options);

  console.log(`Cloudflare ${environment}: ${state.public.name} + ${state.admin.name}`);
  for (const line of changes) console.log(`  • ${line}`);
  if (changes.length === 0) console.log("  Nothing to change.");
  for (const warning of plan.warnings) console.log(`  ! ${warning}`);
  for (const blocker of plan.blockers) console.log(`  ✗ ${blocker}`);

  if (!values.apply || changes.length === 0) {
    if (changes.length > 0) console.log("Dry run only. Re-run with --apply to make these changes.");
    if (plan.blockers.length > 0) process.exitCode = 1;
    return;
  }
  await applyPlan(api, state, plan, {
    adminEmails,
    shopifyToken: options.shopifyToken,
    generateServiceToken: () => randomBytes(32).toString("hex"),
    log: (line) => console.log(`  ✓ ${line}`),
  });
  console.log("Done. Re-run without --apply to confirm nothing is left to change.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env, fetch).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
