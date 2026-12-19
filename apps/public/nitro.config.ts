import { defineNitroConfig } from "nitro/config";
import { buildEnvironment, cloudflareEnvironments } from "../../cloudflare-environments.ts";

const environment = buildEnvironment();
const bindings = ({ store, adminWorker }: typeof environment) => ({
  vars: { SHOPIFY_STORE_DOMAIN: store },
  services: [{ binding: "CONTENT_SERVICE", service: adminWorker }],
});

export default defineNitroConfig({
  publicAssets: [{ dir: "../../public", maxAge: 0 }],
  cloudflare: {
    wrangler: {
      name: environment.publicWorker,
      ...bindings(environment),
      previews: bindings(cloudflareEnvironments.dev),
    },
  },
});
