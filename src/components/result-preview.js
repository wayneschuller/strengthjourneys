import { useState } from "react";
import ShareDialog from "./share-dialog";
import { drawResult } from "./share-result-image";
import { Button } from "@/components/ui/button";

export default function ResultPreview({ card, onClose, children }) {
  const [wide, setWide] = useState(false);
  const chart = Boolean(card.series || card.percentiles);
  const filename = chart
    ? wide
      ? "progress-landscape.png"
      : "progress-story.png"
    : "strength-result.png";
  return (
    <ShareDialog
      title={chart ? "Share chart" : "Share result"}
      description={
        card.description ||
        (chart
          ? "Choose a format for your chart."
          : "Check your results before sharing.")
      }
      onClose={onClose}
      wide={wide}
      copyImage={chart}
      filename={filename}
      alt={[card.title, card.headline, card.subtitle]
        .filter(Boolean)
        .join(". ")}
      renderImage={(canvas) => drawResult(canvas, card, wide)}
      controls={
        chart && (
          <div
            role="group"
            aria-label="Image format"
            className="bg-muted mt-3 grid grid-cols-2 gap-1 rounded-lg p-1"
          >
            {["Story · 9:16", "Landscape · 16:9"].map((name, i) => (
              <Button
                key={name}
                size="sm"
                className="px-1 text-xs"
                aria-pressed={wide === Boolean(i)}
                variant={wide === Boolean(i) ? "default" : "ghost"}
                onClick={() => setWide(Boolean(i))}
              >
                {name}
              </Button>
            ))}
          </div>
        )
      }
    >
      {children}
    </ShareDialog>
  );
}
