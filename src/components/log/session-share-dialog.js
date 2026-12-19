// Keep a snapshot while the dialog is open so a sync cannot change a preview mid-share.
import { useState } from "react";
import {
  Bot,
  Copy,
  ImageIcon,
  MessageCircle,
  Share2,
  Smartphone,
  Square,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ImageActions } from "@/components/share-dialog";
import {
  sessionHighlights,
  socialSessionText,
} from "@/components/log/session-copy-text";
import { drawSessionImage } from "@/components/log/session-share-image";

export function SessionShareDialog({
  sessionDate,
  details,
  sessionLiftsWithPending,
  isMetric,
}) {
  const [snapshot, setSnapshot] = useState(null);
  return (
    <Dialog
      onOpenChange={(open) =>
        setSnapshot(
          open
            ? {
                details,
                lifts: sessionHighlights(sessionLiftsWithPending, isMetric),
              }
            : null,
        )
      }
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="h-12 gap-2 rounded-xl px-2 sm:px-5"
        >
          <Share2 />
          Share session
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[96dvh] w-[94vw] gap-3 overflow-y-auto rounded-2xl p-4 sm:max-w-2xl sm:p-6">
        <div>
          <DialogTitle>Share session</DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            Only AI details include your saved notes.
          </DialogDescription>
        </div>
        {snapshot && <Formats date={sessionDate} {...snapshot} />}
      </DialogContent>
    </Dialog>
  );
}

function Formats({ date, lifts, details }) {
  const [text, setText] = useState(() => socialSessionText(date, lifts));
  const [square, setSquare] = useState(false);
  const [weights, setWeights] = useState(true);
  const [featured, setFeatured] = useState(
    () => lifts.find((l) => l.pr) ?? lifts[0],
  );
  return (
    <Tabs defaultValue="social" className="min-w-0">
      <TabsList className="grid h-12 w-full grid-cols-3 rounded-xl">
        {[
          ["social", MessageCircle, "Social"],
          ["image", ImageIcon, "Image"],
          ["ai", Bot, "AI details"],
        ].map(([key, Icon, label]) => (
          <TabsTrigger
            key={key}
            value={key}
            className="h-full gap-1.5 rounded-lg px-1 text-xs sm:text-sm"
          >
            <Icon size={16} />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="social">
        <TextPreview text={text} onChange={setText} />
      </TabsContent>
      <TabsContent value="ai">
        <TextPreview text={details} />
      </TabsContent>
      <TabsContent
        value="image"
        className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-center"
      >
        <div className="grid min-w-0 gap-2 sm:col-start-2 sm:self-end">
          <div className="flex gap-1">
            {[
              ["Story", Smartphone],
              ["Square", Square],
            ].map(([label, Icon], i) => (
              <Button
                key={label}
                size="sm"
                className="flex-1 px-2"
                aria-pressed={square === Boolean(i)}
                variant={square === Boolean(i) ? "secondary" : "ghost"}
                onClick={() => setSquare(Boolean(i))}
              >
                <Icon />
                {label}
              </Button>
            ))}
          </div>
          <p className="text-muted-foreground text-center text-xs">
            {square
              ? "Square post · 1080 × 1080"
              : "Instagram Story · 1080 × 1920"}
          </p>
          {lifts.length > 1 && (
            <label className="min-w-0 text-xs font-medium">
              Featured lift
              <select
                className="bg-background mt-1 block w-full rounded-lg border p-2 text-sm"
                value={featured.name}
                onChange={(e) =>
                  setFeatured(lifts.find((l) => l.name === e.target.value))
                }
              >
                {lifts.map((l) => (
                  <option key={l.name} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center justify-between text-sm">
            Show weights
            <Switch checked={weights} onCheckedChange={setWeights} />
          </label>
        </div>
        <ImageActions
          key={JSON.stringify([featured.name, square, weights])}
          square={square}
          copyImage
          filename={`strength-journeys-${date}-${square ? "square" : "story"}.png`}
          alt={`Training session on ${date} featuring ${featured.name}`}
          renderImage={(canvas) =>
            drawSessionImage(canvas, { date, lifts, featured, square, weights })
          }
        />
      </TabsContent>
    </Tabs>
  );
}

function TextPreview({ text, onChange }) {
  const [message, setMessage] = useState("");
  async function send(share) {
    try {
      if (share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setMessage(share ? "" : "Copied to clipboard.");
    } catch (error) {
      setMessage(
        error.name === "AbortError"
          ? ""
          : share
            ? "Try copying the text instead."
            : "Select the text above and copy it manually.",
      );
    }
  }
  return (
    <div className="grid gap-3 pt-1">
      <p className="text-muted-foreground text-sm">
        {onChange
          ? "One highlight per lift. Edit your message before sharing."
          : "Every saved set, missed attempt and note. Review before pasting into an AI chat."}
      </p>
      <textarea
        className="bg-muted/40 h-[min(35dvh,18rem)] w-full resize-y rounded-xl border p-3 text-base sm:text-sm"
        aria-label={onChange ? "Social message" : "Full session details"}
        value={text}
        readOnly={!onChange}
        onChange={(e) => {
          setMessage("");
          onChange?.(e.target.value);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          className="flex-1"
          disabled={!text.trim()}
          onClick={() => send(false)}
        >
          <Copy />
          {onChange ? "Copy text" : "Copy full details"}
        </Button>
        {onChange && typeof navigator !== "undefined" && navigator.share && (
          <Button
            className="flex-1"
            variant="outline"
            disabled={!text.trim()}
            onClick={() => send(true)}
          >
            <Share2 />
            Share text
          </Button>
        )}
      </div>
      <p role="status" className="text-center text-xs">
        {message}
      </p>
    </div>
  );
}
