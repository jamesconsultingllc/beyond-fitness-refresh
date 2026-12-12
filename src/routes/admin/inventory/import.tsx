import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { ProductImage } from "@/components/ProductImage";
import { Field, fieldClass } from "@/components/admin/form";
import { INVENTORY_QUERY_KEY } from "@/components/admin/stock-editing";
import type { TaxCategory } from "@/lib/admin-catalog-core";
import { formatMoney } from "@/lib/checkout";
import {
  MAX_CSV_BYTES,
  ShopifyCsvError,
  planShopifyImport,
  readShopifyCsv,
  shopifyImageUrl,
  type ImportItem,
  type SkippedImport,
} from "@/lib/shopify-import-core";
import { runShopifyImport, type ImportProgress, type ImportResult } from "@/lib/shopify-import-run";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/inventory/import")({
  head: () => ({
    meta: [
      { title: "Import from Shopify | Beyond Physical Fitness" },
      { name: "description", content: "Import products from a Shopify export into the shop." },
      { property: "og:title", content: "Import from Shopify | Beyond Physical Fitness" },
      {
        property: "og:description",
        content: "Import products from a Shopify export into the shop.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ImportPage,
});

type Draft = ImportItem & { selected: boolean };
type Phase = "choose" | "review" | "importing" | "done";

const STATUS_TEXT: Record<ImportResult["status"], string> = {
  created: "Created",
  skipped: "Skipped",
  failed: "Failed",
};
const headingClass = "text-2xl font-bold uppercase focus:outline-none";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function ImportPage() {
  const queryClient = useQueryClient();
  const ids = {
    file: useId(),
    review: useId(),
    progress: useId(),
    done: useId(),
    visible: useId(),
    typeHint: useId(),
    selectError: useId(),
  };
  const [phase, setPhase] = useState<Phase>("choose");
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileKey, setFileKey] = useState(0);
  const [items, setItems] = useState<Draft[]>([]);
  const [skipped, setSkipped] = useState<SkippedImport[]>([]);
  const [visible, setVisible] = useState(false);
  const [emptyTries, setEmptyTries] = useState(0);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [stopping, setStopping] = useState(false);
  const [results, setResults] = useState<ImportResult[]>([]);
  const [stopped, setStopped] = useState(false);
  const stopper = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const importingBox = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const firstItem = useRef<HTMLInputElement>(null);
  const moveFocus = useRef(false);

  // Each step's heading takes focus (the file picker after "Choose another file"), unless the
  // admin moved focus elsewhere during a long import.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (phase === "choose" ? fileInput.current : heading.current)?.focus();
  }, [phase]);

  // Leaving mid-import: warn on reload/close; leaving the page stops after the current item.
  useEffect(() => {
    if (phase !== "importing") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);
  useEffect(() => () => stopper.current?.abort(), []);

  const go = (next: Phase) => {
    moveFocus.current = true;
    setPhase(next);
  };

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setFileError("That file is over 10 MB. Export only the products you want to import.");
      return;
    }
    try {
      const plan = planShopifyImport(readShopifyCsv(await file.text()));
      if (!plan.items.length && !plan.skipped.length) {
        setFileError("No products were found in that file.");
        return;
      }
      setItems(plan.items.map((i) => ({ ...i, selected: i.status === "active" })));
      setSkipped(plan.skipped);
      setFileName(file.name);
      setFileError(null);
      setEmptyTries(0);
      go("review");
    } catch (error) {
      setFileError(
        error instanceof ShopifyCsvError
          ? error.message
          : "That file couldn't be read. Export it from Shopify again and retry.",
      );
    }
  }

  const selected = items.filter((i) => i.selected);
  const showSelectError = emptyTries > 0 && selected.length === 0;
  const update = (key: string, patch: Partial<Draft>) =>
    setItems((list) => list.map((i) => (i.importKey === key ? { ...i, ...patch } : i)));

  async function start() {
    if (!selected.length) {
      setEmptyTries((n) => n + 1);
      firstItem.current?.focus();
      return;
    }
    const controller = new AbortController();
    stopper.current = controller;
    // Mount the status region before the first progress update so item 1 is announced.
    flushSync(() => {
      setStopping(false);
      setProgress(null);
      go("importing");
    });
    let outcome: ImportResult[];
    let crashed = false;
    try {
      outcome = await runShopifyImport(selected, {
        visible,
        signal: controller.signal,
        onProgress: setProgress,
      });
    } catch {
      crashed = true;
      outcome = [
        {
          name: "Import",
          status: "failed",
          message: "The import stopped unexpectedly. Check Inventory before importing again.",
        },
      ];
    }
    stopper.current = null;
    await queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
    const active = document.activeElement;
    moveFocus.current =
      !active || active === document.body || Boolean(importingBox.current?.contains(active));
    setResults(outcome);
    setStopped(crashed || controller.signal.aborted);
    setPhase("done");
  }

  function chooseAnother() {
    setItems([]);
    setSkipped([]);
    setResults([]);
    setFileError(null);
    setFileKey((k) => k + 1);
    go("choose");
  }

  const count = (status: ImportResult["status"]) =>
    results.filter((r) => r.status === status).length;

  return (
    <div className="max-w-4xl pb-16">
      <Link
        to="/admin/inventory"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Inventory
      </Link>
      <h1 className="mt-3 text-4xl font-bold uppercase">Import from Shopify</h1>

      {phase === "choose" && (
        <div className="mt-6 space-y-5 rounded-xl border border-border bg-card p-5">
          <h2 className={headingClass}>Choose your Shopify export</h2>
          <p>
            Creates shop products from your Shopify products: names, descriptions, colors, sizes,
            prices, stock and photos. Nothing is created until you review the list and select
            Import.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              In Shopify, go to <strong>Products</strong> and select <strong>Export</strong>.
            </li>
            <li>
              Choose <strong>All products</strong> and a CSV format, then{" "}
              <strong>Export products</strong>. Shopify downloads the file, or emails it for a big
              store.
            </li>
            <li>Choose that file below. The list of items to import opens for review.</li>
          </ol>
          <Field
            label="Shopify product export (CSV file)"
            htmlFor={ids.file}
            hint="CSV file, up to 10 MB. It’s read in your browser, not uploaded. Choosing it opens the list for review; nothing is imported yet."
            error={fileError}
          >
            <input
              key={fileKey}
              ref={fileInput}
              id={ids.file}
              type="file"
              accept=".csv,text/csv"
              aria-invalid={Boolean(fileError)}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                // Clear first so the same error twice is announced twice.
                flushSync(() => setFileError(null));
                void readFile(file);
              }}
              className="block w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border-0 file:bg-copper file:px-4 file:font-semibold file:text-background"
            />
          </Field>
        </div>
      )}

      {phase === "review" && (
        <div className="mt-6 space-y-5">
          <div>
            <h2
              id={ids.review}
              ref={heading}
              tabIndex={-1}
              aria-describedby={`${ids.review}-summary`}
              className={headingClass}
            >
              Review the import
            </h2>
            <p id={`${ids.review}-summary`} className="mt-1 text-muted-foreground">
              {fileName}: {plural(items.length, "item")} to import
              {skipped.length ? `, ${skipped.length} can’t be imported` : ""}. Fabric or type
              choices become separate items, for example “Hoodie” and “Zip-Up”. Draft and archived
              Shopify products start unticked.
            </p>
          </div>

          {items.length > 0 && (
            <div className="space-y-4 rounded-xl border border-border bg-card p-5">
              <div className="flex items-start gap-3">
                <input
                  id={ids.visible}
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => setVisible(e.target.checked)}
                  aria-describedby={`${ids.visible}-hint`}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--copper)]"
                />
                <div>
                  <label htmlFor={ids.visible} className="font-semibold">
                    Show in the shop right away
                  </label>
                  <p id={`${ids.visible}-hint`} className="text-sm text-muted-foreground">
                    Leave off to check the items first, then show each one from its page.
                  </p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Keep this page open while importing. Each color takes a moment, so a big store takes
                a few minutes. Items imported before are skipped, and any colors they’re missing are
                added.
              </p>
              <div role="alert" className="text-sm text-destructive">
                {showSelectError && (
                  <p key={emptyTries} id={ids.selectError}>
                    Select at least one item to import.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => void start()} className="btn-copper">
                  Import {plural(selected.length, "item")}
                </button>
                <button type="button" onClick={chooseAnother} className="btn-outline">
                  Choose another file
                </button>
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="rounded-xl border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h3 className="text-lg font-bold uppercase">Items to import</h3>
                <p id={ids.typeHint} className="text-sm text-muted-foreground">
                  Type sets the sales-tax category.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <p role="status" className="font-semibold">
                    {`${selected.length} of ${items.length} selected`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setItems((list) => list.map((i) => ({ ...i, selected: true })))}
                    className="btn-outline !px-3 !py-1.5 text-sm"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setItems((list) => list.map((i) => ({ ...i, selected: false })))}
                    className="btn-outline !px-3 !py-1.5 text-sm"
                  >
                    Select none
                  </button>
                </div>
              </div>
              <ul className="divide-y divide-border">
                {items.map((item, i) => (
                  <ItemRow
                    key={item.importKey}
                    item={item}
                    inputRef={i === 0 ? firstItem : undefined}
                    typeHintId={ids.typeHint}
                    errorId={showSelectError ? ids.selectError : undefined}
                    onChange={(patch) => update(item.importKey, patch)}
                  />
                ))}
              </ul>
            </div>
          )}

          {skipped.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="text-lg font-bold uppercase">Can’t be imported</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {skipped.map((s) => (
                  <li key={s.name}>
                    <span className="font-semibold">{s.name}</span>: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {items.length === 0 && (
            <button type="button" onClick={chooseAnother} className="btn-outline">
              Choose another file
            </button>
          )}
        </div>
      )}

      {phase === "importing" && (
        <div
          ref={importingBox}
          className="mt-6 space-y-4 rounded-xl border border-border bg-card p-5"
        >
          <h2 id={ids.progress} ref={heading} tabIndex={-1} className={headingClass}>
            Importing
          </h2>
          <progress
            aria-labelledby={ids.progress}
            value={progress?.done ?? 0}
            max={progress?.total || 1}
            className="h-3 w-full accent-[var(--copper)]"
          />
          <p role="status">
            {progress
              ? `Item ${progress.item} of ${progress.items}: ${progress.name}`
              : "Starting…"}
            {stopping ? ". Stopping after this item." : ""}
          </p>
          {progress?.color && (
            <p className="text-sm text-muted-foreground">Adding {progress.color}…</p>
          )}
          <button
            type="button"
            aria-disabled={stopping}
            onClick={() => {
              if (stopping) return;
              setStopping(true);
              stopper.current?.abort();
            }}
            className="btn-outline aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          >
            {stopping ? "Stopping…" : "Stop after this item"}
          </button>
        </div>
      )}

      {phase === "done" && (
        <div className="mt-6 space-y-5">
          <div>
            <h2
              id={ids.done}
              ref={heading}
              tabIndex={-1}
              aria-describedby={`${ids.done}-summary`}
              className={headingClass}
            >
              {stopped ? "Import stopped" : "Import finished"}
            </h2>
            <p id={`${ids.done}-summary`} className="mt-1 text-muted-foreground">
              {count("created")} created, {count("skipped")} skipped, {count("failed")} failed.
              {!visible && count("created") > 0
                ? " New items are hidden from the shop until you show them."
                : ""}
            </p>
          </div>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {results.map((r, i) => (
              <li key={`${i}-${r.name}`} className="px-4 py-3">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <span>
                    {r.name}
                    <span className="sr-only">:</span>
                  </span>{" "}
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-bold uppercase",
                      r.status === "created" && "bg-emerald-500/15 text-emerald-300",
                      r.status === "skipped" && "bg-muted text-muted-foreground",
                      r.status === "failed" && "bg-destructive/15 text-destructive",
                    )}
                  >
                    {STATUS_TEXT[r.status]}
                  </span>
                </p>
                <p className="text-sm text-muted-foreground">{r.message}</p>
                {r.key && (
                  <Link
                    to="/admin/inventory/$key"
                    params={{ key: r.key }}
                    className="mt-1 inline-block text-sm font-semibold text-copper underline underline-offset-4"
                  >
                    Open {r.name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin/inventory" className="btn-copper">
              Go to Inventory
            </Link>
            <button type="button" onClick={chooseAnother} className="btn-outline">
              Import another file
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** "7 colors: Black, Pink… · Sizes S, M, L · $40.00 · 70 in stock" */
function summary(item: ImportItem) {
  const sizes = [...new Set(item.colors.flatMap((c) => c.sizes.map((s) => s.label)))];
  const prices = item.colors.flatMap((c) => c.sizes.map((s) => s.price));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const stock = item.colors.flatMap((c) => c.sizes.map((s) => s.inStock));
  const tracked = stock.filter((s): s is number => s !== null);
  const colors = item.colors.flatMap((c) => (c.color ? [c.color] : []));
  return [
    colors.length ? `${plural(colors.length, "color")}: ${colors.join(", ")}` : null,
    sizes[0] === null ? "One size" : `Sizes ${sizes.join(", ")}`,
    min === max ? formatMoney(min) : `${formatMoney(min)} to ${formatMoney(max)}`,
    tracked.length
      ? `${tracked.reduce((a, b) => a + b, 0)} in stock${tracked.length < stock.length ? " (some unlimited)" : ""}`
      : "Unlimited stock",
  ]
    .filter(Boolean)
    .join(" · ");
}

function ItemRow({
  item,
  inputRef,
  typeHintId,
  errorId,
  onChange,
}: {
  item: Draft;
  inputRef?: React.Ref<HTMLInputElement> | undefined;
  typeHintId: string;
  errorId?: string | undefined;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const id = useId();
  const photo = item.colors.find((c) => c.photo)?.photo;
  const describedBy = [`${id}-details`, item.notes.length ? `${id}-notes` : null, errorId]
    .filter(Boolean)
    .join(" ");
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <input
        ref={inputRef}
        id={`${id}-pick`}
        type="checkbox"
        checked={item.selected}
        onChange={(e) => onChange({ selected: e.target.checked })}
        aria-describedby={describedBy}
        className="mt-1 size-5 shrink-0 accent-[var(--copper)]"
      />
      <div aria-hidden="true" className="shrink-0">
        <ProductImage
          src={photo ? shopifyImageUrl(photo, 160) : undefined}
          alt=""
          className="size-14 rounded-md"
        />
      </div>
      <div className="min-w-0 flex-1">
        <label htmlFor={`${id}-pick`} className="font-semibold">
          {item.name}
          {item.status !== "active" && (
            <>
              {" "}
              <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-bold uppercase text-muted-foreground">
                {item.status} in Shopify
              </span>
            </>
          )}
        </label>
        <p id={`${id}-details`} className="text-sm text-muted-foreground">
          {summary(item)}
        </p>
        {item.notes.length > 0 && (
          <ul id={`${id}-notes`} className="mt-1 list-disc pl-5 text-sm text-amber-300">
            {item.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        Type<span className="sr-only">{`\u00a0for ${item.name}`}</span>
        <select
          value={item.taxCategory}
          onChange={(e) => onChange({ taxCategory: e.target.value as TaxCategory })}
          aria-describedby={typeHintId}
          className={cn(fieldClass, "h-10 w-auto")}
        >
          <option value="clothing">Clothing</option>
          <option value="general">Other goods</option>
        </select>
      </label>
    </li>
  );
}
