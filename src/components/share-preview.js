import { useState } from "react";
import dynamic from "next/dynamic";
import { ShareCopyButton } from "./share-copy-button";

const Preview = dynamic(() => import("./result-preview"), { ssr: false });

// Take a snapshot only when requested. Live charts continue responding to hover,
// range changes and data refreshes behind the dialog.
export function SharePreview({
  getCard,
  children,
  label = "Share result",
  ...props
}) {
  const [card, setCard] = useState(null);
  return (
    <>
      <ShareCopyButton
        label={label}
        onClick={() => setCard(getCard())}
        {...props}
      />
      {card && (
        <Preview card={card} onClose={() => setCard(null)}>
          {children}
        </Preview>
      )}
    </>
  );
}

export function ChartShare({ rows, series, ...details }) {
  if (!rows?.length || !series.length) return null;
  return (
    <div data-copy-exclude className="mt-3 flex justify-end">
      <SharePreview
        label="Share chart"
        variant="ghost"
        getCard={() => ({ ...details, rows, series })}
      />
    </div>
  );
}
