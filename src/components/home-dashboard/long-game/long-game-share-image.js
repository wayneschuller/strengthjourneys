// The Long Game as a themed share poster: consistency grade rings, then the
// view the athlete has open on the card (daily years, weekly or monthly
// patterns, or the streak board), drawn natively so it takes the theme.
import { drawPoster } from "@/components/share-poster";
import { getGradeAndColor } from "@/lib/consistency-grades";
import {
  getCalendarYearWeekIndexFromWeekKey,
  getWeekKeyFromDateStr,
} from "@/lib/date-utils";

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
 * @param {string} share.view          "daily", "weekly", "monthly" or "streaks".
 * @param {Object[]} share.streaks     The streak leaderboard.
 */
export function drawLongGameImage(
  canvas,
  {
    square,
    title,
    dates,
    consistency,
    longestStreak,
    activeStreak,
    today,
    view = "daily",
    streaks = [],
  },
) {
  const sorted = [...dates].sort();
  const firstYear = Number(sorted[0].slice(0, 4));
  const lastYear = Number(sorted.at(-1).slice(0, 4));
  const trained = new Set(sorted);
  // One row of rings fits, so it shows the longest windows (the last ones,
  // still in short to long order): years of consistency tell this story.
  const windows = (consistency ?? []).slice(square ? -4 : -5);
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
      drawBody(poster, area, {
        windows,
        trained,
        firstYear,
        lastYear,
        today,
        view,
        streaks,
      }),
  });
}

function drawBody(
  poster,
  area,
  { windows, trained, firstYear, lastYear, today, view, streaks },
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
    poster.outline(cardX, y, cardW, h, radius);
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

  const section = { ...poster, cardX, cardW, pad, gap, shadowed };
  const rest = { top: y, bottom: area.bottom };
  if (view === "weekly")
    return drawPatternRows(
      section,
      rest,
      weeklyRows(trained, firstYear, lastYear, today),
      53,
      "Every week, brighter for more sessions",
    );
  if (view === "monthly")
    return drawPatternRows(
      section,
      rest,
      monthlyRows(trained, firstYear, lastYear, today),
      12,
      "Every month, brighter for more training",
    );
  if (view === "streaks" && streaks.length)
    return drawStreaks(section, rest, streaks);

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

// One row per year, newest first, as many as fit. Each row is a list of
// levels from 0 (nothing) to 1 (the brightest), or null for the future.
function drawPatternRows(section, area, rows, columns, caption) {
  const {
    square,
    text,
    box,
    primary,
    textColor,
    font,
    radius,
    cardX,
    cardW,
    pad,
    shadowed,
  } = section;
  const captionSize = square ? 24 : 30;
  const labelW = square ? 76 : 96;
  const cell = (cardW - pad * 2 - labelW) / columns;
  const rowGap = columns > 20 ? cell * 0.35 : cell * 0.12;
  const rowH = Math.min(columns > 20 ? cell : cell * 0.42, square ? 40 : 56);
  const height = area.bottom - area.top;
  const fit = Math.max(
    1,
    Math.floor(
      (height - pad * 2 - captionSize * 1.6 + rowGap) / (rowH + rowGap),
    ),
  );
  const shown = rows.slice(-fit).reverse();
  const cardH =
    pad * 2 + captionSize * 1.6 + shown.length * (rowH + rowGap) - rowGap;
  shadowed(area.top, cardH);
  text(
    caption,
    cardX + pad,
    area.top + pad + captionSize * 0.5,
    captionSize,
    textColor,
    cardW - pad * 2,
    "left",
    600,
    font,
    0.72,
  );
  shown.forEach(({ year, levels }, r) => {
    const y = area.top + pad + captionSize * 1.6 + r * (rowH + rowGap);
    text(
      String(year),
      cardX + pad,
      y + rowH / 2,
      Math.min(rowH * 0.9, square ? 24 : 30),
      textColor,
      labelW - 12,
    );
    levels.forEach((level, c) => {
      if (level === null) return;
      const gapX = columns > 20 ? cell * 0.16 : cell * 0.06;
      box(
        cardX + pad + labelW + c * cell + gapX / 2,
        y,
        cell - gapX,
        rowH,
        radius ? Math.min(rowH, cell) * 0.22 : 0,
        level > 0 ? primary : textColor,
        level > 0 ? 0.25 + 0.75 * level : 0.08,
      );
    });
  });
}

// Sessions per calendar week, capped at three like the card's weekly view.
function weeklyRows(trained, firstYear, lastYear, today) {
  const counts = new Map();
  for (const date of trained) {
    const year = Number(date.slice(0, 4));
    const week = getCalendarYearWeekIndexFromWeekKey(
      year,
      getWeekKeyFromDateStr(date),
    );
    const key = `${year}:${week}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const thisYear = Number(today.slice(0, 4));
  const thisWeek = getCalendarYearWeekIndexFromWeekKey(
    thisYear,
    getWeekKeyFromDateStr(today),
  );
  const rows = [];
  for (let year = firstYear; year <= lastYear; year++) {
    const levels = Array.from({ length: 53 }, (_, i) => {
      if (year === thisYear && i + 1 > thisWeek) return null;
      return Math.min(3, counts.get(`${year}:${i + 1}`) ?? 0) / 3;
    });
    rows.push({ year, levels });
  }
  return rows;
}

// Training days per month, shaded by how the month ranks across the whole
// history, as the card's monthly view does.
function monthlyRows(trained, firstYear, lastYear, today) {
  const counts = new Map();
  for (const date of trained) {
    const key = date.slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ranked = [...counts.values()].sort((a, b) => a - b);
  const level = (count) => {
    if (!count) return 0;
    const index = ranked.lastIndexOf(count);
    return ranked.length === 1 ? 1 : 0.2 + 0.8 * (index / (ranked.length - 1));
  };
  const thisMonth = today.slice(0, 7);
  const rows = [];
  for (let year = firstYear; year <= lastYear; year++) {
    const levels = Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, "0")}`;
      if (key > thisMonth) return null;
      return level(counts.get(key));
    });
    rows.push({ year, levels });
  }
  return rows;
}

