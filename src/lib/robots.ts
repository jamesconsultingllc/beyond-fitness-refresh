/**
 * Search-engine indexing guard. Only the real production site may be indexed; every other host
 * (the dev site bpf.jamesconsulting.biz, branch Previews like <branch>.bpf.jamesconsulting.biz,
 * any workers.dev URL, localhost) gets `X-Robots-Tag: noindex, nofollow`.
 *
 * An allowlist rather than a blocklist of dev hosts, so a new test hostname can never leak into
 * search results by being forgotten.
 */

import { indexableHosts } from "./site";

export const NOINDEX_VALUE = "noindex, nofollow";

export function isIndexableHost(hostname: string) {
  return indexableHosts.includes(hostname.toLowerCase().replace(/\.$/, ""));
}

/** Returns the response with X-Robots-Tag added when the request's host isn't indexable. */
export function withRobotsHeader(request: Request, response: Response): Response {
  if (isIndexableHost(new URL(request.url).hostname)) return response;
  // Responses from fetch/handlers can have immutable headers: copy before editing.
  const copy = new Response(response.body, response);
  copy.headers.set("X-Robots-Tag", NOINDEX_VALUE);
  return copy;
}
