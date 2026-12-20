// A log session or a week as a themed share poster.
import { drawPoster } from "@/components/share-poster";

export function drawSessionImage(
  canvas,
  { date, week, lifts, featured, square, weights, illustrate },
) {
  const ordered = [featured, ...lifts.filter((lift) => lift !== featured)];
  const limit = square ? 4 : 5;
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
  const total = (key) => lifts.reduce((sum, lift) => sum + lift[key], 0);
  const stats = week
    ? [
        [week.sessions, "SESSION"],
        [week.sets, "SET"],
        ...(week.prs > 0 ? [[week.prs, "PR"]] : []),
        // A streak label never takes a plural: "12 WEEK STREAK".
        ...(week.streak
          ? [
              [
                week.streak.weeks,
                week.streak.rank === 1 ? "WEEKS · BEST EVER" : "WEEK STREAK",
                true,
              ],
            ]
          : []),
      ]
    : [
        [lifts.length, "LIFT"],
        [total("sets"), "SET"],
        [total("reps"), "REP"],
      ];
  const extra = lifts.length - limit;
  return drawPoster(canvas, {
    square,
    illustrate,
    kicker: (week?.range ?? stamp).toUpperCase(),
    headline: week ? "Week in Iron" : weekday,
    stats,
    // Weekly volume, with the average comparison only when the week beats it.
    ribbon: week?.tonnage && {
      value: `${week.tonnage} tonnage`,
      note: week.aboveAverage
        ? `▲ ${week.aboveAverage}% above my weekly average`
        : null,
    },
    cards: ordered.slice(0, limit).map((lift) => ({
      name: lift.name,
      art: lift.name,
      badges: lift.badges,
      result: weights
        ? lift.highlight
        : `${lift.sets} ${lift.sets === 1 ? "set" : "sets"} · ${lift.reps} ${lift.reps === 1 ? "rep" : "reps"}`,
    })),
    more:
      extra > 0 ? `+ ${extra} more ${extra === 1 ? "lift" : "lifts"}` : null,
  });
}
