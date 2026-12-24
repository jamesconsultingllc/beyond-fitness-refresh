// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  applyPlan,
  cloudflareApi,
  CloudflareError,
  describePlan,
  main,
  planSetup,
  readState,
  type Api,
} from "../../scripts/cloudflare-setup.ts";

type Call = { method: string; path: string; body: unknown };

function fakeCloudflare(responses: Record<string, unknown>) {
  const calls: Call[] = [];
  const api: Api = async (method, path, body) => {
    calls.push({ method, path, body });
    const key = `${method} ${path.split("?")[0]}`;
    if (key in responses) return responses[key];
    if (method !== "GET") return { aud: undefined };
    throw new CloudflareError(`${key} not found`, 404);
  };
  return { api, calls, writes: () => calls.filter((call) => call.method !== "GET") };
}

// Serves a fake API over HTTP so main() runs unchanged.
function fetchFrom(api: Api): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const path = url.pathname.replace(/^\/client\/v4\/accounts\/[^/]+/, "") + url.search;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body;
    try {
      return Response.json({ success: true, result: await api(init?.method ?? "GET", path, body) });
    } catch (error) {
      const status = error instanceof CloudflareError ? error.status : 500;
      return Response.json({ success: false, errors: [] }, { status });
    }
  };
}

const buildToken = "build-token-uuid";
function build(
  branch: string,
  command: string,
  previews: boolean,
  deploy = "npx wrangler deploy --config apps/public/.output/server/wrangler.json",
) {
  return {
    git_repository: {
      repo_id: "1",
      repo_name: "beyond-fitness-refresh",
      provider_type: "github",
      provider_account_id: "2",
      provider_account_name: "jamesconsultingllc",
      grant_id: null,
      branch,
    },
    production_settings: {
      build_command: command,
      deploy_command: deploy,
      build_token_uuid: buildToken,
      root_directory: "/",
      build_caching_enabled: true,
      path_includes: ["*"],
      path_excludes: [],
    },
    previews_enabled: previews,
    previews_base_config: {
      build_command: command,
      deploy_command: "npx wrangler preview --config apps/public/.output/server/wrangler.json",
      build_token_uuid: buildToken,
      root_directory: "/",
      build_caching_enabled: true,
      path_includes: ["*"],
      path_excludes: [],
    },
  };
}

function secretsSentTo(calls: Call[], path: string) {
  const body = [...calls].reverse().find((c) => c.method !== "GET" && c.path === path)?.body as
    | {
        secrets?: Record<string, { text: string } | null>;
        previews_base_config?: { env: Record<string, { text: string }> };
      }
    | undefined;
  const map = body?.secrets ?? body?.previews_base_config?.env ?? {};
  return Object.fromEntries(Object.entries(map).map(([name, value]) => [name, value?.text]));
}

const adminDevSecrets = "/workers/scripts/beyond-physical-fitness-admin-dev/secrets-bulk";

