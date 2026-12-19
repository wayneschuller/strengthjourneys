// Render a training poster locally. Keep Story content clear of Instagram's
// top and bottom controls, with a compact side-by-side layout for group chats.
import { artwork } from "@/components/strength-circles/strength-story-image";
import { RECAP_EXPORT_WIDTH } from "@/lib/recap-share-image";

export async function drawSessionImage(
  canvas,
  { date, lifts, featured, square, weights },
) {
  const image = await artwork(featured.name);
  canvas.width = RECAP_EXPORT_WIDTH;
  canvas.height = square ? 1080 : 1920;
  const ctx = canvas.getContext("2d");
  const ink = "#080c16",
    paper = "#f1f4fa",
    mint = "#48e3c1",
    gold = "#ffce61";
  const accent = featured.pr ? gold : mint;
  function box(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function text(value, x, y, size, color, width, align = "left") {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = `bold ${size}px Arial, sans-serif`;
    let label = String(value);
    if (ctx.measureText(label).width > width * 1.4) {
      while (label.length && ctx.measureText(label + "…").width > width * 1.4)
        label = label.slice(0, -1);
      label += "…";
    }
    ctx.fillText(label, x, y, width);
  }
  function summary(lift) {
    if (weights) return lift.highlight;
    return `${lift.sets} ${lift.sets === 1 ? "set" : "sets"} · ${lift.reps} ${lift.reps === 1 ? "rep" : "reps"}`;
  }
  const background = ctx.createLinearGradient(0, 0, 1080, canvas.height);
  background.addColorStop(0, "#202b40");
  background.addColorStop(1, ink);
  box(0, 0, 1080, canvas.height, 0, background);
  const solo = lifts.length === 1;
  const start = (square ? 92 : 260) + (solo ? (square ? 120 : 180) : 0);
  const when = new Date(date + "T00:00:00Z").toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  text("TRAINING LOG", 64, start, 38, accent, 390);
  text(when, 1016, start, 38, paper, 530, "right");
  const y = start + 42;
  const height = square ? 360 : 716;
  box(64, y, 952, height, 42, paper);
  const cx = square && image ? 354 : 540;
  const width = square && image ? 510 : 860;
  if (image) {
    const w = square ? 380 : 600;
    ctx.drawImage(
      image,
      square ? 612 : 240,
      y + (square ? 66 : 34),
      w,
      w * 0.6,
    );
  }
  const baseline = y + (square ? 178 : image ? 538 : 344);
  text(
    featured.pr
      ? weights
        ? "PERSONAL RECORD"
        : "NEW PR TODAY"
      : "FEATURED LIFT",
    cx,
    baseline - (square ? 84 : 94),
    30,
    "#48556b",
    width,
    "center",
  );
  text(featured.name, cx, baseline, square ? 64 : 76, ink, width, "center");
  text(
    summary(featured),
    cx,
    baseline + (square ? 94 : 108),
    square ? 72 : 92,
    "#3970c0",
    width,
    "center",
  );
  const sets = lifts.reduce((sum, l) => sum + l.sets, 0);
  const reps = lifts.reduce((sum, l) => sum + l.reps, 0);
  const stats = y + height + 86;
  for (const [i, [count, label]] of [
    [lifts.length, "lift"],
    [sets, "set"],
    [reps, "rep"],
  ].entries()) {
    text(
      `${count} ${label}${count === 1 ? "" : "s"}`,
      220 + i * 320,
      stats,
      48,
      accent,
      290,
      "center",
    );
  }
  const others = lifts.filter((l) => l !== featured);
  const limit = square ? 4 : 5;
  const rows = others.length > limit ? others.slice(0, limit - 1) : others;
  const footer = solo ? stats + 152 : square ? 1010 : 1668;
  const spacing = (footer - stats - 65) / (Math.min(limit, others.length) + 1);
  rows.forEach((lift, i) => {
    const row = stats + (i + 1) * spacing + 16;
    box(64, row - 56, 952, 2, 0, "#ffffff28");
    text(lift.name, 64, row, 40, paper, 494);
    text(
      summary(lift) + (lift.pr ? "  PR" : ""),
      1016,
      row,
      40,
      lift.pr ? gold : paper,
      432,
      "right",
    );
  });
  if (others.length > limit)
    text(
      `+ ${others.length - rows.length} more lifts`,
      540,
      stats + limit * spacing + 16,
      36,
      paper,
      800,
      "center",
    );
  box(64, footer - 56, 952, 2, 0, "#ffffff28");
  text("strengthjourneys.xyz", 540, footer, 36, accent, 920, "center");
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
      "image/png",
    ),
  );
}
