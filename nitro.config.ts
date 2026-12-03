import { defineNitroConfig } from "nitro/config";

// Wrangler resolves this from the generated .output/server/wrangler.json, so CI can run
// `wrangler d1 migrations apply CONTENT_DB --remote` against the built config.
const migrationsDir = "../../migrations";

const previewDatabase = {
  binding: "CONTENT_DB",
  database_name: "bpf-content-preview",
  database_id: "1f65c723-9193-4ab2-87cb-b42d848d5d05",
  migrations_dir: migrationsDir,
};
const production = process.env["BPF_DEPLOY_TARGET"] === "production";

if (production && process.env["WORKERS_CI_BRANCH"] && process.env["WORKERS_CI_BRANCH"] !== "main") {
  throw new Error("The production content database can only be used for a main branch build.");
}

export default defineNitroConfig({
  cloudflare: {
    wrangler: {
      ...(production && { name: "beyond-fitness-refresh" }),
      r2_buckets: [
        {
          binding: "CONTENT_IMAGES",
          bucket_name: production ? "bpf-content-production-images" : "bpf-content-preview-images",
        },
      ],
      d1_databases: production
        ? [
            {
              binding: "CONTENT_DB",
              database_name: "bpf-content-prod",
              database_id: "bc457aa7-551d-4e1b-9f6c-f5722d8b4f2a",
              migrations_dir: migrationsDir,
            },
          ]
        : [previewDatabase],
    },
  },
});
