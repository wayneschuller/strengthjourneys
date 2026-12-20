/**
 * Sticky date navigation header for the log page.
 * Keeps calendar-picker rendering separate from session orchestration.
 */

import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

import { getReadableDateString, getRelativeDayLabel } from "@/lib/date-utils";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarWidget } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SyncIndicator } from "@/components/log/session-summary";

// The span is the trigger because a disabled Button drops pointer events,
// and a greyed-out chevron should still say why.
function NavChevron({ disabled, icon: Icon, label, onClick, tooltip }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex shrink-0">
          <Button
            variant="ghost"
            className="border-border/60 bg-card/70 rounded-full border disabled:border-transparent disabled:bg-transparent"
            size="icon"
            disabled={disabled}
            onClick={onClick}
            aria-label={label}
          >
            <Icon className="h-4 w-4" />
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

export function LogDateNav({
  children,
  datePickerOpen,
  firstSessionDate,
  isToday,
  nextSessionDate,
  onDatePickerOpenChange,
  onDatePickerSelect,
  onNavigateToDate,
  previewMode,
  prevSessionDate,
  selectedDateObj,
  sessionDate,
  sessionDateObjects,
  syncState,
  todayIso,
}) {
  const atFirst = !firstSessionDate || sessionDate <= firstSessionDate;
  const atToday = sessionDate >= todayIso;
  const describe = (date) =>
    date === todayIso ? "Today" : getReadableDateString(date, true);

  return (
    <TooltipProvider delayDuration={300}>
      <div
        data-log-date-header
        className="border-border/70 bg-background/95 sticky top-0 z-[5] -mx-2 grid grid-cols-[2.5rem_2.5rem_minmax(0,1fr)_2.5rem_2.5rem] items-center gap-1 border-b px-2 py-1.5 shadow-[0_4px_12px_-10px_var(--foreground)] backdrop-blur-sm sm:mx-0 sm:gap-2 sm:px-0 sm:py-3"
      >
        <NavChevron
          icon={ChevronsLeft}
          label="First session"
          disabled={atFirst}
          onClick={() => onNavigateToDate(firstSessionDate)}
          tooltip={
            firstSessionDate
              ? `First session: ${describe(firstSessionDate)}`
              : "First session"
          }
        />

        <NavChevron
          icon={ChevronLeft}
          label="Previous session"
          disabled={!prevSessionDate}
          onClick={() => onNavigateToDate(prevSessionDate)}
          tooltip={
            prevSessionDate
              ? `Previous session: ${describe(prevSessionDate)}`
              : "You're at the start"
          }
        />

        <div className="flex min-w-0 justify-center">
          <Popover open={datePickerOpen} onOpenChange={onDatePickerOpenChange}>
            <PopoverTrigger asChild>
              <button
                className={`group hover:bg-muted focus-visible:ring-ring flex max-w-full flex-col items-center rounded-xl px-1.5 py-1 transition-colors focus-visible:ring-2 sm:px-3 ${isToday ? "bg-primary/5 text-primary" : "bg-muted/50"}`}
                aria-label="Pick a date"
              >
                <span className="inline-flex items-center gap-1.5 text-lg leading-tight font-semibold">
                  <span className="flex size-6 shrink-0 items-center justify-center">
                    {!previewMode && syncState !== "idle" ? (
                      <SyncIndicator state={syncState} />
                    ) : (
                      <Calendar className="text-muted-foreground group-hover:text-foreground h-4 w-4 transition-colors" />
                    )}
                  </span>
                  <span className="tracking-tight">
                    {isToday
                      ? "Today"
                      : getReadableDateString(sessionDate, true)}
                  </span>
                </span>
                {/* Every date gets a second line, so the header keeps one
                    height from today back through history. */}
                <span className="text-muted-foreground text-xs">
                  {isToday
                    ? getReadableDateString(sessionDate, true)
                    : (getRelativeDayLabel(sessionDate, todayIso) ?? "\u00a0")}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="center">
              <CalendarWidget
                mode="single"
                selected={selectedDateObj}
                onSelect={onDatePickerSelect}
                disabled={{ after: new Date() }}
                modifiers={{ hasSession: sessionDateObjects }}
                modifiersClassNames={{
                  hasSession: "bg-primary/15 font-semibold text-primary",
                }}
                defaultMonth={selectedDateObj}
              />
              {!isToday && (
                <div className="border-border border-t px-3 py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      onNavigateToDate(todayIso);
                      onDatePickerOpenChange(false);
                    }}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    Back to today
                  </Button>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>

        <NavChevron
          icon={ChevronRight}
          label="Next session"
          disabled={!nextSessionDate}
          onClick={() => onNavigateToDate(nextSessionDate)}
          tooltip={
            nextSessionDate === todayIso
              ? "Today"
              : nextSessionDate
                ? `Next session: ${describe(nextSessionDate)}`
                : "You're on today"
          }
        />

        <NavChevron
          icon={ChevronsRight}
          label="Today"
          disabled={atToday}
          onClick={() => onNavigateToDate(todayIso)}
          tooltip={atToday ? "You're on today" : "Jump to today"}
        />
        {children}
      </div>
    </TooltipProvider>
  );
}
