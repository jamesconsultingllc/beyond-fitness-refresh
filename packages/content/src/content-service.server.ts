import { readBinding, readSecret } from "@bpf/shared/env.server";

type ContentServiceBinding = {
  fetch: (request: Request) => Promise<Response>;
};

export const serviceTokenHeader = "x-bpf-content-service-token";

export async function fetchContentService(path: string) {
  const service = readBinding<ContentServiceBinding>("CONTENT_SERVICE");
  const token = readSecret("BPF_CONTENT_SERVICE_TOKEN");
  if (!service || !token) {
    console.error("published content service is not configured");
    return new Response(null, { status: 503 });
  }
  return service.fetch(
    new Request(`https://content-service.internal${path}`, {
      headers: { [serviceTokenHeader]: token, accept: "application/json" },
    }),
  );
}

export function authorizeContentServiceRequest(request: Request) {
  const expected = readSecret("BPF_CONTENT_SERVICE_TOKEN");
  if (!expected) {
    console.error("content service token is not configured");
    return new Response(null, { status: 503 });
  }
  if (!sameToken(request.headers.get(serviceTokenHeader) ?? "", expected)) {
    return new Response(null, { status: 404 });
  }
  return null;
}

/** Compares every byte of the expected token, so timing doesn't reveal a matching prefix. */
function sameToken(actual: string, expected: string) {
  const encoder = new TextEncoder();
  const given = encoder.encode(actual);
  const wanted = encoder.encode(expected);
  let difference = given.length ^ wanted.length;
  for (let index = 0; index < wanted.length; index += 1) {
    difference |= (given[index] ?? 0) ^ wanted[index]!;
  }
  return difference === 0;
}
