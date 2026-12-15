/**
 * A pull quote from Arnold Schwarzenegger's "Be Useful" (2023, p. 80), shown
 * between the Big Four and the free tools on the landing page. It makes the
 * case for logging in a lifter's own hero's words: the work is reps, and the
 * reps are worth tracking. The closing words are bolded because they are the
 * whole pitch of the app.
 */

export function ArnoldQuote({ className }) {
  return (
    <figure className={className}>
      <blockquote className="text-foreground mx-auto max-w-3xl text-center text-xl leading-relaxed text-balance md:text-2xl">
        <span
          aria-hidden="true"
          className="mr-1 align-middle font-serif text-4xl leading-none text-amber-600 dark:text-amber-400"
        >
          &ldquo;
        </span>
        From my earliest bodybuilding days, putting in the work has always meant
        repetitions. Not just doing reps,{" "}
        <strong className="font-bold">but tracking them.</strong>
        <span
          aria-hidden="true"
          className="ml-1 align-middle font-serif text-4xl leading-none text-amber-600 dark:text-amber-400"
        >
          &rdquo;
        </span>
      </blockquote>
      <figcaption className="text-muted-foreground mt-4 text-center text-sm">
        Arnold Schwarzenegger, <cite>Be Useful</cite>
      </figcaption>
    </figure>
  );
}
