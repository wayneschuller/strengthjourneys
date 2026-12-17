/**
 * Quiet placeholders for the home cards. The dashboard supplies the same
 * grid and jump links before and after the sheet arrives.
 */
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function DashboardCardSkeletons() {
  return (
    <>
      <CardShell title="The Week in Iron">
        <Line className="w-5/6" />
        <div className="space-y-3 rounded-xl border p-4">
          <Line className="w-1/3" />
          <Line className="w-3/4" />
        </div>
        <div className="border-t pt-5">
          <Line className="w-4/5" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-xl border p-3"
            >
              <Line className="size-9 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Line className="w-3/4" />
                <Line className="w-full" />
              </div>
            </div>
          ))}
        </div>
        <Line className="h-10 rounded-full" />
        <Line className="h-14 rounded-lg" />
      </CardShell>
      <CardShell title="The Month in Iron">
        <Line className="ml-auto w-2/3" />
        <Line className="h-16 rounded-xl" />
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex items-center gap-4 rounded-xl border p-3"
          >
            <Line className="h-8 flex-1" />
            <Line className="size-16 rounded-full xl:size-20" />
            <Line className="h-8 flex-1" />
          </div>
        ))}
        <Line className="mx-auto w-2/3" />
        <Line className="h-20 rounded-xl" />
        <FeedbackSkeleton />
      </CardShell>
      <TrainingHistorySkeleton />
    </>
  );
}

// Keep the same rings and bars while the card restores its saved view.
export function TrainingHistorySkeleton() {
  return (
    <CardShell>
      {[5, 4].map((count) => (
        <div key={count} className="flex justify-center gap-3 sm:gap-5">
          {Array.from({ length: count }, (_, i) => (
            <div
              key={i}
              className="border-muted aspect-square w-1/6 max-w-16 rounded-full border-[5px]"
            />
          ))}
        </div>
      ))}
      <Line className="mx-auto w-2/3" />
      <div className="border-t pt-4">
        <Line className="ml-auto h-6 w-1/2" />
      </div>
      <Line className="w-3/4" />
      {["w-full", "w-11/12", "w-10/12", "w-3/4", "w-2/3", "w-3/5", "w-1/2"].map(
        (width, index) => (
          <div
            key={width}
            className={`items-center gap-3 ${index === 6 ? "hidden xl:flex" : "flex"}`}
          >
            <Line className="w-1/5" />
            <div className="flex-1">
              <Line className={`h-7 ${width}`} />
            </div>
          </div>
        ),
      )}
      <FeedbackSkeleton />
    </CardShell>
  );
}

function FeedbackSkeleton() {
  return (
    <div className="mt-auto hidden items-center gap-2 pt-5 xl:flex">
      <Line className="w-14" />
      <Line className="size-9" />
      <Line className="size-9" />
    </div>
  );
}

function CardShell({ title, children }) {
  return (
    <Card
      aria-hidden="true"
      className="flex h-full flex-col rounded-2xl xl:min-h-[47rem]"
    >
      <CardHeader className="from-primary/5 rounded-t-[inherit] bg-linear-to-b to-transparent px-4 py-5 2xl:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            {title ? (
              <CardTitle className="text-xl leading-tight min-[1650px]:text-2xl">
                {title}
              </CardTitle>
            ) : (
              <Line className="h-6 w-3/5" />
            )}
            <Line className="my-1 h-3 w-2/5" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Line className="size-8" />
            {title && <Line className="h-11 w-22 rounded-full" />}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {children}
      </CardContent>
    </Card>
  );
}

function Line({ className }) {
  return <Skeleton className={`h-3 animate-none ${className}`} />;
}
