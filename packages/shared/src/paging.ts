export const SHOP_PAGE_SIZE = 12;

/** One page of a list. A request past the end gets the last page, so it is never empty. */
export function paginate<T>(rows: readonly T[], requested = 1, size = SHOP_PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(Math.max(1, requested), pageCount);
  const start = (page - 1) * size;
  const items = rows.slice(start, start + size);
  return {
    items,
    page,
    pageCount,
    first: items.length ? start + 1 : 0,
    last: start + items.length,
  };
}

export type PageItem = number | "start-gap" | "end-gap";

/** The page numbers to link: at most five, so they fit one line at 320px. */
export function pageItems(page: number, pageCount: number): PageItem[] {
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  if (pageCount <= 6) return range(1, pageCount);
  if (page <= 3) return [...range(1, 4), "end-gap", pageCount];
  if (page >= pageCount - 2) return [1, "start-gap", ...range(pageCount - 3, pageCount)];
  return [1, "start-gap", ...range(page - 1, page + 1), "end-gap", pageCount];
}
