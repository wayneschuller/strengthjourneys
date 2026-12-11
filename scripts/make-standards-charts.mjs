// Draws the static "<Lift> standards chart" images for /strength-levels/<slug>
// from Lon Kilgore's standards in src/lib/lifting-standards-kg.js: men and
// women side by side, ages 20-29, bodyweight across, one line per level, in lb.
// Static files so Google Images can index them and they cost no server time.
// Rerun after changing the standards data:
//   node scripts/make-standards-charts.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "public/strength-standards");
const LB = 2.20462;
const AGE = 25; // Kilgore's 20-29 band
const LEVELS = [
  ["elite", "Elite", "#7c3aed"],
  ["advanced", "Advanced", "#dc2626"],
  ["intermediate", "Intermediate", "#ea580c"],
  ["beginner", "Beginner", "#2563eb"],
  ["physicallyActive", "Physically Active", "#64748b"],
];

const source = fs.readFileSync(
  path.join(ROOT, "src/lib/lifting-standards-kg.js"),
  "utf8",
);
const rows = [...source.matchAll(/\{ age:[^}]*\}/g)].map((m) =>
  Object.fromEntries(
    [...m[0].matchAll(/(\w+): (?:"([^"]+)"|([\d.]+))/g)].map(([, k, s, n]) => [
      k,
      s ?? Number(n),
    ]),
  ),
);

const lifts = fs
  .readdirSync(path.join(ROOT, "src/lib/lifts"))
  .filter((f) => f.endsWith(".json"))
  .map((f) =>
    JSON.parse(fs.readFileSync(path.join(ROOT, "src/lib/lifts", f), "utf8")),
  )
  .filter((lift) => lift.strengthLevels);

const W = 1200;
const H = 760;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function panel(liftType, gender, x0, width) {
  const data = rows
    .filter(
      (r) => r.liftType === liftType && r.gender === gender && r.age === AGE,
    )
    .sort((a, b) => a.bodyWeight - b.bodyWeight);
  const top = 170;
  const bottom = H - 130;
  const left = x0 + 60;
  const right = x0 + width - 110;
  const bwMin = data[0].bodyWeight * LB;
  const bwMax = data.at(-1).bodyWeight * LB;
  const sx = (bw) => left + ((bw - bwMin) / (bwMax - bwMin)) * (right - left);
  // Each panel gets its own scale so the women's lines are not squashed.
  const peak = Math.max(...data.map((r) => r.elite * LB));
  const step = peak > 500 ? 100 : 50;
  const yMax = Math.ceil(peak / step) * step;
  const sy = (v) => bottom - (v / yMax) * (bottom - top);
  let svg = `<text x="${left}" y="${top - 22}" font-size="26" font-weight="700" fill="#0f172a">${gender === "male" ? "Men" : "Women"}</text>`;
  for (let v = 0; v <= yMax; v += yMax > 500 ? 100 : 50) {
    svg += `<line x1="${left}" x2="${right}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e2e8f0"/><text x="${left - 10}" y="${sy(v) + 6}" font-size="17" fill="#64748b" text-anchor="end">${v}</text>`;
  }
  for (const r of data) {
    const bw = Math.round(r.bodyWeight * LB);
    svg += `<text x="${sx(r.bodyWeight * LB)}" y="${bottom + 28}" font-size="17" fill="#64748b" text-anchor="middle">${bw}</text>`;
  }
  svg += `<text x="${(left + right) / 2}" y="${bottom + 58}" font-size="18" fill="#475569" text-anchor="middle">Bodyweight (lb)</text>`;
  for (const [key, label, color] of LEVELS) {
    const pts = data.map((r) => `${sx(r.bodyWeight * LB)},${sy(r[key] * LB)}`);
    svg += `<polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="4" stroke-linejoin="round"/>`;
    const last = data.at(-1);
    svg += `<text x="${right + 10}" y="${sy(last[key] * LB) + 6}" font-size="17" font-weight="600" fill="${color}">${Math.round(last[key] * LB)}</text>`;
  }
  return svg;
}

for (const lift of lifts) {
  const { liftType, slug } = lift;
  const commonName = lift.commonName ?? liftType;
  const legend = LEVELS.slice()
    .reverse()
    .map(
      ([, label, color], i) =>
        `<rect x="${60 + i * 220}" y="${H - 40}" width="18" height="18" rx="3" fill="${color}"/><text x="${86 + i * 220}" y="${H - 25}" font-size="18" fill="#334155">${label}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="DejaVu Sans, Arial, sans-serif">
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="60" y="56" font-size="34" font-weight="700" fill="#0f172a">${esc(commonName)} Standards Chart by Bodyweight</text>
<text x="60" y="92" font-size="20" fill="#475569">One-rep max in lb, ages 20-29. Source: Lon Kilgore's strength standards.</text>
<text x="${W - 60}" y="92" font-size="20" fill="#475569" text-anchor="end">strengthjourneys.xyz</text>
${panel(liftType, "male", 0, W / 2)}
${panel(liftType, "female", W / 2, W / 2)}
${legend}
</svg>`;
  const file = path.join(OUT_DIR, `${slug}-standards-chart.png`);
  await sharp(Buffer.from(svg))
    .png({ compressionLevel: 9, palette: true })
    .toFile(file);
  console.log(path.relative(ROOT, file), fs.statSync(file).size);
}
