import { useState, useRef, useEffect } from "react";
import { Copy, Download, Link2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { journey } from "@/lib/analytics/journey";
import { buildShareUrl } from "@/lib/share-url";
import { canNativeShareFiles, downloadBlob } from "@/lib/recap-share-image";
import { UNIVERSES } from "@/lib/strength-circles/universe-percentiles";
import { getUniverseOfLabel } from "./strength-circles-chart";
import { drawStrengthStory } from "./strength-story-image";

const filename = "my-strength-story.png";
const groupCodes = ["general", "gym", "barbell", "powerlifting"];

export default function StrengthStoryDialog({ result, onClose }) {
  const [group, setGroup] = useState(result.group);
  const [native] = useState(canNativeShareFiles);
  useEffect(() => {
    journey("story_open");
  }, []);
  useEffect(() => {
    journey("story_group", groupCodes[UNIVERSES.indexOf(group)]);
  }, [group]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[95dvh] w-[94vw] max-w-sm gap-3 overflow-y-auto rounded-2xl p-4 sm:max-w-2xl sm:grid-cols-2 sm:items-center sm:gap-6 sm:p-6">
        <div className="sm:col-start-2 sm:row-start-1 sm:self-end">
          <DialogTitle>Share my strength</DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            Check all three lifts before sharing. Add the challenge link as a
            sticker in Instagram Stories.
          </DialogDescription>
          <select
            aria-label="Comparison group"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="bg-background mt-3 h-10 w-full rounded-md border px-2 text-sm font-medium"
          >
            {UNIVERSES.map((name) => (
              <option key={name} value={name}>
                {name} · {result.percentiles[name]}%
              </option>
            ))}
          </select>
        </div>
        <StoryActions
          key={group}
          result={result}
          group={group}
          native={native}
        />
      </DialogContent>
    </Dialog>
  );
}

// Prepare the file before the tap. Awaiting image generation in the click
// handler can lose the transient user activation required by mobile browsers.
function StoryActions({ result, group, native }) {
  const { weights, unit, percentiles, query } = result;
  const ref = useRef(null);
  const [image, setImage] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    drawStrengthStory(ref.current, percentiles, group, weights, unit)
      .then((blob) => {
        if (!cancelled) setImage(blob);
      })
      .catch(() => {
        if (!cancelled) {
          setMessage("Couldn’t create the image. You can still copy a link.");
          journey("story_error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [percentiles, group, weights, unit]);
  async function share() {
    setBusy(true);
    try {
      const file = new File([image], filename, { type: "image/png" });
      journey("story_native");
      await navigator.share({ files: [file] });
      journey("story_shared");
      setMessage("Image handed to the share sheet.");
    } catch (error) {
      if (error.name !== "AbortError") {
        journey("story_failed");
        setMessage(
          "Couldn’t share directly. Save the image and add it in Instagram.",
        );
      } else journey("story_cancel");
    } finally {
      setBusy(false);
    }
  }
  async function copy(challenge) {
    const text = challenge
      ? buildShareUrl("/how-strong-am-i", {
          utm_source: "sj-share",
          utm_medium: "challenge",
        })
      : `I'm stronger than ${percentiles[group]}% ${getUniverseOfLabel(group).toLowerCase()}. Squat ${weights.squat} ${unit}, bench ${weights.bench} ${unit}, deadlift ${weights.deadlift} ${unit}. How strong are you? ${buildShareUrl("/share/how-strong", { ...query, universe: group })}`;
    try {
      await navigator.clipboard.writeText(text);
      journey(challenge ? "challenge_copy" : "copy");
      setMessage(challenge ? "Challenge link copied." : "Result copied.");
    } catch {
      setMessage("Copy failed. Check clipboard permissions.");
    }
  }
  return (
    <>
      <canvas
        ref={ref}
        width="1080"
        height="1920"
        aria-label={`Stronger than ${percentiles[group]}% ${getUniverseOfLabel(group)}. Squat ${weights.squat}${unit}, bench ${weights.bench}${unit}, deadlift ${weights.deadlift}${unit}.`}
        role="img"
        className="mx-auto h-auto w-[min(56vw,26dvh)] rounded-xl bg-slate-950 shadow-lg sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:w-full"
      />
      <div className="grid gap-2 sm:col-start-2 sm:row-start-2 sm:self-start">
        <div className="flex gap-2">
          {native && (
            <Button
              className="flex-1 px-2"
              disabled={!image || busy}
              onClick={share}
            >
              <Share2 />
              Share image
            </Button>
          )}
          <Button
            className="flex-1 px-2"
            disabled={!image}
            variant={native ? "outline" : "default"}
            onClick={() => {
              downloadBlob(image, filename);
              journey("story_download");
              setMessage("Download started. Add the image to your Story.");
            }}
          >
            <Download />
            Save image
          </Button>
        </div>
        <Button variant="outline" onClick={() => copy(true)}>
          <Link2 />
          Copy challenge link
        </Button>
        <Button variant="ghost" onClick={() => copy(false)}>
          <Copy />
          Copy result
        </Button>
        <p className="text-muted-foreground text-center text-xs">
          The challenge link leaves out your numbers. Copy result includes your
          lifts{result.includesBio ? ", age, sex and bodyweight" : ""}.
        </p>
        <p role="status" className="text-center text-xs font-medium">
          {message || (!image ? "Preparing image…" : "")}
        </p>
      </div>
    </>
  );
}
