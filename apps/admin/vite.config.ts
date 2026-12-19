import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { buildEnvironment } from "../../cloudflare-environments.ts";

export default defineConfig({
  vite: {
    envDir: "../..",
    publicDir: "../../public",
    define: { "import.meta.env.BPF_BRANCH": JSON.stringify(buildEnvironment().branch) },
  },
  tanstackStart: { server: { entry: "server" } },
});
