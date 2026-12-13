import { getLiftArtwork } from "@/components/lift-artwork";
import { UNIVERSES } from "@/lib/strength-circles/universe-percentiles";
import { RECAP_EXPORT_WIDTH } from "@/lib/recap-share-image";

// Fixed pixels keep the preview and exported Story identical on every phone.
// Leave the top and bottom clear for Instagram's controls.
const colors = ["#ff805d", "#48e3c1", "#76adff", "#ffce61"];
const lifts = [
  ["squat", "Back Squat", "SQUAT"],
  ["bench", "Bench Press", "BENCH"],
  ["deadlift", "Deadlift", "DEADLIFT"],
];

export async function artwork(name) {
  const src = getLiftArtwork(name);
  if (!src) return null;
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

export async function drawStrengthStory(
  canvas,
  percentiles,
  group,
  weights,
  unit,
) {
  const images = await Promise.all(lifts.map(([, name]) => artwork(name)));
  canvas.width = RECAP_EXPORT_WIDTH;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  const accent = colors[UNIVERSES.indexOf(group)];
  const cx = 540,
    cy = 738;
  const text = (value, x, y, size, color = "#fff", weight = 700) => {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.fillText(value, x, y);
  };
  const bg = ctx.createRadialGradient(cx, cy, 100, cx, cy, 1150);
  bg.addColorStop(0, "#202b40");
  bg.addColorStop(1, "#080c16");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = accent + "0e";
  ctx.fillRect(0, 0, 1080, 1920);
  for (let y = 16; y < 1920; y += 32) {
    for (let x = 12; x < 1080; x += 32) {
      ctx.fillStyle = "#ffffff13";
      ctx.fillRect(x, y, 2, 2);
    }
  }
  text("MY STRENGTH", cx, 226, 68);
  drawRings(ctx, percentiles, group, cx, cy);
  const illustrated = images.every(Boolean);
  lifts.forEach(([key, , label], i) => {
    const x = 220 + i * 320;
    ctx.fillStyle = "#f1f4fa";
    ctx.beginPath();
    ctx.roundRect(x - 149, 1238, 298, 280, 32);
    ctx.fill();
    if (illustrated) ctx.drawImage(images[i], x - 115, 1242, 230, 138);
    text(label, x, illustrated ? 1416 : 1354, 27, "#48556b");
    text(weights[key] + unit, x, illustrated ? 1483 : 1431, 53, "#111827", 900);
  });
  text("How strong are you?", cx, 1622, 54);
  text("strengthjourneys.xyz", cx, 1686, 40, accent);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
      "image/png",
    ),
  );
}

export function drawRings(ctx, percentiles, group, cx, cy) {
  const accent = colors[UNIVERSES.indexOf(group)];
  const text = (value, x, y, size, color = "#fff", weight = 700) => {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.fillText(value, x, y);
  };
  const start = -Math.PI / 2;
  const tau = Math.PI * 2;
  for (let i = 0; i < 120; i++) {
    const a = start + (tau * i) / 120;
    const major = i % 10 === 0;
    ctx.strokeStyle = major ? "#ffffffaa" : "#ffffff45";
    ctx.lineWidth = major ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + 444 * Math.cos(a), cy + 444 * Math.sin(a));
    const radius = major ? 466 : 453;
    ctx.lineTo(cx + radius * Math.cos(a), cy + radius * Math.sin(a));
    ctx.stroke();
  }
  ctx.lineCap = "round";
  UNIVERSES.forEach((name, i) => {
    const radius = 409 - i * 45;
    const active = name === group;
    const end = start + (tau * percentiles[name]) / 100;
    ctx.lineWidth = active ? 37 : 29;
    ctx.strokeStyle = "#ffffff15";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, tau);
    ctx.stroke();
    if (!percentiles[name]) return;
    ctx.strokeStyle = colors[i];
    ctx.globalAlpha = active ? 1 : 0.66;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (active) {
      ctx.beginPath();
      ctx.arc(
        cx + radius * Math.cos(end),
        cy + radius * Math.sin(end),
        10,
        0,
        tau,
      );
      ctx.fillStyle = "white";
      ctx.fill();
    }
  });
  text("STRONGER THAN", cx, cy - 93, 31);
  text(percentiles[group] + "%", cx, cy + 52, 145, accent, 900);
  text(
    group === UNIVERSES[0] ? "of the" : "of",
    cx,
    cy + 110,
    32,
    "#c6ccdc",
    500,
  );
  text(group, cx, cy + 157, 34);
}
