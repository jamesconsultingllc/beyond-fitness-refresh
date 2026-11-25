/** Photo upload controls for the admin (milestone 4): pick or drop, shrink, upload to Stripe. */
import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { ProductImage } from "@/components/ProductImage";
import { fieldClass } from "@/components/admin/form";
import { INVENTORY_QUERY_KEY } from "@/components/admin/stock-editing";
import { catalogAction, uploadPhoto } from "@/lib/admin-api";
import { shrinkPhoto } from "@/lib/image-resize";
import { cn } from "@/lib/utils";

const MAX_UPLOAD = 5 * 1024 * 1024;

/** Shrinks then uploads one file; returns its Stripe link, or null after showing an error. */
async function processAndUpload(file: File, productId?: string): Promise<string | null> {
  if (!file.type.startsWith("image/")) {
    toast.error("Choose a photo (JPG, PNG or WebP).");
    return null;
  }
  try {
    const photo = await shrinkPhoto(file);
    if (photo.size > MAX_UPLOAD) {
      toast.error("That photo is too large even after shrinking (5 MB max).");
      return null;
    }
    const { url } = await uploadPhoto(photo, productId);
    return url;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Upload failed. Try again.");
    return null;
  }
}

/** Drop zone + hidden file input; calls onFile with the chosen or dropped file. */
function PhotoDrop({
  busy,
  onFile,
  children,
  className,
}: {
  busy: boolean;
  onFile: (file: File) => void;
  children: (open: () => void) => ReactNode;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !busy) onFile(file);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(
        "rounded-lg transition-colors",
        over && "bg-copper/10 ring-2 ring-copper",
        className,
      )}
    >
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {children(() => input.current?.click())}
    </div>
  );
}

/** A product color's photo: upload (button or drop), remove, or set a link. */
export function PhotoEditor({
  productId,
  image,
  label,
}: {
  productId: string;
  image: string | null;
  label: string;
}) {
  const queryClient = useQueryClient();
  const linkId = useId();
  const [busy, setBusy] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [link, setLink] = useState(image ?? "");

  const refresh = () => queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });

  const upload = async (file: File) => {
    setBusy(true);
    const url = await processAndUpload(file, productId);
    if (url) {
      await refresh();
      toast.success("Photo uploaded");
    }
    setBusy(false);
  };

  const setImage = async (url: string | null, message: string) => {
    setBusy(true);
    try {
      await catalogAction({ action: "updatePhoto", productId, imageUrl: url });
      await refresh();
      toast.success(message);
      setShowLink(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const linkInvalid = Boolean(link.trim()) && !/^https:\/\/\S+$/.test(link.trim());

  return (
    <PhotoDrop busy={busy} onFile={(f) => void upload(f)} className="px-4 py-3">
      {(open) => (
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <ProductImage
              src={image ?? undefined}
              alt={image ? `Photo of ${label}` : ""}
              className="size-20 rounded-md"
            />
            {busy && (
              <span className="absolute inset-0 flex items-center justify-center rounded-md bg-background/70">
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {image ? "Photo" : "No photo yet"} · drop a photo here, or
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={open}
                disabled={busy}
                className="btn-outline !px-3 !py-2 text-sm disabled:opacity-60"
              >
                <ImagePlus className="size-4" aria-hidden="true" />{" "}
                {image ? "Replace photo" : "Upload photo"}
              </button>
              {image && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Remove the photo of ${label}?`))
                      void setImage(null, "Photo removed");
                  }}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-destructive"
                >
                  <X className="size-4" aria-hidden="true" /> Remove
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLink(image ?? "");
                  setShowLink((v) => !v);
                }}
                className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-foreground"
                aria-expanded={showLink}
              >
                <Link2 className="size-4" aria-hidden="true" /> Use a link
              </button>
            </div>
            {showLink && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={linkId} className="sr-only">
                  Photo link
                </label>
                <input
                  id={linkId}
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!linkInvalid) void setImage(link.trim() || null, "Photo saved");
                    }
                  }}
                  placeholder="https://…"
                  aria-invalid={linkInvalid}
                  className={cn(fieldClass, "h-10 min-w-56 flex-1")}
                />
                <button
                  type="button"
                  disabled={busy || linkInvalid}
                  onClick={() => void setImage(link.trim() || null, "Photo saved")}
                  className="btn-outline !px-3 !py-2 text-sm disabled:opacity-40"
                >
                  Save link
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </PhotoDrop>
  );
}

/** New-product form: uploads straight away (no product yet) and reports the link. */
export function NewProductPhoto({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (url: string) => void;
  /** What the photo is of, for screen readers when there are several (e.g. a color name). */
  label?: string | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    setBusy(true);
    const url = await processAndUpload(file);
    if (url) {
      onChange(url);
      toast.success("Photo uploaded");
    }
    setBusy(false);
  };
  return (
    <PhotoDrop busy={busy} onFile={(f) => void upload(f)} className="p-2">
      {(open) => (
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <ProductImage
              src={value || undefined}
              alt={value ? `Photo of ${label ?? "the new product"}` : ""}
              className="size-20 rounded-md"
            />
            {busy && (
              <span className="absolute inset-0 flex items-center justify-center rounded-md bg-background/70">
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={open}
              disabled={busy}
              aria-label={label ? `${value ? "Replace" : "Upload"} photo of ${label}` : undefined}
              className="btn-outline !px-3 !py-2 text-sm disabled:opacity-60"
            >
              <ImagePlus className="size-4" aria-hidden="true" />{" "}
              {value ? "Replace photo" : "Upload photo"}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange("")}
                aria-label={label ? `Remove photo of ${label}` : undefined}
                className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-destructive"
              >
                <X className="size-4" aria-hidden="true" /> Remove
              </button>
            )}
          </div>
          <p className="w-full text-sm text-muted-foreground">Or drop a photo here.</p>
        </div>
      )}
    </PhotoDrop>
  );
}
