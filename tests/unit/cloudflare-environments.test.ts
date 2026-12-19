import { afterEach, describe, expect, it, vi } from "vitest";
import { buildEnvironment, cloudflareEnvironments } from "../../cloudflare-environments";

afterEach(() => {
  vi.unstubAllEnvs();
});

const build = (env: Record<string, string | undefined>) => {
  for (const name of ["BPF_DEPLOY_TARGET", "WORKERS_CI", "WORKERS_CI_BRANCH"]) {
    vi.stubEnv(name, env[name]);
  }
  return buildEnvironment;
};

describe("Worker build target", () => {
  it("builds production in CI only from main, and main only as production", () => {
    expect(build({ WORKERS_CI_BRANCH: "main" })).toThrow(/main cannot build dev/);
    expect(build({ WORKERS_CI_BRANCH: "main", BPF_DEPLOY_TARGET: "production" })()).toBe(
      cloudflareEnvironments.production,
    );
    expect(build({ WORKERS_CI_BRANCH: "develop", BPF_DEPLOY_TARGET: "production" })).toThrow(
      /develop cannot build production/,
    );
    expect(build({ WORKERS_CI_BRANCH: "feature/split" })()).toBe(cloudflareEnvironments.dev);
  });

  it("rejects production when CI hides its branch, but allows an explicit local build", () => {
    expect(build({ WORKERS_CI: "1", BPF_DEPLOY_TARGET: "production" })).toThrow(
      /\(unknown\) cannot build production/,
    );
    expect(build({ BPF_DEPLOY_TARGET: "production" })()).toBe(cloudflareEnvironments.production);
  });
});
