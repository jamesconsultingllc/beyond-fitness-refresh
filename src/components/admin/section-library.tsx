import { Image, Quote, Type, Users, Images, MousePointer2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { newSection, type ContentSection } from "@/lib/content";
const library = [
  { type: "text", name: "Text", description: "A heading and formatted paragraphs.", icon: Type },
  { type: "photoText", name: "Photo with text", description: "A photo, story and optional buttons.", icon: Image },
  { type: "trainers", name: "Meet the trainers", description: "Individual photos and biographies.", icon: Users },
  { type: "testimonials", name: "Client stories", description: "Quotes with optional client videos.", icon: Quote },
  { type: "gallery", name: "Photo collection", description: "Grouped photos visitors can scroll through.", icon: Images },
  { type: "cta", name: "Invitation", description: "A short message and a clear next step.", icon: MousePointer2 },
] as const;
export function SectionLibrary({ position, onClose, onInsert }: { position: number | null; onClose: () => void; onInsert: (section: ContentSection, position: number) => void }) {
  return <Dialog open={position !== null} onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogTitle>Add section here</DialogTitle><DialogDescription>Choose a section for this position. Your site's styling is already included.</DialogDescription><div className="grid gap-3 sm:grid-cols-2">{library.map(entry => <Button key={entry.type} variant="outline" className="h-auto flex-col items-start whitespace-normal p-4 text-left" onClick={() => { if (position !== null) onInsert(newSection(entry.type, crypto.randomUUID()), position); }}><span className="flex h-16 w-full items-center justify-center rounded bg-accent"><entry.icon className="size-8 text-copper" aria-hidden="true" /></span><span className="font-semibold">{entry.name}</span><span className="text-sm font-normal text-muted-foreground">{entry.description}</span></Button>)}</div></DialogContent></Dialog>;
}