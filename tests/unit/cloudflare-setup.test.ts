// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  applyPlan,
  cloudflareApi,
  CloudflareError,
  describePlan,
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
    "GET /workers/workers/beyond-physical-fitness-admin-dev": { id: "dev-admin", subdomain: {} },
    "GET /workers/scripts/beyond-physical-fitness-admin-dev/secrets": [
      "BPF_CONTENT_SERVICE_TOKEN",
      "CF_ACCESS_TEAM_DOMAIN",
      "CF_ACCESS_AUD",
    ].map((name) => ({ name })),
    "GET /builds/workers/dev-admin": build(
      "develop",
      "bun run build:admin",
      false,
      "bun run db:migrate && npx wrangler deploy --config apps/admin/.output/server/wrangler.json",
    ),
    "GET /access/apps": [
      {
        id: "app",
        name: "Beyond Physical Fitness – Dev Admin",
        aud: "dev-aud",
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
    const state = await readState(api, "production");
    const deferredPlan = planSetup(state, options);
    expect(deferredPlan.builds).toEqual([]);
    expect(deferredPlan.warnings).toContain(
      "Workers Builds changes are deferred. Pass --configure-builds only after both apps are present on the configured branches.",
    );
    const productionOptions = { ...options, configureBuilds: true };
    const plan = planSetup(state, productionOptions);
    expect(plan.builds).toHaveLength(2);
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
    const state = await readState(api, "dev");
    if (!state.accessApp?.self_hosted_domains) throw new Error("Expected dev Access destinations");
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
    expect(rotation.warnings).toEqual([expect.stringContaining("wrangler preview delete")]);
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
});
