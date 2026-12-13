import { useState, useEffect } from "react";
import { Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ShareDialog from "../share-dialog";
import { journey } from "@/lib/analytics/journey";
import { buildShareUrl } from "@/lib/share-url";

import { UNIVERSES } from "@/lib/strength-circles/universe-percentiles";
import { getUniverseOfLabel } from "./strength-circles-chart";
import { drawStrengthStory } from "./strength-story-image";

const filename = "my-strength-story.png";
const groupCodes = ["general", "gym", "barbell", "powerlifting"];

export default function StrengthStoryDialog({ result, onClose }) {
  const [group, setGroup] = useState(result.group);
  const { weights, unit, percentiles, query } = result;
  const [message, setMessage] = useState("");
  useEffect(() => {
    journey("story_open");
  }, []);
  useEffect(() => {
    journey("story_group", groupCodes[UNIVERSES.indexOf(group)]);
  }, [group]);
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
    <ShareDialog
      title="Share my strength"
      description="Check all three lifts before sharing. Add the challenge link as a sticker in Instagram Stories."
      track={journey}
      filename={filename}
      imageKey={group}
      onClose={onClose}
      renderImage={(canvas) =>
        drawStrengthStory(canvas, percentiles, group, weights, unit)
      }
      alt={`Stronger than ${percentiles[group]}% ${getUniverseOfLabel(group)}. Squat ${weights.squat}${unit}, bench ${weights.bench}${unit}, deadlift ${weights.deadlift}${unit}.`}
      controls={
        <select
          aria-label="Comparison group"
          value={group}
          onChange={(e) => {
            setMessage("");
            setGroup(e.target.value);
          }}
          className="bg-background mt-3 h-10 w-full rounded-md border px-2 text-sm font-medium"
        >
          {UNIVERSES.map((name) => (
            <option key={name} value={name}>
              {name} · {result.percentiles[name]}%
            </option>
          ))}
        </select>
      }
    >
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
      {message && (
        <p role="status" className="text-center text-xs">
          {message}
        </p>
      )}
    </ShareDialog>
  );
}
