/**
 * A pull quote from Arnold Schwarzenegger's "Be Useful" (2023, p. 80), shown
 * just above the lifter testimonials on the landing page. It makes the
 * case for logging in a lifter's own hero's words: the work is reps, and the
 * reps are worth tracking. The closing words are bolded because they are the
 * whole pitch of the app.
 *
 * Beside it, an original drawing of a lifter writing in a notebook between
 * sets, in the house lift-artwork style. It is a <use> of a themed SVG, so the
 * kit and plate colours follow the active theme like the lift artwork does.
 */

const ILLUSTRATION_SRC = "/illustrations/lifter-notebook.svg";

export function ArnoldQuote({ className }) {
  return (
    <figure
      className={`mx-auto flex max-w-4xl flex-col items-center gap-6 md:flex-row md:gap-10 ${className ?? ""}`}
    >
      <svg
        viewBox="0 0 1024 1024"
        aria-hidden="true"
        className="h-auto w-40 shrink-0 md:w-56"
      >
        <use href={`${ILLUSTRATION_SRC}#art`} width={1024} height={1024} />
      </svg>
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
