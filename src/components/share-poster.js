/**
 * The themed share poster: one frame for every share image (a log session,
 * a week, a month, the long game), drawn on canvas from the running theme's
 * CSS tokens so each athlete's theme gives their image its personality.
 *
 * A surface describes its poster and drawPoster lays it out:
 *   kicker, headline   the small tracked line and the big display title
 *   stats              [[count, label, fixedLabel?], ...] under the headline
 *   ribbon             { value, note } band under the stats, optional
 *   cards              [{ name, result, badges, art }] with art a lift name
 *   body(poster, area) draws its own content instead of cards
 *   more               small footer note on the right, optional
 * The first card is the featured one and gets a larger share of the height.
 */
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import {
  inlineExternalSvgs,
  RECAP_EXPORT_WIDTH,
} from "@/lib/recap-share-image";

export async function drawPoster(
  canvas,
  {
    square,
    kicker,
    headline,
    stats = [],
    ribbon: ribbonSpec = null,
    cards = [],
    body = null,
    more = null,
    illustrate = true,
  },
) {
  const style = getComputedStyle(canvas);
  const token = (name) => style.getPropertyValue("--" + name).trim();
  const pictures = await Promise.all(
    cards.map((card) =>
      illustrate && card.art ? loadArt(card.art, style) : null,
    ),
  );
  const font = token("font-sans") || style.fontFamily;
  // Themes with a real display serif get it for the headline; the rest keep
  // their own sans so the poster always matches the app.
  const serif = token("font-serif");
  const display = serif && !serif.startsWith("ui-serif") ? serif : font;
  await Promise.all(
    [`700 100px ${display}`, `800 100px ${font}`, `600 100px ${font}`].map(
      (spec) => document.fonts.load(spec).catch(() => null),
    ),
  );
  await document.fonts.ready;
  canvas.width = RECAP_EXPORT_WIDTH;
  canvas.height = square ? 1080 : 1920;
  const W = canvas.width,
    H = canvas.height;
  const ctx = canvas.getContext("2d");
  const primary = token("primary"),
    inverse = token("primary-foreground"),
    paper = token("background"),
    ink = token("foreground"),
    card = token("card"),
    textColor = token("card-foreground");
  const radius = parseFloat(token("radius")) === 0 ? 0 : square ? 30 : 40;

  function box(x, y, w, h, r, color, opacity = 1) {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // A hairline keeps cards apart from the page where a theme's card and
  // background colours are close, as in most dark themes.
  function outline(x, y, w, h, r) {
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r);
    ctx.stroke();
    ctx.restore();
  }
  function text(
    value,
    x,
    y,
    size,
    color,
    width,
    align = "left",
    weight = 800,
    family = font,
    opacity = 1,
    tracking = 0,
  ) {
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.letterSpacing = `${tracking}px`;
    ctx.font = `${weight} ${size}px ${family}`;
    let label = String(value);
    // Fit long results before abbreviating unusually long custom lift names.
    const length = ctx.measureText(label).width;
    if (length > width)
      ctx.font = `${weight} ${Math.max(Math.min(28, size), (size * width) / length)}px ${family}`;
    if (ctx.measureText(label).width > width * 1.45) {
      while (label.length && ctx.measureText(label + "…").width > width * 1.45)
        label = label.slice(0, -1);
      label += "…";
    }
    ctx.fillText(label, x, y, width);
    const drawn = Math.min(width, ctx.measureText(label).width);
    ctx.restore();
    return drawn;
  }

  // Background: the theme's own page colour, so a dark theme makes a dark
  // poster and a light theme a light one, washed with its primary colour
  // from the top corner and along the bottom, with faint weight-plate rings.
  box(0, 0, W, H, 0, paper);
  const glow = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, H * 0.9);
  glow.addColorStop(0, primary);
  glow.addColorStop(1, "transparent");
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const wash = ctx.createLinearGradient(0, H * 0.5, 0, H);
  wash.addColorStop(0, "transparent");
  wash.addColorStop(1, primary);
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = primary;
  const ringX = W - 40,
    ringY = square ? 60 : 150;
  [
    [square ? 300 : 420, 0.07, square ? 44 : 60],
    [square ? 190 : 270, 0.06, square ? 18 : 24],
    [square ? 70 : 96, 0.08, square ? 22 : 30],
  ].forEach(([r, alpha, lineWidth]) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(ringX, ringY, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Story margins leave room for Instagram's own controls.
  const top = square ? 52 : 236;
  const bottom = H - (square ? 40 : 200);
  const left = 72,
    inner = W - left * 2;

  let y = top;
  if (square) {
    text(kicker, left, y + 14, 26, primary, 600, "left", 600, font, 0.75, 4);
    text(headline, left, y + 82, 92, ink, inner, "left", 700, display);
    y += 158;
  } else {
    text(kicker, left, y + 18, 32, primary, 800, "left", 600, font, 0.75, 5);
    text(headline, left, y + 120, 150, ink, inner, "left", 700, display);
    y += 230;
  }

  if (stats.length) {
    const column = inner / stats.length;
    const numberSize = square ? 64 : 92;
    stats.forEach(([count, label, fixed], i) => {
      const x = left + i * column;
      if (i > 0) box(x - 28, y + 8, 3, numberSize * 1.35, 2, ink, 0.2);
      const figure = typeof count === "number" ? count.toLocaleString() : count;
      text(figure, x, y + numberSize * 0.5, numberSize, ink, column - 60);
      text(
        fixed || count === 1 ? label : label + "S",
        x + 2,
        y + numberSize * 1.18,
        square ? 22 : 28,
        ink,
        column - 60,
        "left",
        600,
        font,
        0.7,
        4,
      );
    });
    y += numberSize * 1.55 + (square ? 18 : 44);
  }

  const footer = square ? 58 : 84;
  // The ribbon (a total, like the period's tonnage) sits under the content,
  // just above the footer.
  const ribbonH = ribbonSpec?.value ? (square ? 66 : 104) : 0;
  const ribbonGap = square ? 18 : 28;
  const contentBottom = bottom - footer - (ribbonH ? ribbonH + ribbonGap : 0);
  const poster = {
    ctx,
    square,
    W,
    H,
    token,
    font,
    display,
    radius,
    box,
    outline,
    text,
    primary,
    inverse,
    card,
    textColor,
    left,
    inner,
  };
  if (body) {
    await body(poster, { top: y, bottom: contentBottom });
  } else {
    // The featured card gets a larger share so the story has a clear hero.
    const gap = square ? 18 : 28;
    const shares = cards.map((_, i) => (i === 0 && cards.length > 1 ? 1.4 : 1));
    const free = contentBottom - y - gap * (cards.length - 1);
    const unit = free / shares.reduce((a, b) => a + b, 0);
    // Artwork is a full-height panel built into each card's right side, one
    // width for every row: as wide as the art drawn at the shortest card's
    // height, so the featured card's extra height goes to its text.
    const shortest = Math.min(...shares.map((share) => unit * share));
    const artPanelW = Math.min(shortest / 0.6, (W - 96) * 0.42);
    cards.forEach((lift, i) => {
      const height = unit * shares[i];
      const cardX = 48,
        cardW = W - 96;
      const accent = token("chart-" + (i + 1));
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
      ctx.shadowBlur = square ? 30 : 48;
      ctx.shadowOffsetY = square ? 10 : 16;
      box(cardX, y, cardW, height, radius, card);
      outline(cardX, y, cardW, height, radius);
      ctx.restore();

      const art = pictures[i];
      const tall = height > 560;
      const pad = square ? 26 : 34;
      let textX, textW, align, areaTop, areaHeight;
      if (art && tall) {
        // One lift on a story: artwork above, result centred beneath it.
        const panelW = cardW - pad * 2,
          panelH = height * 0.52;
        box(
          cardX + pad,
          y + pad,
          panelW,
          panelH,
          Math.max(0, radius - 12),
          accent,
          0.14,
        );
        const artW = Math.min(panelW * 0.9, panelH * 1.6);
        ctx.drawImage(
          art,
          W / 2 - artW / 2,
          y + pad + panelH / 2 - artW * 0.3,
          artW,
          artW * 0.6,
        );
        textX = W / 2;
        textW = cardW - pad * 4;
        align = "center";
        areaTop = y + pad + panelH;
        areaHeight = height - panelH - pad * 2;
      } else if (art) {
        const panelW = artPanelW;
        const panelX = cardX + cardW - panelW;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cardX, y, cardW, height, radius);
        ctx.clip();
        box(panelX, y, panelW, height, 0, accent, 0.16);
        const artW = Math.min(panelW, shortest / 0.6);
        ctx.drawImage(
          art,
          panelX + (panelW - artW) / 2,
          y + height / 2 - artW * 0.3,
          artW,
          artW * 0.6,
        );
        ctx.restore();
        textX = cardX + pad + 22;
        textW = panelX - textX - 28;
        align = "left";
        areaTop = y;
        areaHeight = height;
      } else {
        textX = cardX + pad + 22;
        textW = cardW - pad * 2 - 44;
        align = "left";
        areaTop = y;
        areaHeight = height;
      }
      // Accent tick ties each card to its chart colour.
      if (align === "left")
        box(cardX + pad - 4, y + height * 0.24, 8, height * 0.52, 4, accent);

      const result = lift.result;
      const hasBadges = (lift.badges ?? []).length > 0;
      const scale = tall ? areaHeight : height;
      const resultSize = Math.min(
        tall ? 120 : square ? (art ? 64 : 84) : art ? 84 : 112,
        scale * (hasBadges ? 0.25 : 0.3),
      );
      const badgeHeight = hasBadges
        ? Math.min(
            tall ? 72 : square ? (art ? 46 : 54) : art ? 58 : 68,
            scale * 0.2,
          )
        : 0;
      const nameLine = Math.max(
        30,
        Math.min(
          tall ? 64 : square ? (art ? 40 : 48) : art ? 50 : 60,
          scale * 0.16,
        ),
      );
      const blocks = [
        nameLine * 1.3,
        resultSize * 1.2,
        badgeHeight ? badgeHeight + 10 : 0,
      ];
      let cursor =
        areaTop + (areaHeight - blocks.reduce((a, b) => a + b, 0)) / 2;
      text(
        lift.name,
        textX,
        cursor + blocks[0] / 2,
        nameLine,
        textColor,
        textW,
        align,
        600,
        font,
        0.72,
      );
      cursor += blocks[0];
      text(
        result,
        textX,
        cursor + blocks[1] / 2,
        resultSize,
        textColor,
        textW,
        align,
        800,
      );
      cursor += blocks[1];

      if (hasBadges) {
        // Reserve the gap and padding before fitting both labels at one size.
        // Otherwise a long record squeezes the text against the pill edges.
        const padding = Math.round(badgeHeight * 0.34);
        const badgeGap = Math.round(badgeHeight * 0.26);
        const badges = lift.badges.map(({ label, icon }) => `${icon} ${label}`);
        const space =
          badgeGap * (badges.length - 1) + 2 * padding * badges.length;
        const size = Math.max(22, badgeHeight * 0.46);
        ctx.font = `700 ${size}px ${font}`;
        const lengths = badges.map((label) => ctx.measureText(label).width);
        const sum = lengths.reduce((a, b) => a + b, 0);
        const fit = Math.min(1, (textW - space) / sum);
        let x = align === "center" ? textX - (sum * fit + space) / 2 : textX;
        const mid = cursor + 10 + badgeHeight / 2;
        badges.forEach((label, j) => {
          const labelWidth = lengths[j] * fit;
          const w = labelWidth + padding * 2;
          box(
            x,
            mid - badgeHeight / 2,
            w,
            badgeHeight,
            badgeHeight / 2,
            primary,
          );
          text(
            label,
            x + w / 2,
            mid,
            size * fit,
            inverse,
            labelWidth,
            "center",
            700,
          );
          x += w + badgeGap;
        });
      }
      y += height + gap;
    });
  }

  if (ribbonH) {
    const ribbonY = contentBottom + ribbonGap;
    box(left - 8, ribbonY, inner + 16, ribbonH, ribbonH / 2, primary, 0.14);
    const mid = ribbonY + ribbonH / 2;
    const pad = square ? 30 : 44;
    const drawn = text(
      ribbonSpec.value,
      left - 8 + pad,
      mid,
      square ? 34 : 50,
      ink,
      square ? 380 : 520,
    );
    const startX = left - 8 + pad + drawn + (square ? 16 : 22);
    if (ribbonSpec.note)
      text(
        ribbonSpec.note,
        startX,
        mid + 2,
        square ? 22 : 30,
        ink,
        left + inner + 8 - pad - startX,
        "left",
        600,
        font,
        0.85,
      );
  }

  const footerY = bottom - footer / 2 + (square ? 6 : 14);
  text(
    "strengthjourneys.xyz",
    left,
    footerY,
    square ? 28 : 34,
    ink,
    560,
    "left",
    700,
    font,
    0.9,
    1,
  );
  if (more)
    text(
      more,
      W - left,
      footerY,
      square ? 26 : 32,
      ink,
      400,
      "right",
      600,
      font,
      0.8,
    );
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
