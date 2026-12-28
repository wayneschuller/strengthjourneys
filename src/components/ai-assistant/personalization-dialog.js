// One saved decision for the assistant, dashboard and log. Previewing a draft
// must never start a live coach request.
import { useState } from "react";
import {
  ChevronDown,
  SlidersHorizontal,
  Dumbbell,
  Check,
  LockKeyhole,
} from "lucide-react";
import { useSession } from "next-auth/react";
import { useLocalStorage } from "usehooks-ts";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { BioDetailsCard } from "@/components/ai-assistant/bio-details-card";
import { LiftingDataCard } from "@/components/ai-assistant/lifting-data-card";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLogCoachAccessStatus } from "@/hooks/use-log-coach-access";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import {
  coachSharing,
  defaultCoachChoices,
  nextCoachSheet,
  trainingSelection,
} from "@/lib/ai/coach-sharing";
import { buildCoachLiftingSummary } from "@/lib/ai/coach-lifting-summary";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import {
  getLogCoachModelShortLabel,
  LOG_COACH_PRIMARY_MODEL_ID,
} from "@/lib/ai/log-coach-models";

/**
 * Brings its own button, unless `onOpenChange` is given: then the caller opens
 * it with `open`.
 */
export function PersonalizationDialog({
  inputs,
  surface = "chat",
  open,
  onOpenChange,
}) {
  const { dataSource } = useUserLiftingData();
  const access = useLogCoachAccessStatus();
  const { sharing, sheetId } = inputs;
  const enabled =
    surface === "coach"
      ? sharing.automatic
      : dataSource !== "demo" && (sharing.any || sharing.bio);
  const label = enabled
    ? "AI coaching"
    : surface === "coach"
      ? "Set up AI coaching"
      : "Personalize";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {!onOpenChange && (
        <DialogTrigger asChild>
          <Button
            type="button"
            // Setting up the coach is the main action until it's done, then the
            // same button steps back to being a setting.
            variant={
              surface !== "coach" ? "outline" : enabled ? "ghost" : "default"
            }
            size="sm"
            className="shrink-0 gap-2"
            data-copy-exclude
          >
            <SlidersHorizontal aria-hidden />
            {label}
            {enabled && <Check className="text-primary" aria-hidden />}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <SharingChoices
          key={sheetId ?? dataSource}
          inputs={inputs}
          dataSource={dataSource}
          coach={access === true && Boolean(sheetId)}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * What saying yes to coaching sends, before anyone says it: the athlete's own
 * summary, word for word as the coach's requests carry it.
 */
export function CoachDataDialog({ inputs, open, onOpenChange }) {
  const { sheetId, athleteHeightCm } = inputs;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] flex-col rounded-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="pr-6">What the Coach Is Sent</DialogTitle>
          <DialogDescription>
            Your browser writes this summary from your log and profile. With
            coaching on, it goes to our server and on to the AI model each time
            the coach plans, comments or reviews.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          <Preview
            inputs={inputs}
            selection={coachSharing(
              defaultCoachChoices(sheetId),
              null,
              sheetId,
            )}
            height={athleteHeightCm}
          />
          <p className="text-muted-foreground text-sm leading-relaxed">
            It also gets the session you are on: your sets, notes and targets,
            and recent sessions of the same lift.
          </p>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SharingChoices({ inputs, dataSource, coach }) {
  const { sharing, sheetId, saveSharing } = inputs;
  const [draft, setDraft] = useState({
    ...sharing.options,
    bio: sharing.bio,
    notes: sharing.notesWanted,
  });
  const selection = coachSharing(draft, false, sheetId);
  const { any, full, bio, notes, options } = selection;
  const update = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const own = isOwnData(dataSource);
  const { status } = useSession();
  // Chat may already share everything while plans still wait for a yes.
  const turnsOnCoach = coach && full && !sharing.automatic;
  const save = () =>
    saveSharing({
      ...options,
      all: full,
      bio,
      notes: draft.notes,
      coachSheet: nextCoachSheet({
        full,
        canCoach: coach,
        sheetId,
        previous: sharing.coachSheet,
      }),
    });
  const [height, setHeight] = useLocalStorage(
    LOCAL_STORAGE_KEYS.ATHLETE_HEIGHT,
    170,
    { initializeWithValue: false },
  );
  const athlete = useAthleteBio();
  return (
    <>
      <DialogHeader className="px-5 pt-6 pb-4 text-left sm:px-6">
        <DialogTitle className="pr-6 text-xl">
          Personalize AI coaching
        </DialogTitle>
        <DialogDescription>
          {own
            ? `Choose once ${status === "authenticated" ? "for every device you sign in on" : "for this browser"}. You can always chat with sharing off.`
            : dataSource === "demo"
              ? "You can chat without sharing a log. Sign in to use your own training."
              : "Connect a sheet to use your lifts in chat."}
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto px-5 pb-4 sm:px-6">
        {own ? (
          <div className="bg-primary/5 border-primary/15 rounded-xl border p-4">
            <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
              <Dumbbell className="text-primary size-5" aria-hidden />
              Use my training data
              <Switch
                className="ml-auto"
                checked={any}
                onCheckedChange={(value) => update(trainingSelection(value))}
              />
            </label>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {any && !full
                ? "Custom summary for chat. Choose what to include in Advanced."
                : "Include records, meets, workload, training patterns and recent sets with each chat message."}
            </p>
            {coach && (
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                {any && !full ? (
                  "Plans, live tips and log reviews need all five sections and will stay off."
                ) : (
                  <>
                    {turnsOnCoach
                      ? "Turn on AI coaching below to let"
                      : "When on,"}{" "}
                    {getLogCoachModelShortLabel(LOG_COACH_PRIMARY_MODEL_ID)}{" "}
                    automatically {turnsOnCoach ? "use" : "uses"} this sheet’s
                    summary and session details for plans and live tips. You can
                    also ask for a review.
                  </>
                )}
              </p>
            )}
            {any && !full && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => update(trainingSelection(true))}
              >
                Include all five sections
              </Button>
            )}
            <p className="mt-2 text-xs font-medium">
              {bio ? "Profile included" : "Profile off"} ·{" "}
              {notes ? "Notes included" : "Notes off"}
            </p>
          </div>
        ) : dataSource === "demo" ? (
          <GoogleSignInButton size="sm" cta="ai_assistant">
            Sign in with Google
          </GoogleSignInButton>
        ) : dataSource === "none" ? (
          <DialogClose asChild>
            <Button onClick={() => openSheetSetupDialog("bootstrap")}>
              Set up Google Sheet
            </Button>
          </DialogClose>
        ) : (
          <p>Loading your log…</p>
        )}
        {dataSource !== "demo" && (
          <>
            <Disclosure title="Advanced">
              {own && <LiftingDataCard options={options} onChange={update} />}
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                Include notes
                <Switch
                  checked={notes}
                  disabled={!options.sessionData && !bio}
                  onCheckedChange={(notes) => update({ notes })}
                />
              </label>
              <p className="text-muted-foreground -mt-2 text-xs">
                Set and session notes, including saved reviews, with recent
                sessions. Weigh-in notes with your profile.
              </p>
              <BioDetailsCard
                {...athlete}
                height={height}
                setHeight={setHeight}
                shareBioDetails={bio}
                setShareBioDetails={(bio) => update({ bio })}
              />
            </Disclosure>
            {(any || bio) && (
              <Disclosure title="Preview the chat summary">
                <Preview
                  inputs={inputs}
                  selection={selection}
                  height={height}
                />
              </Disclosure>
            )}
          </>
        )}
        <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
          Your browser builds the summary. Changes apply to future requests. The
          AI still sees your conversation and any cards you send.
        </p>
      </div>
      {/* Outside the scroll area so the promise is always in view. */}
      <p className="flex items-start gap-2.5 border-t px-5 py-3 text-sm leading-relaxed sm:px-6">
        <LockKeyhole
          className="text-primary mt-1 size-4 shrink-0"
          aria-hidden
        />
        <span>
          We don’t store your training data or the AI’s replies on our servers.
          Replies stream to your browser.
          {status === "authenticated" &&
            " Only these choices are saved to your account."}
        </span>
      </p>
      <DialogFooter className="flex-row items-center justify-end gap-2 border-t px-5 py-3 sm:px-6">
        <DialogClose asChild>
          <Button variant="ghost">
            {dataSource === "demo" ? "Done" : "Cancel"}
          </Button>
        </DialogClose>
        {(own || dataSource === "none") && (
          <DialogClose asChild>
            <Button onClick={save}>
              {turnsOnCoach ? "Turn on AI coaching" : "Save choices"}
            </Button>
          </DialogClose>
        )}
      </DialogFooter>
    </>
  );
}

function Disclosure({ title, children }) {
  return (
    <Collapsible className="border-b">
      <CollapsibleTrigger className="group flex w-full items-center justify-between py-3 text-sm font-medium">
        {title}
        <ChevronDown
          className="size-4 transition-transform group-data-[state=open]:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="grid gap-4 pb-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

function Preview({ inputs, selection, height }) {
  const summary = buildCoachLiftingSummary({
    ...inputs,
    sharing: selection,
    athleteHeightCm: height,
  });
  return (
    <pre
      tabIndex={0}
      className="bg-muted max-h-56 overflow-auto rounded-lg p-3 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap"
    >
      {summary || "Your summary will appear here once you log a lift."}
    </pre>
  );
}
