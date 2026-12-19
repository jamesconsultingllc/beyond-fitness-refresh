import server from "@bpf/shared/server";
import { withRobotsHeader } from "@bpf/shared/robots";
import { requireAdmin } from "./lib/admin-auth.server";

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const { pathname } = new URL(request.url);
    // API handlers authenticate with their own JWT/write checks or the internal read token.
    if (!pathname.startsWith("/api/")) {
      const user = await requireAdmin(request);
      if (user instanceof Response) return withRobotsHeader(request, user);
    }
    return server.fetch(request, env, ctx);
  },
};
