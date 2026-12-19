// Keep a snapshot while the dialog is open so a sync cannot change a preview mid-share.
import { useTheme } from "next-themes";
import Link from "next/link";
import { stashAiAssistantPrompt } from "@/lib/ai/review-prompts";
import { ShareCopyButton } from "@/components/share-copy-button";
import { useState } from "react";
import {
  Bot,
  Copy,
  ImageIcon,
  MessageSquareText,
  NotebookText,
  Share2,
  Smartphone,
  Square,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import ShareDialog, { ImageActions } from "@/components/share-dialog";
import {
  orderBigFourFirst,
  sessionHighlights,
  socialSessionText,
} from "@/components/log/session-copy-text";
import { BIG_FOUR_LIFT_TYPE_SET } from "@/lib/lifts/lift-registry";
import { drawSessionImage } from "@/components/log/session-share-image";
import { sendShareEvent, shareImageFormat } from "@/lib/share-telemetry";

export function SessionShareDialog({
  sessionDate,
  details,
  surface,
  ...session
}) {
  return (
    <TrainingShareButton
      surface={surface}
      getPreview={() => {
        const lifts = orderBigFourFirst(sessionHighlights(session));
        return {
          date: sessionDate,
          details,
          lifts,
          social: socialSessionText(sessionDate, lifts),
        };
      }}
    />
  );
}

/**
 * The share button and its Text, Image and Full Log dialog. getPreview runs
 * on open and returns { social, details } plus either the lifts of a session
 * or week ({ date, lifts, week }) or its own `image`:
 *   { draw(canvas, { square, illustrate, weights }), toggles, name, alt }
 * where toggles lists the switches it uses ("illustrate", "weights").
 */
export function TrainingShareButton({
  getPreview,
  weekly = false,
  aiReviewLink,
  compact = false,
  surface,
  title = weekly ? "Share week" : "Share session",
  description = "Only Full Log includes your saved notes.",
}) {
  const [snapshot, setSnapshot] = useState(null);
  return (
    <>
      <ShareCopyButton
        label={title}
        iconOnly={compact}
        variant={compact ? "outline" : "default"}
        aria-haspopup="dialog"
        className={compact ? "size-9 shrink-0" : "h-12 rounded-xl px-2 sm:px-5"}
        onClick={() => {
          setSnapshot(getPreview());
          sendShareEvent(surface, "open");
        }}
      />
      {snapshot && (
        <ShareDialog
          title={title}
          description={description}
          onClose={() => setSnapshot(null)}
          formats={
            <Formats
              {...snapshot}
              aiReviewLink={aiReviewLink}
              surface={surface}
            />
          }
        />
      )}
    </>
  );
}

// The poster for a session or a week, from its lifts.
function liftsImage({ date, lifts, week }) {
  // The image leads with a Big Four PR, then a Big Four record, then any
  // PR, then the first lift (a Big Four lift whenever one was trained).
  const bigFour = (l) => BIG_FOUR_LIFT_TYPE_SET.has(l.name);
  const featured =
    lifts.find((l) => bigFour(l) && l.pr) ??
    lifts.find((l) => bigFour(l) && l.recordBadge) ??
    lifts.find((l) => l.pr) ??
    lifts[0];
  return {
    toggles: ["illustrate", "weights"],
    name: `${week ? "week-" : ""}${date}`,
    alt: `${week ? "Week of" : "Training session on"} ${date} featuring ${featured.name}`,
    draw: (canvas, options) =>
      drawSessionImage(canvas, { date, week, lifts, featured, ...options }),
  };
}

function Formats({
  date,
  lifts,
  details,
  social,
  week,
  image: customImage,
  aiReviewLink,
  surface,
}) {
  const [text, setText] = useState(social);
  const [square, setSquare] = useState(false);
  const { resolvedTheme } = useTheme();
  const [illustrate, setIllustrate] = useState(true);
  const [weights, setWeights] = useState(true);
  const [image] = useState(
    () => customImage ?? liftsImage({ date, lifts, week }),
  );
  const options = {
    square,
    ...(image.toggles.includes("illustrate") && { illustrate }),
    ...(image.toggles.includes("weights") && { weights }),
  };
  return (
    <Tabs
      defaultValue="social"
      className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)]"
    >
      <TabsList className="grid h-12 w-full grid-cols-3 rounded-xl">
        {[
          ["social", MessageSquareText, "Text"],
          ["image", ImageIcon, "Image"],
          ["ai", NotebookText, "Full Log"],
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
      <TabsContent value="social" className="min-h-0 overflow-auto">
        <TextPreview text={text} onChange={setText} surface={surface} />
      </TabsContent>
      <TabsContent value="ai" className="min-h-0 overflow-auto">
        <TextPreview
          text={details}
          aiReviewLink={aiReviewLink}
          surface={surface}
        />
      </TabsContent>
      <TabsContent
        value="image"
        className="grid min-h-0 grid-rows-[auto_minmax(12rem,1fr)_auto] gap-2 overflow-auto sm:grid-cols-[minmax(0,1fr)_16rem] sm:grid-rows-[minmax(14rem,1fr)_minmax(8rem,1fr)] sm:items-center"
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
          {image.toggles.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-1">
              {image.toggles.includes("illustrate") && (
                <label className="flex items-center justify-between text-sm">
                  Artwork
                  <Switch
                    checked={illustrate}
                    onCheckedChange={setIllustrate}
                  />
                </label>
              )}
              {image.toggles.includes("weights") && (
                <label className="flex items-center justify-between text-sm">
                  Weights
                  <Switch checked={weights} onCheckedChange={setWeights} />
                </label>
              )}
            </div>
          )}
        </div>
        <ImageActions
          key={JSON.stringify([options, resolvedTheme])}
          canvasClassName="max-w-full max-h-full h-auto w-auto justify-self-center self-center rounded-xl shadow-md sm:col-start-1 sm:row-span-2 sm:row-start-1"
          square={square}
          copyImage
          track={(event) =>
            IMAGE_FAILURES[event]
              ? sendShareEvent(surface, "failed", IMAGE_FAILURES[event])
              : sendShareEvent(
                  surface,
                  IMAGE_EVENTS[event],
                  shareImageFormat(options),
                )
          }
          filename={`strength-journeys-${image.name}-${square ? "square" : "story"}.png`}
          alt={image.alt}
          renderImage={(canvas) => image.draw(canvas, options)}
        />
      </TabsContent>
    </Tabs>
  );
}

