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
  if (request.headers.get(serviceTokenHeader) !== expected) {
    return new Response(null, { status: 404 });
  }
  return null;
}
