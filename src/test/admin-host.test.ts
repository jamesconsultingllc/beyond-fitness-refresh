import { describe, expect, it } from "vitest";
import { adminHostRedirect } from "@/lib/admin-host";

describe("adminHostRedirect", () => {
  it("sends admin.<domain> to <domain>/admin", () => {
    expect(adminHostRedirect("https://admin.bpf.jamesconsulting.biz/")).toBe(
      "https://bpf.jamesconsulting.biz/admin",
    );
    expect(adminHostRedirect("https://admin.beyondphysicalfitness.com")).toBe(
      "https://beyondphysicalfitness.com/admin",
    );
  });

  it("keeps deeper admin paths and drops query strings", () => {
    expect(adminHostRedirect("https://admin.bpf.jamesconsulting.biz/inventory?x=1")).toBe(
      "https://bpf.jamesconsulting.biz/admin/inventory",
    );
    expect(adminHostRedirect("https://admin.bpf.jamesconsulting.biz/admin/inventory/x")).toBe(
      "https://bpf.jamesconsulting.biz/admin/inventory/x",
    );
  });

  it("leaves every other host alone", () => {
    for (const url of [
      "https://bpf.jamesconsulting.biz/admin",
      "https://feature-storefront-ui.bpf.jamesconsulting.biz/",
      "https://administrator.example.com/",
      "https://beyondphysicalfitness.com/",
      "http://admin.localhost:8080/",
      "http://localhost:8080/admin",
    ]) {
      expect(adminHostRedirect(url), url).toBeNull();
    }
  });
});
