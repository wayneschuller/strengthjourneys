import { artwork, drawRings } from "./strength-circles/strength-story-image";

const mint = "#54e7c1",
  gold = "#ffd16e",
  muted = "#b4c3d9";
const palette = [mint, "#ff886e", "#83baff", gold];
const number = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

export async function drawResult(canvas, card, wide) {
  const ctx = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  const bg = ctx.createRadialGradient(w * 0.25, 0, 0, w / 2, h / 2, h);
  bg.addColorStop(0, "#20364b");
  bg.addColorStop(0.65, "#10182a");
  bg.addColorStop(1, "#090e19");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  function text(
    value,
    x,
    y,
    size,
    color = "#fff",
    align = "center",
    max = w - 128,
  ) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = "bold " + size + "px Arial, sans-serif";
    ctx.fillText(value, x, y, max);
  }
  function box(x, y, width, height, fill, r = 30) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  const pen = { ctx, w, h, text, box };
  if (card.percentiles) {
    const x = wide ? 1410 : 540;
    drawRings(
      ctx,
      card.percentiles,
      card.group,
      wide ? 510 : 540,
      wide ? 510 : 750,
    );
    text(
      card.title.toUpperCase(),
      x,
      wide ? 244 : 228,
      72,
      "#fff",
      "center",
      810,
    );
    const art = await artwork(card.title);
    const y = wide ? 330 : 1260;
    if (art) {
      box(x - 207, y, 414, 238, "#f4f7fc");
      ctx.drawImage(art, x - 180, y + 8, 360, 218);
    }
    text(card.subtitle, x, wide ? 718 : 1606, 51, "#fff", "center", 828);
  } else if (card.series) drawChart(pen, card, wide);
  else await drawAchievement(pen, card);
  text(
    "strengthjourneys.xyz",
    w / 2,
    h - (wide ? 48 : 224),
    wide ? 32 : 39,
    mint,
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
      "image/png",
    ),
  );
}

async function drawAchievement({ ctx, text, box }, card) {
  const {
    title,
    headline,
    subtitle,
    lifts = [],
    goal,
    total,
    plates,
    footer,
  } = card;
  const images = await Promise.all(lifts.map((l) => artwork(l.name)));
  text(title.toUpperCase(), 540, 258, 69);
  if (goal) {
    const y = 737,
      r = 340;
    const arc = (start, end, color) => {
      ctx.beginPath();
      ctx.lineWidth = 78;
      ctx.strokeStyle = color;
      ctx.arc(540, y, r, start, end);
      ctx.stroke();
    };
    let angle = -Math.PI / 2;
    arc(0, Math.PI * 2, "#ffffff15");
    lifts.forEach(({ weight }, i) => {
      const length = (2 * Math.PI * weight) / Math.max(goal, total);
      if (length > 0)
        arc(angle, angle + length - Math.min(length / 4, 0.016), palette[i]);
      angle += length;
    });
    text(
      total >= goal ? "MEMBER" : "MY TOTAL",
      540,
      y - 112,
      38,
      total >= goal ? gold : mint,
    );
    text(headline, 540, y + 30, 114, "#fff", "center", 542);
    text(subtitle, 540, y + 118, 36, muted, "center", 490);
  } else {
    text(headline, 540, 484, 140, gold);
    text(subtitle, 540, 574, 45, muted);
  }
  if (plates) {
    box(134, 754, 812, 22, muted);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++)
        box(540 + side * (220 + 45 * i) - 19, 647, 38, 236, palette[i], 10);
    }
  }
  if (card.projections) {
    card.projections.forEach(({ reps, value }, i) => {
      const x = 220 + i * 320;
      box(x - 146, 1060, 292, 272, "#ffffff12");
      text(reps + " REPS", x, 1154, 34, muted);
      text(value, x, 1258, 54, mint, "center", 262);
    });
  }
  const grid = lifts.length > 3;
  const cols = grid ? 2 : lifts.length;
  const width = 960 / (cols || 1);
  const height = grid ? (plates ? 266 : 402) : goal ? 314 : 732;
  const top = 1500 - height * (grid ? 2 : 1);
  lifts.forEach(({ name, value, detail }, i) => {
    const x = 60 + width * ((i % cols) + 0.5),
      y = top + Math.floor(i / cols) * height;
    box(x - width / 2 + 9, y, width - 18, height - 18, "#f4f7fc");
    box(x - 49, y, 98, 10, palette[i], 5);
    const artHeight = height * (detail ? 0.42 : 0.53);
    if (images[i])
      ctx.drawImage(
        images[i],
        x - artHeight * 0.8,
        y + 14,
        artHeight * 1.6,
        artHeight,
      );
    text(
      name.toUpperCase(),
      x,
      y + height * (detail ? 0.59 : 0.68),
      grid ? 30 : 27,
      "#42516b",
      "center",
      width - 54,
    );
    text(
      value,
      x,
      y + height * (detail ? 0.76 : 0.87),
      grid ? 49 : 55,
      "#10182a",
      "center",
      width - 52,
    );
    if (detail)
      text(detail, x, y + height * 0.89, 30, "#42516b", "center", width - 50);
  });
  text(footer || "How strong are you?", 540, 1606, 52);
}

