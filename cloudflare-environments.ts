// Worker pairs and deploy branches shared by both apps and the setup script.
export const cloudflareEnvironments = {
  dev: {
    branch: "develop",
    publicWorker: "beyond-physical-fitness-dev",
    adminWorker: "beyond-physical-fitness-admin-dev",
    store: "bpf-development.myshopify.com",
    previews: true,
  },
  production: {
    branch: "main",
    publicWorker: "beyond-physical-fitness",
    adminWorker: "beyond-physical-fitness-admin",
    store: "ug26vv-6x.myshopify.com",
    // Production builds refuse non-main branches, so branch Previews run on the dev Workers.
    previews: false,
  },
} as const;

export type CloudflareEnvironmentName = keyof typeof cloudflareEnvironments;

export function buildEnvironment() {
  const target = process.env["BPF_DEPLOY_TARGET"] ?? "dev";
  if (target !== "production" && target !== "dev") {
    throw new Error(`Unsupported BPF_DEPLOY_TARGET: ${target}`);
  }
  // In CI only main builds production, and main builds nothing else, so a forgotten target
  // can't ship dev bindings under a production Worker name.
  const branch = process.env["WORKERS_CI_BRANCH"];
  const inCi = branch !== undefined || process.env["WORKERS_CI"] !== undefined;
  const productionBranch = cloudflareEnvironments.production.branch;
  if (inCi && (target === "production") !== (branch === productionBranch)) {
    throw new Error(
      `CI branch ${branch ?? "(unknown)"} cannot build ${target} Workers; only ${productionBranch} builds production.`,
    );
  }
  return cloudflareEnvironments[target];
}
