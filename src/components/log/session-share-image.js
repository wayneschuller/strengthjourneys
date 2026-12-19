// The same themed poster is drawn for preview and download. Story margins
// leave room for Instagram's controls above and below the actual session.
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import {
  inlineExternalSvgs,
  RECAP_EXPORT_WIDTH,
} from "@/lib/recap-share-image";

export async function drawSessionImage(
  canvas,
  { date, week, lifts, featured, square, weights, illustrate },
) {
  const style = getComputedStyle(canvas);
  const token = (name) => style.getPropertyValue("--" + name).trim();
  const ordered = [featured, ...lifts.filter((lift) => lift !== featured)];
  const limit = square ? 4 : 5;
  const visible = ordered.slice(0, limit);
  const pictures = await Promise.all(
    visible.map((lift) => (illustrate ? loadArt(lift.name, style) : null)),
  );
  await document.fonts.ready;
  canvas.width = RECAP_EXPORT_WIDTH;
  canvas.height = square ? 1080 : 1920;
  const ctx = canvas.getContext("2d");
  const paper = token("background"),
    ink = token("foreground"),
    primary = token("primary"),
    inverse = token("primary-foreground"),
    card = token("card"),
    textColor = token("card-foreground");
  const font = token("font-sans") || style.fontFamily;
  const radius = parseFloat(token("radius")) === 0 ? 0 : 36;
  function box(x, y, w, h, r, color, opacity = 1) {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  function text(value, x, y, size, color, width, align = "left", weight = 800) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.font = `${weight} ${size}px ${font}`;
    let label = String(value);
    // Fit long results before abbreviating unusually long custom lift names.
    const length = ctx.measureText(label).width;
    if (length > width)
      ctx.font = `${weight} ${Math.max(28, (size * width) / length)}px ${font}`;
    if (ctx.measureText(label).width > width * 1.45) {
      while (label.length && ctx.measureText(label + "…").width > width * 1.45)
        label = label.slice(0, -1);
      label += "…";
    }
    ctx.fillText(label, x, y, width);
  }
  const top = square ? 38 : 226;
  const bottom = canvas.height - top;
  box(0, 0, 1080, canvas.height, 0, paper);
  for (let i = 0; i < canvas.height; i += 54) {
    box(0, i, 1080, 2, 0, ink, 0.055);
    box(i, 0, 2, canvas.height, 0, ink, 0.055);
  }
  const day = new Date(date + "T00:00:00Z");
  const stamp = day.toLocaleDateString(undefined, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const weekday = day.toLocaleDateString(undefined, {
    timeZone: "UTC",
    weekday: "long",
  });
  const header = square ? 224 : 328;
  box(48, top, 984, header, radius, primary);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(666 + 65 * i, top);
    ctx.rotate(0.42);
    box(0, 0, 24, header * 0.45, 0, inverse, 0.1);
    ctx.restore();
  }
  text(
    week ? "WEEK IN IRON" : weekday.toUpperCase(),
    86,
    top + header * 0.24,
    square ? 60 : 78,
    inverse,
    570,
  );
  text(
    week?.range ?? stamp,
    992,
    top + header * 0.24,
    42,
    inverse,
    322,
    "right",
    600,
  );
  box(86, top + header * 0.46, 908, 2, 0, inverse, 0.3);
  const total = (key) => lifts.reduce((sum, lift) => sum + lift[key], 0);
  const stats = week
    ? [
        [week.sessions, "DAY"],
        [week.sets, "SET"],
        ...(week.prs > 0 ? [[week.prs, "PR"]] : []),
      ]
    : [
        [lifts.length, "LIFT"],
        [total("sets"), "SET"],
        [total("reps"), "REP"],
      ];
  stats.forEach(([count, label], i) => {
    const x = stats.length === 2 ? 204 + i * 454 : 86 + i * 316;
    text(count, x, top + header * 0.73, square ? 68 : 88, inverse, 140);
    const offset = Math.min(140, ctx.measureText(String(count)).width);
    text(
      label + (count === 1 ? "" : "S"),
      x + offset + 14,
      top + header * 0.76,
      32,
      inverse,
      132,
      "left",
      600,
    );
  });
  const gap = square ? 14 : 24;
  const start = top + header + gap;
  const height =
    (bottom - start - 74 - gap * (visible.length - 1)) / visible.length;
  visible.forEach((lift, i) => {
    const y = start + i * (height + gap);
    const accent = token("chart-" + (i + 1));
    box(48, y, 984, height, radius, card);
    box(48, y, 984, height, radius, accent, 0.105);
    box(48, y + height * 0.18, 12, height * 0.64, 6, accent);
    const art = pictures[i];
    const tall = height > 490;
    const artWidth = Math.min(tall ? 600 : 374, height * (tall ? 0.69 : 1.48));
    const cx = tall ? 540 : 90;
    const align = tall ? "center" : "left";
    const width = tall ? 890 : art ? 900 - artWidth : 620;
    const rowHeight = tall ? height * 0.48 : height;
    const base = tall ? y + height * 0.47 : y;
    if (art) {
      const left = tall ? 540 - artWidth / 2 : 1000 - artWidth;
      const mid = y + height * (tall ? 0.25 : 0.5);
      box(
        left,
        mid - artWidth * 0.3,
        artWidth,
        artWidth * 0.6,
        radius,
        accent,
        0.12,
      );
      ctx.drawImage(art, left, mid - artWidth * 0.3, artWidth, artWidth * 0.6);
    } else {
      drawSets(
        lift.repsBySet,
        tall ? 190 : 762,
        y + height * (tall ? 0.36 : 0.64),
        tall ? 700 : 222,
        height * (tall ? 0.26 : 0.35),
        accent,
      );
    }
    const result = weights
      ? lift.highlight
      : `${lift.sets} ${lift.sets === 1 ? "set" : "sets"} · ${lift.reps} ${lift.reps === 1 ? "rep" : "reps"}`;
    const hasBadges = lift.badges.length > 0;
    text(
      lift.name,
      cx,
      base + rowHeight * (hasBadges ? 0.21 : 0.32),
      Math.min(65, rowHeight * 0.22),
      textColor,
      width,
      align,
      650,
    );
    text(
      result,
      cx,
      base + rowHeight * (hasBadges ? 0.51 : 0.66),
      Math.min(96, rowHeight * 0.3),
      textColor,
      width,
      align,
    );
    if (hasBadges) {
      const badgeHeight = Math.min(68, rowHeight * 0.24);
      const size = Math.min(36, badgeHeight * 0.69);
      ctx.font = `700 ${size}px ${font}`;
      const badges = lift.badges.map(({ label, icon }) => `${icon} ${label}`);
      const lengths = badges.map((label) => ctx.measureText(label).width + 36);
      const full = lengths.reduce((a, b) => a + b, 0);
      const ratio = Math.min(1, (width - 14) / full);
      let x = tall ? 540 - (full * ratio + 14 * (badges.length - 1)) / 2 : cx;
      badges.forEach((label, j) => {
        const w = lengths[j] * ratio;
        const mid = base + rowHeight * 0.81;
        box(x, mid - badgeHeight / 2, w, badgeHeight, badgeHeight / 2, primary);
        text(label, x + w / 2, mid, size, inverse, w - 18, "center", 700);
        x += w + 14;
      });
    }
  });
  // In place of a missing or disabled illustration, show the actual set sequence.
  function drawSets(reps, x, bottom, width, height, color) {
    const values = reps.slice(-24);
    const max = Math.max(1, ...values);
    const step = Math.min(width / values.length, height * 0.65);
    const start = x + (width - step * values.length) / 2;
    values.forEach((value, i) => {
      const h = Math.max(4, (height * value) / max);
      box(start + (i + 0.11) * step, bottom - h, step * 0.78, h, 8, color);
    });
    text(
      "REPS / SET",
      x + width / 2,
      bottom + 32,
      26,
      textColor,
      width,
      "center",
      600,
    );
  }
  text("strengthjourneys.xyz", 50, bottom - 24, 38, ink, 570);
  if (lifts.length > limit)
    text(
      `+ ${lifts.length - limit} more ${lifts.length - limit === 1 ? "lift" : "lifts"}`,
      1030,
      bottom - 24,
      34,
      ink,
      400,
      "right",
    );
  else {
    box(838, bottom - 26, 190, 9, 4, ink);
    for (const x of [853, 875, 973, 995])
      box(
        x,
        bottom - (x === 875 || x === 973 ? 50 : 40),
        18,
        x === 875 || x === 973 ? 56 : 36,
        6,
        ink,
      );
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
      "image/png",
    ),
  );
}

// Inline the same registry symbol and kit colours that the log displays.
async function loadArt(name, style) {
  const art = getCuratedLift(name)?.artwork;
  if (!art) return null;
  let url;
  try {
    const image = new Image();
    if (art.themed) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 1000 600");
      svg.setAttribute("width", "1000");
      svg.setAttribute("height", "600");
      const use = document.createElementNS(svg.namespaceURI, "use");
      use.setAttribute("href", art.src + "#art");
      svg.append(use);
      await inlineExternalSvgs(svg, style);
      if (!svg.querySelector("symbol")) return null;
      url = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(svg)], {
          type: "image/svg+xml",
        }),
      );
    }
    image.src = url ?? art.src;
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
