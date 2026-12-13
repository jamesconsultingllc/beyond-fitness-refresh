import { useRef } from "react";
import {
  BookOpen,
  FileText,
  Image,
  Quote,
  Type,
  Users,
  Images,
  MousePointer2,
  Play,
  MessageSquare,
  Dumbbell,
  DollarSign,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { newSection, type ContentSection, type InsertableSectionType } from "@/lib/content";
const library = {
  text: {
    type: "text",
    name: "Text",
    description: "A heading and formatted paragraphs.",
    icon: Type,
  },
  photoText: {
    type: "photoText",
    name: "Photo with text",
    description: "A photo, story and optional buttons.",
    icon: Image,
  },
  trainers: {
    type: "trainers",
    name: "Meet the trainers",
    description: "Individual photos and biographies.",
    icon: Users,
  },
  testimonials: {
    type: "testimonials",
    name: "Client stories",
    description: "Quotes with optional client videos.",
    icon: Quote,
  },
  gallery: {
    type: "gallery",
    name: "Photo collection",
    description: "Grouped photos visitors can scroll through.",
    icon: Images,
  },
  cta: {
    type: "cta",
    name: "Invitation",
    description: "A short message and a clear next step.",
    icon: MousePointer2,
  },
  scripture: {
    type: "scripture",
    name: "Scripture",
    description: "A Bible verse and its reference.",
    icon: BookOpen,
  },
  video: {
    type: "video",
    name: "Video",
    description: "A titled YouTube video visitors can play.",
    icon: Play,
  },
  social: {
    type: "social",
    name: "Social post",
    description: "Post text and a link to the original.",
    icon: MessageSquare,
  },
  offers: {
    type: "offers",
    name: "What we offer",
    description: "Training highlights with icons and descriptions.",
    icon: Dumbbell,
  },
  documents: {
    type: "documents",
    name: "Documents",
    description: "Instructions and links to training documents.",
    icon: FileText,
  },
  pricing: {
    type: "pricing",
    name: "Pricing",
    description: "Training packages, prices and notes.",
    icon: DollarSign,
  },
} satisfies {
  [Type in InsertableSectionType]: {
    type: Type;
    name: string;
    description: string;
    icon: LucideIcon;
  };
};
export function SectionLibrary({
  position,
  onClose,
  onInsert,
}: {
  position: number | null;
  onClose: () => void;
  onInsert: (section: ContentSection, position: number) => void;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog
      open={position !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        onOpenAutoFocus={() => {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus();
          }
        }}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        <DialogTitle>Add section here</DialogTitle>
        <DialogDescription>
          Choose a section for this position. Your site's styling is already included. The page
          heading, contact form and Shop checkout are managed separately.
        </DialogDescription>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.values(library).map((entry) => (
            <Button
              key={entry.type}
              type="button"
              variant="outline"
              className="h-auto flex-col items-start whitespace-normal p-4 text-left"
              onClick={() => {
                if (position !== null)
                  onInsert(newSection(entry.type, crypto.randomUUID()), position);
              }}
            >
              <span className="flex h-16 w-full items-center justify-center rounded bg-accent">
                <entry.icon className="size-8 text-copper" aria-hidden="true" />
              </span>
              <span className="font-semibold">{entry.name}</span>
              <span className="text-sm font-normal text-muted-foreground">{entry.description}</span>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