function configuredDev(): Record<string, unknown> {
  const shared = ["BPF_CONTENT_SERVICE_TOKEN", "SHOPIFY_STOREFRONT_ACCESS_TOKEN"];
  return {
    "GET /workers/workers/beyond-physical-fitness-dev": {
      id: "dev-public",
      subdomain: { enabled: true },
      previews_base_config: {
        env: {
          BPF_CONTENT_SERVICE_TOKEN: { type: "secret_text" },
          SHOPIFY_STOREFRONT_ACCESS_TOKEN: { type: "secret_text" },
          SHOPIFY_STORE_DOMAIN: { type: "plain_text" },
        },
      },
    },
    "GET /workers/scripts/beyond-physical-fitness-dev/secrets": shared.map((name) => ({ name })),
    "GET /builds/workers/dev-public": build("develop", "bun run build:public", true),
    "GET /workers/workers/beyond-physical-fitness-admin-dev": {
      id: "dev-admin",
      subdomain: { enabled: false, previews_enabled: true },
      previews_base_config: {
        env: {
          CF_ACCESS_TEAM_DOMAIN: { type: "secret_text" },
          CF_ACCESS_AUD: { type: "secret_text" },
        },
      },
    },
    "GET /workers/scripts/beyond-physical-fitness-admin-dev/secrets": [
      "BPF_CONTENT_SERVICE_TOKEN",
      "CF_ACCESS_TEAM_DOMAIN",
      "CF_ACCESS_AUD",
    ].map((name) => ({ name })),
    "GET /builds/workers/dev-admin": {
      ...build(
        "develop",
        "bun run build:admin",
        true,
        "bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json",
      ),
      previews_base_config: {
        build_command: "bun run build:admin",
        deploy_command: "npx wrangler preview --config apps/admin/.output/server/wrangler.json",
        build_token_uuid: buildToken,
        root_directory: "/",
        build_caching_enabled: true,
        path_includes: ["*"],
        path_excludes: [],
      },
    },
    "GET /access/apps": [
      {
        id: "app",
        name: "Beyond Physical Fitness – Dev Admin",
        aud: "dev-aud",
        destinations: [
          { type: "public", uri: "admin-dev.beyondphysicalfitness.com" },
          { type: "preview_worker", worker_id: "dev-admin" },
        ],
        self_hosted_domains: [
          "admin-dev.beyondphysicalfitness.com",
          "beyond-physical-fitness-dev.bpf-c77.workers.dev/admin",
          "beyond-physical-fitness-dev.bpf-c77.workers.dev/api/admin",
          "dev.beyondphysicalfitness.com/admin",
          "dev.beyondphysicalfitness.com/api/admin",
        ],
      },
    ],
    "GET /access/identity_providers": [
      { id: "email-pin-id", name: "Email PIN", type: "onetimepin" },
    ],
    "GET /access/policies": [],
  };
}

const options = {
  adminEmails: ["owner@example.com"],
  configureBuilds: false,
  rotateServiceToken: false,
  shopifyToken: undefined,
};

