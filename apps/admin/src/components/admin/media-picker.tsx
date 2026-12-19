import { useEffect, useState } from "react";
import { fetchContentMedia } from "../../lib/content-api";
import { contentImageUrl } from "@bpf/ui/content/ContentRenderer";
import { Button } from "@bpf/ui/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@bpf/ui/ui/dialog";
export function MediaPicker({
  open,
  onClose,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  onChoose: (src: string) => void;
}) {
  const [sources, setSources] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) {
      setError("");
      void fetchContentMedia()
        .then((result) => setSources(result.sources))
        .catch((e) => setError(e instanceof Error ? e.message : "Photos could not load."));
    }
  }, [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent className="max-h-[85dvh] max-w-3xl overflow-y-auto">
        <DialogTitle>Choose an existing photo</DialogTitle>
        <DialogDescription>
          Using a photo here does not change its other crops or older versions.
        </DialogDescription>
        {error && <p role="alert">{error}</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sources.map((src, i) => (
            <Button
              key={src}
              variant="outline"
              className="h-auto flex-col p-2"
              aria-label={`Choose photo ${i + 1}`}
              onClick={() => {
                onChoose(src);
                onClose();
              }}
            >
              <img
                src={contentImageUrl(
                  { src, alt: "", fit: "contain", focalX: 50, focalY: 50 },
                  "draft",
                )}
                alt={`Library photo ${i + 1}`}
                className="aspect-[4/3] w-full object-contain"
              />
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
