/**
 * Friendly admin hostnames: `admin.<domain>` redirects to `https://<domain>/admin`, e.g.
 * admin.bpf.jamesconsulting.biz → bpf.jamesconsulting.biz/admin (dev) and
 * admin.beyondphysicalfitness.com → beyondphysicalfitness.com/admin (production). The admin
 * itself stays on the main host, behind the Cloudflare Access app that covers `<domain>/admin`,
 * so the admin.* host needs no Access app of its own. The host must route to this Worker
 * (a custom domain on the Worker) for the redirect to run.
 */
const ADMIN_PREFIX = "admin.";

/** The URL to redirect to, or null when this isn't an admin.* request. */
export function adminHostRedirect(requestUrl: string): string | null {
  const url = new URL(requestUrl);
  const host = url.hostname.toLowerCase();
  if (!host.startsWith(ADMIN_PREFIX)) return null;
  const domain = host.slice(ADMIN_PREFIX.length);
  // Need at least "<name>.<tld>" left, so "admin.localhost" style hosts aren't redirected.
  if (!domain.includes(".")) return null;
  // Keep deeper admin paths (admin.x/inventory → x/admin/inventory); drop everything else.
  const rest = url.pathname.replace(/^\/(admin(\/|$))?/, "");
  return `https://${domain}/admin${rest ? `/${rest}` : ""}`;
}