// The longest streaks as bars, longest first, with the running one marked.
function drawStreaks(section, area, streaks) {
  const {
    square,
    text,
    box,
    primary,
    textColor,
    token,
    font,
    radius,
    cardX,
    cardW,
    pad,
    shadowed,
  } = section;
  const ranked = [...streaks]
    .sort((a, b) => b.weeks - a.weeks || b.endWeek.localeCompare(a.endWeek))
    .slice(0, square ? 5 : 8);
  const captionSize = square ? 24 : 30;
  const height = area.bottom - area.top;
  const rowGap = square ? 12 : 18;
  const rowH = Math.min(
    square ? 44 : 64,
    (height - pad * 2 - captionSize * 1.6 - rowGap * (ranked.length - 1)) /
      ranked.length,
  );
  const cardH =
    pad * 2 + captionSize * 1.6 + ranked.length * (rowH + rowGap) - rowGap;
  shadowed(area.top, cardH);
  text(
    "Longest streaks, 3+ sessions every week",
    cardX + pad,
    area.top + pad + captionSize * 0.5,
    captionSize,
    textColor,
    cardW - pad * 2,
    "left",
    600,
    font,
    0.72,
  );
  const barMax = cardW - pad * 2;
  const longest = ranked[0].weeks;
  const month = (weekKey) =>
    new Date(weekKey + "T00:00:00Z").toLocaleDateString(undefined, {
      timeZone: "UTC",
      month: "short",
      year: "numeric",
    });
  ranked.forEach((streak, i) => {
    const y = area.top + pad + captionSize * 1.6 + i * (rowH + rowGap);
    const w = Math.max(rowH * 2.2, (barMax * streak.weeks) / longest);
    box(
      cardX + pad,
      y,
      w,
      rowH,
      radius ? rowH / 2 : 0,
      streak.isActive ? token("chart-1") : primary,
      1,
    );
    const label = `${streak.weeks} weeks`;
    const range = streak.isActive
      ? `${month(streak.startWeek)} → now`
      : `${month(streak.startWeek)} → ${month(streak.endWeek)}`;
    const size = rowH * 0.46;
    const drawn = text(
      label,
      cardX + pad + rowH * 0.4,
      y + rowH / 2,
      size,
      section.inverse,
      w - rowH * 0.8,
    );
    const after = cardX + pad + rowH * 0.4 + drawn + 16;
    // The date range sits inside a long bar and after a short one.
    const inside = after + size * 6 < cardX + pad + w;
    text(
      range,
      inside ? after : cardX + pad + w + 14,
      y + rowH / 2,
      size * 0.8,
      inside ? section.inverse : textColor,
      inside
        ? cardX + pad + w - after - 12
        : cardX + cardW - pad - (cardX + pad + w + 14),
      "left",
      600,
      font,
      0.85,
    );
  });
}
