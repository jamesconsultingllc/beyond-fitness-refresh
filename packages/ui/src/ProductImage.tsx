import { ShoppingBag } from "lucide-react";
import { cn } from "@bpf/shared/utils";

/** Product photo, or a branded placeholder until real photos are added. */
export function ProductImage({
  src,
  alt,
  className,
  loading = "lazy",
}: {
  src?: string | undefined;
  alt: string;
  className?: string | undefined;
  loading?: "eager" | "lazy";
}) {
  if (src)
    return <img src={src} alt={alt} loading={loading} className={cn("object-cover", className)} />;
  return (
    <div
      role="img"
      aria-label={alt}
      className={cn("flex items-center justify-center bg-accent text-copper", className)}
    >
      <ShoppingBag className="size-1/3 max-h-16 max-w-16" aria-hidden="true" />
    </div>
  );
}
