/**
 * Long Game share helpers render heatmap views as PNGs.
 * They stay as plain async helpers so the card component continues to own UI state.
 */

import { devLog } from "@/lib/processing-utils";

import { getYearFromYmd } from "@/lib/date-utils";

async function writePngToClipboard(blobPromise) {
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": blobPromise }),
  ]);
}

export async function copyElementImageToClipboard(...args) {
  await writePngToClipboard(captureElementPng(...args));
}

export async function captureElementPng(
  node,
  ignoreElements,
  captureOptions = {},
) {
  if (!node) return;
  const html2canvas = (await import("html2canvas-pro")).default;
  return html2canvas(node, {
    ignoreElements,
    backgroundColor: "#ffffff",
    scale: 1,
    ...captureOptions,
  }).then(
    (canvas) => new Promise((resolve) => canvas.toBlob(resolve, "image/png")),
  );
}

async function renderStyledSvgToImage(svgElement) {
  const svgRect = svgElement.getBoundingClientRect();
  const cloneWithInlineSvgStyles = (sourceNode, targetNode) => {
    if (!(sourceNode instanceof Element) || !(targetNode instanceof Element))
      return;
    const sourceTag = sourceNode.tagName.toLowerCase();
    const computedStyle = window.getComputedStyle(sourceNode);

    if (sourceTag === "svg") {
      targetNode.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      if (!targetNode.getAttribute("width")) {
        targetNode.setAttribute("width", `${Math.ceil(svgRect.width)}`);
      }
      if (!targetNode.getAttribute("height")) {
        targetNode.setAttribute("height", `${Math.ceil(svgRect.height)}`);
      }
    }

    if (
      sourceTag === "rect" ||
      sourceTag === "path" ||
      sourceTag === "polygon" ||
      sourceTag === "circle" ||
      sourceTag === "ellipse" ||
      sourceTag === "line"
    ) {
      const fill = computedStyle.fill;
      if (fill && fill !== "none") targetNode.setAttribute("fill", fill);
      const stroke = computedStyle.stroke;
      if (stroke && stroke !== "none") {
        targetNode.setAttribute("stroke", stroke);
        targetNode.setAttribute("stroke-width", computedStyle.strokeWidth);
      }
      if (computedStyle.opacity && computedStyle.opacity !== "1") {
        targetNode.setAttribute("opacity", computedStyle.opacity);
      }
    }

    if (sourceTag === "text") {
      targetNode.setAttribute("fill", computedStyle.fill);
      targetNode.setAttribute("font-size", computedStyle.fontSize);
      targetNode.setAttribute("font-family", computedStyle.fontFamily);
      targetNode.setAttribute("letter-spacing", computedStyle.letterSpacing);
    }

    for (let i = 0; i < sourceNode.children.length; i += 1) {
      cloneWithInlineSvgStyles(sourceNode.children[i], targetNode.children[i]);
    }
  };

  const clonedSvg = svgElement.cloneNode(true);
  cloneWithInlineSvgStyles(svgElement, clonedSvg);

  const svgBlob = new Blob([new XMLSerializer().serializeToString(clonedSvg)], {
    type: "image/svg+xml;charset=utf-8",
  });
  const svgUrl = URL.createObjectURL(svgBlob);
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = svgUrl;
  }).finally(() => {
    URL.revokeObjectURL(svgUrl);
  });

  return { image, rect: svgRect };
}

export async function copyYearHeatmapImageFast(yearNode, year) {
  const fastPathStart = performance.now();
  const heatmapRoot = yearNode.querySelector(".react-calendar-heatmap");
  const heatmapSvg =
    heatmapRoot?.tagName?.toLowerCase() === "svg"
      ? heatmapRoot
      : heatmapRoot?.querySelector("svg");
  if (!heatmapSvg) {
    devLog(
      `[heatmap-copy][${year}] fast-path skipped: svg not found (root=${Boolean(heatmapRoot)})`,
    );
    return false;
  }

  const rowRect = yearNode.getBoundingClientRect();
  const svgRect = heatmapSvg.getBoundingClientRect();
  if (svgRect.width <= 0 || svgRect.height <= 0) {
    devLog(`[heatmap-copy][${year}] fast-path skipped: invalid svg bounds`);
    return false;
  }

  const { image: svgImage } = await renderStyledSvgToImage(heatmapSvg);
  devLog(
    `[heatmap-copy][${year}] fast-path inline styles: ${Math.round(performance.now() - fastPathStart)}ms`,
  );
  devLog(
    `[heatmap-copy][${year}] fast-path svg decode: ${Math.round(performance.now() - fastPathStart)}ms`,
  );

  const canvasWidth = Math.max(1, Math.ceil(rowRect.width));
  const canvasHeight = Math.max(1, Math.ceil(rowRect.height));
  const exportScale = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(canvasWidth * exportScale);
  canvas.height = Math.round(canvasHeight * exportScale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.scale(exportScale, exportScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const labelNode = yearNode.querySelector('[data-year-label="true"]');
  if (labelNode) {
    const labelRect = labelNode.getBoundingClientRect();
    const labelStyle = window.getComputedStyle(labelNode);
    ctx.fillStyle = labelStyle.color;
    ctx.font = `${labelStyle.fontWeight} ${labelStyle.fontSize} ${labelStyle.fontFamily}`;
    ctx.textBaseline = "top";
    ctx.fillText(
      String(year),
      Math.max(0, Math.round(labelRect.left - rowRect.left)),
      Math.max(0, Math.round(labelRect.top - rowRect.top)),
    );
  }

  const svgX = Math.max(0, svgRect.left - rowRect.left);
  const svgY = Math.max(0, svgRect.top - rowRect.top);
  ctx.drawImage(svgImage, svgX, svgY, svgRect.width, svgRect.height);

  const blobPromise = new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  await writePngToClipboard(blobPromise);
  devLog(
    `[heatmap-copy][${year}] fast-path total: ${Math.round(performance.now() - fastPathStart)}ms`,
  );
  return true;
}
