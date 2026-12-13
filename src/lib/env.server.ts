declare global {
  // Set by Nitro's Cloudflare handler on each request.
  var __env__: Record<string, unknown> | undefined;
}

export function readSecret(name: string): string | undefined {
  const fromWorker = globalThis.__env__?.[name];
  if (typeof fromWorker === "string" && fromWorker) return fromWorker;
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return fromProcess || undefined;
}

export function readVariable(name: string): unknown {
  const fromWorker = globalThis.__env__?.[name];
  if (fromWorker !== undefined) return fromWorker;
  return typeof process !== "undefined" ? process.env?.[name] : undefined;
}

export function readBinding<T>(name: string): T | undefined {
  const value = globalThis.__env__?.[name];
  return value && typeof value === "object" ? (value as T) : undefined;
}
