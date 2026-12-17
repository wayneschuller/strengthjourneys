/**
 * A pull quote from Arnold Schwarzenegger's "Be Useful" (2023, p. 80), shown
 * just above the lifter testimonials on the landing page. It makes the
 * case for logging in a lifter's own hero's words: the work is reps, and the
 * reps are worth tracking. The closing words are bolded because they are the
 * whole pitch of the app.
 *
 * Beside it, a small hand-drawn training notebook. Its cover uses the lift
 * artwork's kit colour, so it follows the active theme like the lift drawings.
 */

export function ArnoldQuote({ className }) {
  return (
    <figure
      className={`mx-auto flex max-w-4xl flex-col items-center gap-6 md:flex-row md:gap-10 ${className ?? ""}`}
    >
      <TrainingNotebook className="h-auto w-28 shrink-0 md:w-36" />
      <div>
        <blockquote className="text-foreground text-center text-xl leading-relaxed text-balance md:text-left md:text-2xl">
          <span
            aria-hidden="true"
            className="mr-1 align-middle font-serif text-4xl leading-none text-amber-600 dark:text-amber-400"
          >
            &ldquo;
          </span>
          From my earliest bodybuilding days, putting in the work has always
          meant repetitions. Not just doing reps,{" "}
          <strong className="font-bold">but tracking them.</strong>
          <span
            aria-hidden="true"
            className="ml-1 align-middle font-serif text-4xl leading-none text-amber-600 dark:text-amber-400"
          >
            &rdquo;
          </span>
        </blockquote>
        <figcaption className="text-muted-foreground mt-4 text-center text-sm md:text-left">
          Arnold Schwarzenegger, <cite>Be Useful</cite>
        </figcaption>
      </div>
    </figure>
  );
}

// Rows of a logged session: a lift name, then its sets. Widths only, no text.
const LOG_ROWS = [
  { y: 52, name: 34, sets: [16, 16, 16] },
  { y: 70, name: 0, sets: [18, 18] },
  { y: 92, name: 28, sets: [16, 16, 16] },
  { y: 110, name: 0, sets: [18, 18, 18] },
  { y: 132, name: 38, sets: [16, 16] },
  { y: 150, name: 0, sets: [18] },
];

/**
 * A spiral-bound training log, slightly tilted, with a pencil resting on it.
 * Flat fills in the house style. Decorative, so hidden from screen readers.
 */
function TrainingNotebook({ className }) {
  return (
    <svg viewBox="0 0 200 220" aria-hidden="true" className={className}>
      <g transform="rotate(-6 100 110)">
        {/* Cover, peeking out behind the page as a spine and edge */}
        <rect
          x="34"
          y="22"
          width="136"
          height="176"
          rx="8"
          fill="var(--lift-kit-shade, #2d609f)"
        />
        <rect
          x="28"
          y="16"
          width="136"
          height="176"
          rx="8"
          fill="var(--lift-kit, #3970c0)"
        />
        {/* Page */}
        <rect x="40" y="24" width="116" height="160" rx="4" fill="#f4f3f3" />
        <rect x="40" y="170" width="116" height="14" rx="4" fill="#e4e3e1" />
        {/* Logged sets: a short lift label, then one bar per set */}
        {LOG_ROWS.map(({ y, name, sets }) => {
          let x = name ? 52 : 60;
          return (
            <g key={y}>
              {name > 0 && (
                <rect
                  x={x}
                  y={y - 12}
                  width={name}
                  height="5"
                  rx="2.5"
                  fill="#656769"
                />
              )}
              {sets.map((width, i) => {
                const bar = (
                  <rect
                    key={i}
                    x={x + i * (width + 6)}
                    y={y}
                    width={width}
                    height="4"
                    rx="2"
                    fill="#b0b0ae"
                  />
                );
                return bar;
              })}
            </g>
          );
        })}
        {/* A tick beside the last set, the one just written */}
        <path
          d="M92 150l4 4 8-9"
          fill="none"
          stroke="var(--lift-kit, #3970c0)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Spiral rings along the top */}
        {[52, 70, 88, 106, 124, 142].map((x) => (
          <g key={x}>
            <rect x={x - 3} y="8" width="6" height="22" rx="3" fill="#8e8e8e" />
            <rect
              x={x - 1}
              y="10"
              width="2"
              height="18"
              rx="1"
              fill="#b0b0ae"
            />
          </g>
        ))}
      </g>
      {/* Pencil across the lower corner */}
      <g transform="rotate(-38 150 168)">
        <rect x="96" y="162" width="92" height="12" fill="#eec78f" />
        <rect x="96" y="168" width="92" height="6" fill="#dab17b" />
        <rect x="186" y="162" width="12" height="12" rx="2" fill="#de966d" />
        <rect x="182" y="162" width="5" height="12" fill="#8e8e8e" />
        <path d="M96 162L80 168L96 174Z" fill="#eec78f" />
        <path d="M86 165.8L80 168L86 170.2Z" fill="#372a23" />
      </g>
    </svg>
  );
}
