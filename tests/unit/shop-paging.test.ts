import { describe, expect, it } from "vitest";
import { pageItems, paginate, SHOP_PAGE_SIZE } from "@bpf/shared/paging";
import { shopFiltersSchema } from "@bpf/shared/shopify-core";

const rows = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

describe("Shop page number in the URL", () => {
  it.each([
    [2, 2],
    ["3", 3],
    [99, 99],
  ])("keeps %j", (value, page) => {
    expect(shopFiltersSchema.parse({ page: value }).page).toBe(page);
  });

  it.each([1, 0, -2, 1.5, "abc", "", "2x", true, null, [2], { page: 2 }, 1e21, Infinity])(
    "reads %j as the first page",
    (value) => {
      expect(shopFiltersSchema.parse({ page: value }).page).toBeUndefined();
    },
  );
});

describe("Shop paging", () => {
  it("shows twelve styles a page", () => {
    expect(SHOP_PAGE_SIZE).toBe(12);
    expect(paginate(rows(40), undefined)).toEqual({
      items: rows(12),
      page: 1,
      pageCount: 4,
      first: 1,
      last: 12,
    });
    expect(paginate(rows(40), 4)).toMatchObject({ items: [37, 38, 39, 40], first: 37, last: 40 });
  });

  it("shows the last page when the request is past the end", () => {
    expect(paginate(rows(25), 9)).toMatchObject({ items: [25], page: 3, pageCount: 3 });
  });

  it("has one page for a short or empty list", () => {
    expect(paginate(rows(12), 2)).toMatchObject({ page: 1, pageCount: 1, items: rows(12) });
    expect(paginate([], 3)).toEqual({ items: [], page: 1, pageCount: 1, first: 0, last: 0 });
  });

  it.each([
    [1, 2, [1, 2]],
    [3, 6, [1, 2, 3, 4, 5, 6]],
    [1, 12, [1, 2, 3, 4, "end-gap", 12]],
    [3, 12, [1, 2, 3, 4, "end-gap", 12]],
    [4, 12, [1, "start-gap", 3, 4, 5, "end-gap", 12]],
    [9, 12, [1, "start-gap", 8, 9, 10, "end-gap", 12]],
    [10, 12, [1, "start-gap", 9, 10, 11, 12]],
    [12, 12, [1, "start-gap", 9, 10, 11, 12]],
  ])("lists the links for page %i of %i", (page, count, items) => {
    expect(pageItems(page, count)).toEqual(items);
  });
});