// ImageActions reports its own event names; map them onto our counters.
const IMAGE_EVENTS = {
  story_download: "save_image",
  copy_image: "copy_image",
  story_native: "share_image",
  story_shared: "share_image_done",
  story_cancel: "share_image_cancel",
  story_error: "image_error",
};
const IMAGE_FAILURES = {
  story_failed: "share_image",
  copy_image_failed: "copy_image",
};

function TextPreview({ text, onChange, aiReviewLink, surface }) {
  const copyAction = onChange ? "copy_text" : "copy_details";
  const [message, setMessage] = useState("");
  async function send(share) {
    try {
      if (share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setMessage(share ? "" : "Copied to clipboard.");
      sendShareEvent(surface, share ? "share_text" : copyAction);
    } catch (error) {
      if (error.name !== "AbortError")
        sendShareEvent(surface, "failed", share ? "share_text" : copyAction);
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
    <div className="grid h-full grid-rows-[auto_minmax(7rem,1fr)_auto_auto] gap-3 pt-1">
      <p className="text-muted-foreground text-sm">
        {onChange
          ? "One highlight per lift. Edit your message before sharing."
          : "Every saved set, missed attempt and note. Review before pasting into an AI chat."}
      </p>
      <textarea
        className="bg-muted/40 h-full w-full resize-none rounded-xl border p-3 text-base sm:text-sm"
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
        {aiReviewLink && (
          <Button asChild variant="outline">
            <Link
              href={aiReviewLink.href}
              onClick={() => {
                stashAiAssistantPrompt(aiReviewLink);
                sendShareEvent(surface, "ai_review");
              }}
            >
              <Bot />
              AI review
            </Link>
          </Button>
        )}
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
      <p role="status" className="min-h-4 text-center text-xs">
        {message}
      </p>
    </div>
  );
}
