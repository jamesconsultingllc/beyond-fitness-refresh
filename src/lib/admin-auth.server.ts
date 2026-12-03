/**
 * Server-only admin authentication: Cloudflare Access sits in front of /admin* and
 * /api/admin*, and every admin API request is ALSO verified here, so a misconfigured Access
 * policy alone can't expose the admin. Verifies the Access JWT (Cf-Access-Jwt-Assertion header,
 * falling back to the CF_Authorization cookie) against the team's published keys:
 * RS256 signature, exact issuer, our application AUD, and exp/nbf with a small clock skew.
 *
 * Config (Worker / Preview variables, not secrets):
 *   CF_ACCESS_TEAM_DOMAIN  https://<team>.cloudflareaccess.com
 *   CF_ACCESS_AUD          the Access application's AUD tag (comma-separate several apps)
 */
import { readSecret } from "./stripe.server";
import { isLocalContentTestMode } from "./content-local.server";

export type AdminUser = { email: string };

type Jwk = JsonWebKey & { kid?: string };
type CertsFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

const CLOCK_SKEW_S = 60;
const KEYS_TTL_MS = 60 * 60 * 1000;

const b64urlToBytes = (s: string) => {
  const b64 = s
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const b64urlJson = (s: string) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

const defaultFetchCerts: CertsFetcher = async (url) => {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  return res.json();
};

const keyCache = new Map<string, { at: number; keys: Map<string, CryptoKey> }>();

async function signingKey(teamDomain: string, kid: string, fetchCerts: CertsFetcher) {
  const certsUrl = `${teamDomain}/cdn-cgi/access/certs`;
  const cached = keyCache.get(certsUrl);
  if (cached && Date.now() - cached.at < KEYS_TTL_MS && cached.keys.has(kid)) {
    return cached.keys.get(kid)!;
  }
  // Unknown kid or stale cache: refetch from the CONFIGURED team (never a URL from the token).
  const { keys } = await fetchCerts(certsUrl);
  const imported = new Map<string, CryptoKey>();
  for (const jwk of keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA" || !jwk.n || !jwk.e) continue;
    const keyData: JsonWebKey = { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true };
    imported.set(
      jwk.kid,
      await crypto.subtle.importKey(
        "jwk",
        keyData,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      ),
    );
  }
  keyCache.set(certsUrl, { at: Date.now(), keys: imported });
  return imported.get(kid);
}

/** Verifies an Access JWT; returns the signed-in user or throws with the reason. */
export async function verifyAccessJwt(
  token: string,
  {
    teamDomain,
    audiences,
    fetchCerts = defaultFetchCerts,
    nowS = Math.floor(Date.now() / 1000),
  }: { teamDomain: string; audiences: string[]; fetchCerts?: CertsFetcher; nowS?: number },
): Promise<AdminUser> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed token");
  const [h, p, sig] = parts as [string, string, string];
  const header = b64urlJson(h) as { alg?: string; kid?: string };
  if (header.alg !== "RS256" || !header.kid) throw new Error("unexpected algorithm");

  const key = await signingKey(teamDomain, header.kid, fetchCerts);
  if (!key) throw new Error("unknown signing key");
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(sig),
    new TextEncoder().encode(`${h}.${p}`),
  );
  if (!ok) throw new Error("bad signature");

  const claims = b64urlJson(p) as {
    iss?: string;
    aud?: string | string[];
    exp?: number;
    nbf?: number;
    email?: string;
  };
  if (claims.iss !== teamDomain) throw new Error("wrong issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some((a) => a && audiences.includes(a))) throw new Error("wrong audience");
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S < nowS) {
    throw new Error("expired");
  }
  if (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_S > nowS) {
    throw new Error("not yet valid");
  }
  if (!claims.email) throw new Error("no email");
  return { email: claims.email };
}

function tokenFrom(request: Request) {
  const header = request.headers.get("cf-access-jwt-assertion");
  if (header) return header;
  const cookie = request.headers.get("cookie") ?? "";
  const match = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookie);
  return match?.[1] ?? null;
}

export type AdminAuthConfig = {
  teamDomain: string | undefined;
  audiences: string[];
  fetchCerts?: CertsFetcher;
  /** `vite dev` on localhost only: skip Access (there is no Access in front of it). */
  localBypass?: boolean;
};

export function adminAuthConfig(): AdminAuthConfig {
  return {
    teamDomain: readSecret("CF_ACCESS_TEAM_DOMAIN")?.replace(/\/+$/, ""),
    audiences: (readSecret("CF_ACCESS_AUD") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    localBypass: readSecret("ADMIN_LOCAL_BYPASS") === "1",
  };
}

const deny = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * Returns the signed-in admin, or a Response to send back (401/403/500). Also rejects
 * cross-site writes: state-changing requests must be same-origin JSON.
 */
export async function requireAdmin(
  request: Request,
  config: AdminAuthConfig = adminAuthConfig(),
  /** Content types accepted for writes (JSON by default; uploads pass multipart). */
  writeContentTypes: readonly string[] = ["application/json"],
): Promise<AdminUser | Response> {
  const url = new URL(request.url);
  const devServer = isLocalContentTestMode();
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (!devServer && origin !== url.origin) return deny(403, "Cross-site request rejected");
    const contentType = request.headers.get("content-type") ?? "";
    if (!writeContentTypes.some((t) => contentType.startsWith(t))) {
      return deny(415, "Unsupported content type");
    }
  }

  // The sandbox dev server has no Cloudflare Access in front of it and no Worker bindings.
  // It is reachable only from the owner's authenticated preview, never from a build.
  if (devServer) return { email: "local-test@localhost" };

  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (config.localBypass && isLocal) return { email: "local-dev@localhost" };

  if (!config.teamDomain || !config.audiences.length) {
    console.error("admin: CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD not configured");
    return deny(500, "Admin sign-in isn't configured");
  }
  const token = tokenFrom(request);
  if (!token) return deny(401, "Sign in required");
  try {
    return await verifyAccessJwt(token, {
      teamDomain: config.teamDomain,
      audiences: config.audiences,
      ...(config.fetchCerts ? { fetchCerts: config.fetchCerts } : {}),
    });
  } catch (error) {
    console.warn(`admin: rejected Access token (${(error as Error).message})`);
    return deny(403, "Not authorized");
  }
}

/** For tests: forget cached signing keys. */
export function clearAccessKeyCache() {
  keyCache.clear();
}