describe("Cloudflare setup script", () => {
  it("configures a fresh production pair with one shared service token", async () => {
    const { api, calls, writes } = fakeCloudflare({
      "GET /workers/workers/beyond-physical-fitness": {
        id: "public-id",
        subdomain: { enabled: true },
      },
      "GET /workers/scripts/beyond-physical-fitness/secrets": [
        { name: "SHOPIFY_STOREFRONT_ACCESS_TOKEN" },
      ],
      "GET /builds/workers/public-id": build("main", "bun run build", false),
      "GET /workers/workers/beyond-physical-fitness-admin": { id: "admin-id", subdomain: {} },
      "GET /access/apps": [],
      "GET /access/identity_providers": [],
      "GET /access/policies": [],
      "POST /access/identity_providers": {
        id: "email-pin-id",
        name: "Email PIN",
        type: "onetimepin",
      },
      "POST /access/policies": {
        id: "editor-policy-id",
        name: "Beyond Physical Fitness – Production Editors",
        reusable: true,
      },
      "POST /access/apps": { id: "app", name: "Beyond Physical Fitness – Admin", aud: "prod-aud" },
    });
    const productionOptions = { ...options, configureBuilds: true };
    const state = await readState(api, "production", productionOptions);
    const plan = planSetup(state, productionOptions);
    expect(plan.builds).toHaveLength(2);
    expect(plan.warnings).toEqual([
      expect.stringContaining("needs Workers Scripts Edit and D1 Edit"),
    ]);
    const logged: string[] = [];
    await applyPlan(api, state, plan, {
      adminEmails: productionOptions.adminEmails,
      shopifyToken: undefined,
      generateServiceToken: () => "generated-token",
      log: (line) => logged.push(line),
    });

    const paths = writes().map((call) => `${call.method} ${call.path}`);
    expect(paths).toContain("POST /access/identity_providers");
    expect(paths).toContain("POST /access/policies");
    expect(paths).toContain("POST /access/apps");
    expect(paths.indexOf("PUT /workers/scripts/beyond-physical-fitness-admin")).toBeLessThan(
      paths.indexOf("PATCH /workers/scripts/beyond-physical-fitness-admin/secrets-bulk"),
    );
    expect(paths).toContain("POST /workers/scripts/beyond-physical-fitness-admin/subdomain");
    expect(paths.some((path) => path.startsWith("PATCH /workers/workers/"))).toBe(false);
    expect(secretsSentTo(calls, "/workers/scripts/beyond-physical-fitness/secrets-bulk")).toEqual({
      BPF_CONTENT_SERVICE_TOKEN: "generated-token",
    });
    expect(
      secretsSentTo(calls, "/workers/scripts/beyond-physical-fitness-admin/secrets-bulk"),
    ).toEqual({
      BPF_CONTENT_SERVICE_TOKEN: "generated-token",
      CF_ACCESS_TEAM_DOMAIN: "https://falling-mud-a83d.cloudflareaccess.com",
      CF_ACCESS_AUD: "prod-aud",
    });
    expect(calls.find((c) => c.path === "/access/policies" && c.method === "POST")?.body).toEqual({
      name: "Beyond Physical Fitness – Production Editors",
      decision: "allow",
      include: [{ email: { email: "owner@example.com" } }],
      exclude: [],
      require: [],
    });
    expect(calls.find((c) => c.path === "/access/apps" && c.method === "POST")?.body).toMatchObject(
      {
        allowed_idps: ["email-pin-id"],
        destinations: [{ uri: "admin.beyondphysicalfitness.com" }],
        policies: [{ id: "editor-policy-id", precedence: 1 }],
      },
    );
    expect(
      calls.find((c) => c.path === "/builds/workers/public-id" && c.method === "PATCH")?.body,
    ).toEqual({
      production_settings: {
        build_command: "BPF_DEPLOY_TARGET=production bun run build:public",
        deploy_command: "npx wrangler deploy --config apps/public/.output/server/wrangler.json",
      },
    });
    expect(
      calls.find((c) => c.path === "/builds/workers" && c.method === "POST")?.body,
    ).toMatchObject({
      script_tag: "admin-id",
      git_repository: { branch: "main", repo_name: "beyond-fitness-refresh" },
      production_settings: {
        build_command: "BPF_DEPLOY_TARGET=production bun run build:admin",
        deploy_command:
          "bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json",
        build_token_uuid: buildToken,
      },
      previews_enabled: false,
    });
    const output = [...describePlan(state, plan, productionOptions), ...logged].join("\n");
    expect(output).toContain("Create the Email PIN sign-in provider.");
    expect(output).toContain(
      'Create reusable Access policy "Beyond Physical Fitness – Production Editors", allowing 1 email address(es).',
    );
    expect(output).not.toContain("generated-token");
  });

  it("blocks builds with only legacy path coverage without rewriting the Access app", async () => {
    const { api, writes } = fakeCloudflare(configuredDev());
    const state = await readState(api, "dev", { configureBuilds: true });
    if (!state.accessApp?.self_hosted_domains) throw new Error("Expected dev Access destinations");
    state.accessApp.destinations = [{ type: "preview_worker", worker_id: state.admin.id }];
    state.accessApp.self_hosted_domains = state.accessApp.self_hosted_domains.filter((domain) =>
      domain.includes("/"),
    );
    const plan = planSetup(state, options);
    expect(plan.warnings).toEqual([
      expect.stringContaining("entire admin-dev.beyondphysicalfitness.com hostname"),
    ]);
    expect(planSetup(state, { ...options, configureBuilds: true }).blockers).toEqual(plan.warnings);
    expect(describePlan(state, plan, options)).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("changes nothing on a configured dev pair and rotates all three targets together", async () => {
    const { api, calls, writes } = fakeCloudflare(configuredDev());
    const state = await readState(api, "dev");
    const plan = planSetup(state, { ...options, adminEmails: [] });

    expect(describePlan(state, plan, options)).toEqual([]);
    expect(plan.blockers).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(writes()).toEqual([]);

    const rotation = planSetup(state, { ...options, rotateServiceToken: true });
    expect(rotation.warnings).toEqual([
      expect.stringContaining("maintenance window"),
      expect.stringContaining(
        "wrangler preview delete --worker-name beyond-physical-fitness-dev --name <preview-name>",
      ),
    ]);
    await applyPlan(api, state, rotation, {
      adminEmails: [],
      shopifyToken: undefined,
      generateServiceToken: () => "rotated-token",
      log: () => {},
    });
    const rotated = { BPF_CONTENT_SERVICE_TOKEN: "rotated-token" };
    expect(writes()[0]).toEqual({
      method: "PATCH",
      path: adminDevSecrets,
      body: { secrets: { BPF_CONTENT_SERVICE_TOKEN: null } },
    });
    expect(
      secretsSentTo(calls, "/workers/scripts/beyond-physical-fitness-dev/secrets-bulk"),
    ).toEqual(rotated);
    expect(secretsSentTo(calls, "/workers/workers/beyond-physical-fitness-dev")).toEqual(rotated);
    expect(secretsSentTo(calls, adminDevSecrets)).toEqual(rotated);
  });

  it("repairs an interrupted rotation on the next run", async () => {
    const responses = configuredDev();
    const { api } = fakeCloudflare(responses);
    const failingAdminWrite: Api = async (method, path, body) => {
      if (path === adminDevSecrets && JSON.stringify(body).includes("rotated-token")) {
        throw new CloudflareError("Network error", 500);
      }
      return api(method, path, body);
    };
    const state = await readState(api, "dev");
    await expect(
      applyPlan(
        failingAdminWrite,
        state,
        planSetup(state, { ...options, rotateServiceToken: true }),
        {
          adminEmails: [],
          shopifyToken: undefined,
          generateServiceToken: () => "rotated-token",
          log: () => {},
        },
      ),
    ).rejects.toThrow("Network error");

    responses["GET /workers/scripts/beyond-physical-fitness-admin-dev/secrets"] = [
      { name: "CF_ACCESS_TEAM_DOMAIN" },
      { name: "CF_ACCESS_AUD" },
    ];
    const rerun = planSetup(await readState(api, "dev"), options);
    expect(rerun.clearAdminSecrets).toEqual([]);
    expect(rerun.secrets.map((target) => [target.worker, target.scope, target.names])).toEqual([
      ["beyond-physical-fitness-dev", "worker", ["BPF_CONTENT_SERVICE_TOKEN"]],
      ["beyond-physical-fitness-dev", "previews", ["BPF_CONTENT_SERVICE_TOKEN"]],
      ["beyond-physical-fitness-admin-dev", "worker", ["BPF_CONTENT_SERVICE_TOKEN"]],
    ]);
  });

  it("plans only Access secrets for the admin Preview Base", async () => {
    const responses = configuredDev();
    const admin = responses["GET /workers/workers/beyond-physical-fitness-admin-dev"] as {
      previews_base_config: { env: Record<string, unknown> };
    };
    admin.previews_base_config.env = {};
    const { api, calls } = fakeCloudflare(responses);
    const state = await readState(api, "dev");
    const plan = planSetup(state, options);

    expect(plan.secrets).toEqual([
      {
        label: "beyond-physical-fitness-admin-dev (Previews Base)",
        worker: "beyond-physical-fitness-admin-dev",
        scope: "previews",
        names: ["CF_ACCESS_TEAM_DOMAIN", "CF_ACCESS_AUD"],
      },
    ]);
    await applyPlan(api, state, plan, {
      adminEmails: [],
      shopifyToken: undefined,
      generateServiceToken: () => "unused",
      log: () => {},
    });
    expect(secretsSentTo(calls, "/workers/workers/beyond-physical-fitness-admin-dev")).toEqual({
      CF_ACCESS_TEAM_DOMAIN: "https://falling-mud-a83d.cloudflareaccess.com",
      CF_ACCESS_AUD: "dev-aud",
    });
  });

  it("blocks admin Preview builds unless the Access app protects that Worker", async () => {
    const responses = configuredDev();
    const apps = responses["GET /access/apps"] as { destinations: { type: string }[] }[];
    apps[0]!.destinations = apps[0]!.destinations.filter(
      (destination) => destination.type !== "preview_worker",
    );
    const { api, writes } = fakeCloudflare(responses);
    const state = await readState(api, "dev", { configureBuilds: true });
    const plan = planSetup(state, { ...options, configureBuilds: true });

    expect(plan.blockers).toEqual([
      expect.stringContaining("preview_worker destination for beyond-physical-fitness-admin-dev"),
    ]);
    expect(plan.adminPreviewUrls).toBe(false);
    await expect(
      applyPlan(api, state, plan, {
        adminEmails: [],
        shopifyToken: undefined,
        generateServiceToken: () => "unused",
        log: () => {},
      }),
    ).rejects.toThrow("Nothing was changed");
    expect(writes()).toEqual([]);
  });

  it("enables protected Admin Preview URLs without enabling the workers.dev host", async () => {
    const responses = configuredDev();
    const admin = responses["GET /workers/workers/beyond-physical-fitness-admin-dev"] as {
      subdomain: { enabled: boolean; previews_enabled: boolean };
    };
    admin.subdomain.previews_enabled = false;
    const { api, calls } = fakeCloudflare(responses);
    const state = await readState(api, "dev");
    const plan = planSetup(state, options);

    expect(plan.adminPreviewUrls).toBe(true);
    expect(plan.setAdminUrls).toBe(true);
    await applyPlan(api, state, plan, {
      adminEmails: [],
      shopifyToken: undefined,
      generateServiceToken: () => "unused",
      log: () => {},
    });
    expect(
      calls.find(
        (call) =>
          call.method === "POST" &&
          call.path === "/workers/scripts/beyond-physical-fitness-admin-dev/subdomain",
      )?.body,
    ).toEqual({ enabled: false, previews_enabled: true });
  });

  it("passes the verified Access gate into both Admin Build configurations", async () => {
    const responses = configuredDev();
    const { api, calls } = fakeCloudflare(responses);
    const state = await readState(api, "dev", { configureBuilds: true });
    const plan = planSetup(state, { ...options, configureBuilds: true });
    const adminBuild = plan.builds.find(
      (update) => update.label === "beyond-physical-fitness-admin-dev",
    );

    expect(adminBuild?.body).toMatchObject({
      production_settings: {
        environment_variables: {
          BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
        },
      },
      previews_base_config: {
        environment_variables: {
          BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
        },
      },
    });
    await applyPlan(api, state, plan, {
      adminEmails: [],
      shopifyToken: undefined,
      generateServiceToken: () => "unused",
      log: () => {},
    });
    expect(
      calls.find(
        (call) =>
          call.method === "PATCH" &&
          call.path === "/builds/workers/dev-admin",
      )?.body,
    ).toMatchObject({
      production_settings: {
        environment_variables: {
          BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
        },
      },
      previews_base_config: {
        environment_variables: {
          BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
        },
      },
    });
  });

  it("refuses to change anything when required inputs are missing", async () => {
    const { api, writes } = fakeCloudflare({
      "GET /workers/workers/beyond-physical-fitness": { id: "public-id", subdomain: {} },
      "GET /workers/scripts/beyond-physical-fitness/secrets": [],
      "GET /builds/workers/public-id": build("main", "bun run build", false),
      "GET /workers/workers/beyond-physical-fitness-admin": { id: "admin-id", subdomain: {} },
      "GET /access/apps": [],
      "GET /access/identity_providers": [],
      "GET /access/policies": [],
    });
    const state = await readState(api, "production");
    const plan = planSetup(state, { ...options, adminEmails: [] });

    expect(plan.blockers).toEqual([
      expect.stringContaining("--admin-email"),
      expect.stringContaining("SHOPIFY_STOREFRONT_ACCESS_TOKEN"),
    ]);
    await expect(
      applyPlan(api, state, plan, {
        adminEmails: [],
        shopifyToken: undefined,
        generateServiceToken: () => "unused",
        log: () => {},
      }),
    ).rejects.toThrow("Nothing was changed");
    expect(writes()).toEqual([]);
  });

  it("merge-patches Preview Base settings so other Preview values are kept", async () => {
    const requests: Request[] = [];
    const api = cloudflareApi("api-token", async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json({ success: true, result: {} });
    });

    await api("PATCH", "/workers/workers/beyond-physical-fitness-dev", {
      previews_base_config: {},
    });
    await api("PATCH", "/workers/scripts/beyond-physical-fitness-dev/secrets-bulk", {
      secrets: {},
    });

    expect(requests.map((request) => request.headers.get("content-type"))).toEqual([
      "application/merge-patch+json",
      "application/json",
    ]);
  });

  it("reads Workers Builds settings only with --configure-builds", async () => {
    const { api, calls } = fakeCloudflare(configuredDev());
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await main(["dev"], { CLOUDFLARE_API_TOKEN: "api-token" }, fetchFrom(api));
      expect(calls.filter((call) => call.path.startsWith("/builds/"))).toEqual([]);
      expect(log).toHaveBeenCalledWith("  Nothing to change.");

      await main(
        ["dev", "--configure-builds"],
        { CLOUDFLARE_API_TOKEN: "api-token" },
        fetchFrom(api),
      );
      expect(calls.filter((call) => call.path.startsWith("/builds/"))).toHaveLength(2);
    } finally {
      log.mockRestore();
    }
  });

  it("accepts the whole-host destination it creates when rerun", async () => {
    const responses = {
      ...configuredDev(),
      "GET /access/apps": [] as unknown[],
      "POST /access/policies": { id: "editor-policy-id" },
      "POST /access/apps": { id: "app", aud: "dev-aud" },
    };
    const { api, calls } = fakeCloudflare(responses);
    const state = await readState(api, "dev");
    await applyPlan(api, state, planSetup(state, options), {
      adminEmails: options.adminEmails,
      shopifyToken: undefined,
      generateServiceToken: () => "unused",
      log: () => {},
    });
    const created = calls.find((c) => c.method === "POST" && c.path === "/access/apps")?.body as {
      name: string;
      destinations: unknown;
    };
    const app = { id: "app", name: created.name, aud: "dev-aud" };
    const buildOptions = { ...options, configureBuilds: true };
    const rerun = async () => planSetup(await readState(api, "dev", buildOptions), buildOptions);

    responses["GET /access/apps"] = [{ ...app, destinations: created.destinations }];
    expect((await rerun()).blockers).toEqual([]);

    // Cloudflare ignores self_hosted_domains once destinations are set.
    responses["GET /access/apps"] = [
      {
        ...app,
        destinations: [{ type: "public", uri: "admin-dev.beyondphysicalfitness.com/admin" }],
        self_hosted_domains: ["admin-dev.beyondphysicalfitness.com"],
      },
    ];
    expect((await rerun()).blockers).toEqual([
      expect.stringContaining("entire admin-dev.beyondphysicalfitness.com hostname"),
      expect.stringContaining("preview_worker destination for beyond-physical-fitness-admin-dev"),
    ]);
  });

  it("reuses an existing editor policy only when it allows exactly the requested addresses", async () => {
    const editors = {
      id: "existing-policy",
      name: "Beyond Physical Fitness – Dev Editors",
      reusable: true,
      decision: "allow",
      include: [
        { email: { email: "Second@Example.com" } },
        { email: { email: "owner@example.com" } },
      ],
      exclude: [],
      require: [],
    };
    const responses = {
      ...configuredDev(),
      "GET /access/apps": [],
      "POST /access/apps": { id: "app", aud: "new-aud" },
    };
    const inputs = {
      adminEmails: ["owner@example.com", "SECOND@example.com"],
      shopifyToken: undefined,
      generateServiceToken: () => "unused",
      log: () => {},
    };
    const emailOptions = { ...options, adminEmails: inputs.adminEmails };

    for (const policies of [
      [{ ...editors, include: [...editors.include, { email: { email: "old@example.com" } }] }],
      [{ ...editors, include: [...editors.include, { everyone: {} }] }],
      [{ ...editors, require: [{ email_domain: { domain: "example.com" } }] }],
      [{ ...editors, decision: "bypass" }],
      [editors, { ...editors, id: "same-name-policy" }],
    ]) {
      const { api, writes } = fakeCloudflare({ ...responses, "GET /access/policies": policies });
      const state = await readState(api, "dev");
      const plan = planSetup(state, emailOptions);
      expect(plan.blockers).toEqual([expect.stringContaining("never edits existing policies")]);
      await expect(applyPlan(api, state, plan, inputs)).rejects.toThrow("Nothing was changed");
      expect(writes()).toEqual([]);
    }

    const { api, writes } = fakeCloudflare({ ...responses, "GET /access/policies": [editors] });
    const state = await readState(api, "dev");
    const plan = planSetup(state, emailOptions);
    expect(plan.blockers).toEqual([]);
    expect(plan.createAccessPolicy).toBe(false);
    await applyPlan(api, state, plan, inputs);
    expect(writes().filter((call) => call.path.startsWith("/access/policies"))).toEqual([]);
    expect(writes().find((call) => call.path === "/access/apps")?.body).toMatchObject({
      policies: [{ id: "existing-policy", precedence: 1 }],
    });
  });

  it("checks every page of reusable Access policies for the editor policy name", async () => {
    const others = Array.from({ length: 1000 }, (_, i) => ({ id: `p${i}`, name: `Other ${i}` }));
    const stale = {
      id: "late-policy",
      name: "Beyond Physical Fitness – Dev Editors",
      reusable: true,
      decision: "allow",
      include: [{ email: { email: "old@example.com" } }],
    };
    const base = fakeCloudflare({ ...configuredDev(), "GET /access/apps": [] });
    const api: Api = async (method, path, body) => {
      if (method === "GET" && path.startsWith("/access/policies")) {
        const query = new URLSearchParams(path.split("?")[1]);
        return query.get("page") === "1" ? others : [stale];
      }
      return base.api(method, path, body);
    };

    const state = await readState(api, "dev");
    expect(state.accessPolicies).toHaveLength(1001);
    expect(planSetup(state, options).blockers).toEqual([
      expect.stringContaining("never edits existing policies"),
    ]);
  });

  it("stops before any write when the Worker pair is not ready", async () => {
    const noAdmin = configuredDev();
    delete noAdmin["GET /workers/workers/beyond-physical-fitness-admin-dev"];
    const missing = fakeCloudflare(noAdmin);
    await expect(readState(missing.api, "dev")).rejects.toThrow(
      "Nothing was changed: create beyond-physical-fitness-admin-dev",
    );
    expect(missing.writes()).toEqual([]);

    const noPublicCode = configuredDev();
    delete noPublicCode["GET /workers/scripts/beyond-physical-fitness-dev/secrets"];
    const { api, writes } = fakeCloudflare(noPublicCode);
    const state = await readState(api, "dev");
    const plan = planSetup(state, { ...options, shopifyToken: "storefront-token" });
    expect(plan.blockers).toEqual([
      expect.stringContaining("Deploy beyond-physical-fitness-dev before running setup"),
    ]);
    await expect(
      applyPlan(api, state, plan, {
        adminEmails: [],
        shopifyToken: "storefront-token",
        generateServiceToken: () => "unused",
        log: () => {},
      }),
    ).rejects.toThrow("Nothing was changed");
    expect(writes()).toEqual([]);
  });

  it("never repeats submitted secrets or the API token in provider errors", async () => {
    const api = cloudflareApi("api-token-value", async (_input, init) =>
      Response.json(
        {
          success: false,
          errors: [{ code: 10021, message: `rejected ${String(init?.body)} for api-token-value` }],
        },
        { status: 400 },
      ),
    );
    const messageOf = (request: Promise<unknown>) =>
      request.then(
        () => "",
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    const secret = { type: "secret_text", text: "submitted-secret-value" };

    await expect(
      messageOf(
        api("PATCH", "/workers/scripts/worker/secrets-bulk", {
          secrets: { BPF_CONTENT_SERVICE_TOKEN: { name: "BPF_CONTENT_SERVICE_TOKEN", ...secret } },
        }),
      ),
    ).resolves.toBe("PATCH /workers/scripts/worker/secrets-bulk failed (HTTP 400: 10021).");
    const previewError = await messageOf(
      api("PATCH", "/workers/workers/worker", {
        previews_base_config: { env: { BPF_CONTENT_SERVICE_TOKEN: secret } },
      }),
    );
    expect(previewError).not.toContain("submitted-secret-value");
    const readError = await messageOf(api("GET", "/workers/workers/worker"));
    expect(readError).toContain("10021 rejected undefined for [redacted]");
    expect(readError).not.toContain("api-token-value");
  });

  it("warns that existing Previews keep their previous build settings", async () => {
    const responses = configuredDev();
    responses["GET /builds/workers/dev-public"] = {
      ...build("develop", "bun run build:public", true),
      previews_base_config: {
        build_command: "bun run build",
        deploy_command: "npx wrangler preview",
        build_token_uuid: buildToken,
      },
    };
    const { api } = fakeCloudflare(responses);
    const buildOptions = { ...options, configureBuilds: true };
    const plan = planSetup(await readState(api, "dev", buildOptions), buildOptions);

    expect(plan.builds.map((update) => update.body)).toEqual([
      {
        previews_base_config: {
          build_command: "bun run build:public",
          deploy_command: "npx wrangler preview --config apps/public/.output/server/wrangler.json",
          build_token_uuid: buildToken,
          root_directory: "/",
          build_caching_enabled: true,
          path_includes: ["*"],
          path_excludes: [],
        },
      },
      {
        production_settings: {
          environment_variables: {
            BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
          },
        },
        previews_base_config: {
          environment_variables: {
            BPF_ADMIN_PREVIEW_URLS_ENABLED: { is_secret: false, value: "true" },
          },
        },
      },
    ]);
    expect(plan.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("beyond-physical-fitness-dev Previews keep their previous build settings"),
        expect.stringContaining(
          "beyond-physical-fitness-admin-dev Previews keep their previous build settings",
        ),
        expect.stringContaining("Workers Scripts Edit and D1 Edit"),
      ]),
    );
  });

  const previewCommands = {
    build_command: "bun run build:public",
    deploy_command: "npx wrangler preview --config apps/public/.output/server/wrangler.json",
  };
  const productionOwn = {
    build_token_uuid: buildToken,
    root_directory: "/production",
    build_caching_enabled: true,
    path_includes: ["production/*"],
    path_excludes: ["production-docs/*"],
  };
  const previewOwn = {
    build_token_uuid: "preview-build-token-uuid",
    root_directory: "/preview",
    build_caching_enabled: false,
    path_includes: ["preview/*"],
    path_excludes: ["preview-docs/*"],
  };

  async function publicPreviewPlan(previewsEnabled: boolean, base: object | undefined) {
    const responses = configuredDev();
    const current = build("develop", "bun run build:public", previewsEnabled);
    responses["GET /builds/workers/dev-public"] = {
      ...current,
      production_settings: { ...current.production_settings, ...productionOwn },
      previews_base_config: base,
    };
    const buildOptions = { ...options, configureBuilds: true };
    const plan = planSetup(
      await readState(fakeCloudflare(responses).api, "dev", buildOptions),
      buildOptions,
    );
    // The admin pair also gets a variables-only update, which these tests do not concern.
    return plan.builds.find((update) => update.path === "/builds/workers/dev-public")?.body;
  }

  it("keeps a Preview's own build settings when only its command differs", async () => {
    const body = await publicPreviewPlan(true, {
      ...previewOwn,
      ...previewCommands,
      build_command: "bun run build",
    });

    expect(body).toEqual({ previews_base_config: { ...previewCommands, ...previewOwn } });
  });

  it("copies production's build settings on first-time Previews setup", async () => {
    expect(await publicPreviewPlan(false, undefined)).toEqual({
      previews_enabled: true,
      previews_base_config: { ...previewCommands, ...productionOwn },
    });
  });

  it("keeps saved Preview build settings when turning Previews back on", async () => {
    expect(await publicPreviewPlan(false, { ...previewOwn, ...previewCommands })).toEqual({
      previews_enabled: true,
      previews_base_config: { ...previewCommands, ...previewOwn },
    });
  });

  it("plans no update for Previews that already have the wanted commands", async () => {
    expect(await publicPreviewPlan(true, { ...previewOwn, ...previewCommands })).toBeUndefined();
  });

  it("uses production's build settings when Previews are on without a base config", async () => {
    expect(await publicPreviewPlan(true, undefined)).toEqual({
      previews_base_config: { ...previewCommands, ...productionOwn },
    });
  });

  it("fills only the missing settings of a partial Preview base config", async () => {
    const body = await publicPreviewPlan(true, {
      path_includes: previewOwn.path_includes,
      build_caching_enabled: false,
    });

    expect(body).toEqual({
      previews_base_config: {
        ...previewCommands,
        ...productionOwn,
        path_includes: previewOwn.path_includes,
        build_caching_enabled: false,
      },
    });
  });
});
