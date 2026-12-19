import { defineNitroConfig } from "nitro/config";
import { buildEnvironment, cloudflareEnvironments } from "../../cloudflare-environments.ts";

const environment = buildEnvironment();

const bindings = (target: typeof environment) => {
  const production = target === cloudflareEnvironments.production;
  return {
    vars: { SHOPIFY_STORE_DOMAIN: target.store },
    d1_databases: [
      {
        binding: "CONTENT_DB",
        database_name: production ? "bpf-content-prod" : "bpf-content-preview",
        database_id: production
          ? "6c7d78fb-c7ed-4986-966c-676d494daba2"
          : "c1f6ff87-f560-489b-b61e-e9b9d49dad3f",
        // Relative to apps/admin/.output/server/wrangler.json.
        migrations_dir: "../../../../migrations",
      },
    ],
    r2_buckets: [
      {
        binding: "CONTENT_IMAGES",
        bucket_name: production ? "bpf-content-production-images" : "bpf-content-preview-images",
      },
    ],
  };
};

export default defineNitroConfig({
  // Shared favicons; the admin host is Access-protected and noindex, so the allow-all robots.txt is inert.
  publicAssets: [{ dir: "../../public", maxAge: 0 }],
  cloudflare: {
    wrangler: {
      name: environment.adminWorker,
      workers_dev: false,
      // The setup script sets this build variable only after verifying Access protects Previews.
      preview_urls:
        environment.previews && process.env["BPF_ADMIN_PREVIEW_URLS_ENABLED"] === "true",
      ...bindings(environment),
      // Previews share the dev D1 and R2 and never run migrations.
      previews: bindings(cloudflareEnvironments.dev),
    },
  },
});
