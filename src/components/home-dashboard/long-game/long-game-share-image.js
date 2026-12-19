// The Long Game as a themed share poster: consistency grade rings and the
// most recent years as heatmaps, drawn natively so they take the theme.
import { drawPoster } from "@/components/share-poster";
import { getGradeAndColor } from "@/lib/consistency-grades";

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Object} share
 * @param {boolean} share.square
 * @param {string} share.title        The card's title, as the headline.
 * @param {string[]} share.dates      Distinct training dates, YYYY-MM-DD.
 * @param {Object[]} share.consistency processConsistency windows.
 * @param {number} share.longestStreak Weeks.
 * @param {number} share.activeStreak  Weeks, 0 when none.
 * @param {string} share.today         YYYY-MM-DD, so future days stay empty.
 */
export function drawLongGameImage(
  canvas,
  { square, title, dates, consistency, longestStreak, activeStreak, today },
) {
  const sorted = [...dates].sort();
  const firstYear = Number(sorted[0].slice(0, 4));
  const lastYear = Number(sorted.at(-1).slice(0, 4));
  const trained = new Set(sorted);
  const windows = (consistency ?? []).slice(0, square ? 4 : 5);
  return drawPoster(canvas, {
    square,
    kicker:
      firstYear === lastYear ? `${lastYear}` : `${firstYear} – ${lastYear}`,
    headline: title,
    stats: [
      [sorted.length, "TRAINING DAY"],
      [lastYear - firstYear + 1, "YEAR"],
      ...(longestStreak > 0 ? [[longestStreak, "WEEK BEST STREAK", true]] : []),
    ],
    ribbon: activeStreak >= 3 && {
      value: `${activeStreak} weeks`,
      note: "streak and counting",
    },
    body: (poster, area) =>
      drawBody(poster, area, { windows, trained, firstYear, lastYear, today }),
  });
}

function drawBody(
  poster,
  area,
  { windows, trained, firstYear, lastYear, today },
) {
  const {
    ctx,
    square,
    W,
    box,
    text,
    card,
    textColor,
    radius,
    token,
    display,
    font,
    primary,
  } = poster;
  const gap = square ? 18 : 28;
  const cardX = 48,
    cardW = W - 96;
  const pad = square ? 26 : 34;
  const shadowed = (y, h) => {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = square ? 30 : 48;
    ctx.shadowOffsetY = square ? 10 : 16;
    box(cardX, y, cardW, h, radius, card);
    ctx.restore();
  };

  let y = area.top;
  if (windows.length) {
    // One ring per consistency window, filled by its percentage.
    const ringsH = square ? 230 : 300;
    shadowed(y, ringsH);
    const column = (cardW - pad * 2) / windows.length;
    const r = Math.min(column * 0.32, ringsH * 0.26);
    const cy = y + ringsH * 0.42;
    windows.forEach((window, i) => {
      const cx = cardX + pad + column * (i + 0.5);
      const accent = token("chart-" + ((i % 5) + 1));
      ctx.lineCap = "round";
      ctx.lineWidth = r * 0.2;
      ctx.strokeStyle = textColor;
      ctx.globalAlpha = 0.1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const share = Math.max(0.02, Math.min(1, (window.percentage ?? 0) / 100));
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
      ctx.stroke();
      const grade = getGradeAndColor(window.percentage ?? 0)?.grade ?? "";
      text(
        grade,
        cx,
        cy + r * 0.04,
        r * 0.85,
        textColor,
        r * 1.5,
        "center",
        700,
        display,
      );
      text(
        window.label,
        cx,
        y + ringsH * 0.84,
        square ? 22 : 28,
        textColor,
        column - 12,
        "center",
        600,
        font,
        0.72,
      );
    });
    y += ringsH + gap;
  }

  // As many recent years as fit, newest first.
  const room = area.bottom - y;
  // Each year card fits its label and a 53 by 7 grid at full width.
  const labelSize = square ? 30 : 40;
  const cell = (cardW - pad * 2) / 53;
  const minYearH = pad * 2 + labelSize * 1.5 + cell * 7;
  const years = Math.max(
    1,
    Math.min(
      4,
      lastYear - firstYear + 1,
      Math.floor((room + gap) / (minYearH + gap)),
    ),
  );
  const yearH = Math.min(
    square ? 260 : 300,
    (room - gap * (years - 1)) / years,
  );
  for (let k = 0; k < years; k++) {
    const year = lastYear - k;
    shadowed(y, yearH);
    const jan1 = Date.UTC(year, 0, 1);
    const days = (Date.UTC(year + 1, 0, 1) - jan1) / 86400000;
    const offset = (new Date(jan1).getUTCDay() + 6) % 7; // Monday rows
    let count = 0;
    const gridH = cell * 7;
    const gridTop =
      y +
      pad +
      labelSize * 1.5 +
      Math.max(0, (yearH - pad * 2 - labelSize * 1.5 - gridH) / 2);
    for (let d = 0; d < days; d++) {
      const date = new Date(jan1 + d * 86400000).toISOString().slice(0, 10);
      if (date > today) break;
      const index = d + offset;
      const x = cardX + pad + Math.floor(index / 7) * cell;
      const cellY = gridTop + (index % 7) * cell;
      const hit = trained.has(date);
      if (hit) count += 1;
      box(
        x + cell * 0.09,
        cellY + cell * 0.09,
        cell * 0.82,
        cell * 0.82,
        radius ? cell * 0.22 : 0,
        hit ? primary : textColor,
        hit ? 1 : 0.08,
      );
    }
    text(
      String(year),
      cardX + pad,
      y + pad + labelSize * 0.55,
      labelSize,
      textColor,
      300,
    );
    text(
      `${count.toLocaleString()} ${count === 1 ? "day" : "days"}`,
      cardX + cardW - pad,
      y + pad + labelSize * 0.55,
      square ? 24 : 30,
      textColor,
      400,
      "right",
      600,
      font,
      0.72,
    );
    y += yearH + gap;
  }
}