// Use the displayed series, including explicit training breaks. No DOM capture,
// hover state, tooltips or private session notes enter the exported image.
function drawChart({ ctx, w, h, text, box }, card, wide) {
  const { rows, series, title, subtitle, unit = "", byReps, demo } = card;
  const xValue = (row) =>
    byReps ? row.reps : (row.rechartsDate ?? Date.parse(row.date));
  const first = xValue(rows[0]),
    last = xValue(rows.at(-1));
  const left = wide ? 204 : 158,
    right = w - 100,
    top = wide ? 312 : 640,
    bottom = h - (wide ? 213 : 480);
  const x = (row) =>
    first === last
      ? (right + left) / 2
      : left + ((right - left) * (xValue(row) - first)) / (last - first);
  const values = series.flatMap(({ key }) =>
    rows.map((row) => row[key]).filter(Number.isFinite),
  );
  if (!values.length) throw new Error("No chart values");
  const peak = Math.max(...values);
  const step = Math.pow(10, Math.floor(Math.log10(peak || 1)) - 1);
  const min =
    unit === "%"
      ? 0
      : Math.max(0, Math.floor(Math.min(...values) / step - 1) * step);
  const max =
    unit === "%"
      ? 100
      : min + Math.ceil(((peak || 1) - min) / (4 * step)) * 4 * step;
  const y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
  text(
    (demo ? "DEMO   /   " : "") + title.toUpperCase(),
    w / 2,
    wide ? 105 : 254,
    wide ? 64 : 76,
  );
  text(subtitle, w / 2, wide ? 175 : 340, wide ? 37 : 45, muted);
  const format = (v) => number(v) + unit;
  if (!wide)
    text(card.highlight || "Peak  " + format(peak), w / 2, 487, 78, mint);
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4;
    ctx.fillStyle = "#ffffff26";
    ctx.fillRect(left, y(v), right - left, 2);
    text(number(v), left - 20, y(v) + 11, 32, muted, "right", left - 32);
  }
  if (byReps) {
    rows.forEach((row) => text(row.reps, x(row), bottom + 53, 31, muted));
  } else {
    const date = (ms) =>
      new Date(ms).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
    text(date(first), left, bottom + 57, 34, muted, "left");
    if (first !== last)
      text(date(last), right, bottom + 57, 34, muted, "right");
  }
  if (byReps) {
    for (const row of rows) {
      if (!row.isTested) continue;
      const a = y(row.achieved),
        b = y(row.potential);
      box(x(row) - 6, Math.min(a, b), 12, Math.abs(b - a), "#ffffff55", 6);
    }
  }
  series.forEach(({ key, label }, i) => {
    const color = palette[i];
    const column = wide ? i : i % 2;
    const slot = wide ? (w - 164) / series.length : 456;
    const lx = wide ? 82 + slot * column : 84 + column * slot;
    const ly = wide ? 247 : 559 + Math.floor(i / 2) * 49;
    box(lx, ly - 23, 25, 25, color, 12);
    text(label, lx + 42, ly, 33, "#fff", "left", slot - 54);
    ctx.strokeStyle = color;
    ctx.lineJoin = "round";
    ctx.lineWidth = rows.length > 250 ? 3 : 6;
    ctx.beginPath();
    // Close each area independently so long training gaps stay empty.
    if (!byReps) {
      const fill = ctx.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, color + "45");
      fill.addColorStop(1, color + "02");
      ctx.fillStyle = fill;
      let start = null;
      let previous = null;
      function finishSegment() {
        if (!start) return;
        ctx.stroke();
        if (series.length === 1) {
          ctx.lineTo(x(previous), bottom);
          ctx.lineTo(x(start), bottom);
          ctx.closePath();
          ctx.fill();
        }
        start = null;
      }
      for (const row of rows) {
        if (!Number.isFinite(row[key])) {
          finishSegment();
          continue;
        }
        if (!start) {
          start = row;
          ctx.beginPath();
          ctx.moveTo(x(row), y(row[key]));
        } else ctx.lineTo(x(row), y(row[key]));
        previous = row;
      }
      finishSegment();
    }
    ctx.fillStyle = color;
    for (const row of rows) {
      if (!Number.isFinite(row[key])) continue;
      ctx.beginPath();
      ctx.arc(
        x(row),
        y(row[key]),
        byReps ? (i === 0 ? 21 : 12) : rows.length > 80 ? 3 : 9,
        0,
        2 * Math.PI,
      );
      ctx.fill();
    }
  });
  const latest = rows.at(-1)[series[0].key];
  const summary =
    byReps || !Number.isFinite(latest)
      ? ""
      : wide
        ? "Peak  " + format(peak) + "   /   Latest  " + format(latest)
        : "Latest  " + format(latest);
  text(
    byReps
      ? "Repetitions · " + unit
      : card.footer
        ? (wide && card.highlight ? card.highlight + "  ·  " : "") + card.footer
        : summary,
    w / 2,
    wide ? 975 : 1606,
    wide ? 37 : 43,
  );
}
