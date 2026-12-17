/**
 * The AI coach's welcome on an empty chat: a little robot that blinks,
 * presses a barbell on tap, looks at the question under the pointer and hops when
 * one is picked, over a soft glow. A fresh PR in the latest session gets a
 * trophy pill and a cheering robot.
 *
 * Hovering any suggestion, here or in the follow-ups under an answer, types it
 * into the composer for real, ready to edit or send with Enter. Needs the
 * chat wrapped in PromptInputProvider. "More ideas" asks the page for a fresh
 * draw, and the robot nods.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CornerDownRight,
  Bot,
  Shuffle,
  Sparkles,
  Trophy,
} from "lucide-react";

import { LiftingRobot } from "@/components/ai-assistant/lifting-robot";
import { Suggestions, Suggestion } from "@/components/ai-elements/suggestion";
import { usePromptInputController } from "@/components/ai-elements/prompt-input";
import { cn } from "@/lib/utils";

const IDLE_MOVES = ["coach-bot-wiggle", "coach-bot-nod", "coach-bot-hop"];

// Long enough to see the hop before the welcome gives way to the chat.
const PICK_DELAY_MS = 320;

// Typing a hovered suggestion: a couple of characters a frame reads as quick
// typing without making the athlete wait.
const TYPE_CHARS_PER_TICK = 2;
const TYPE_TICK_MS = 16;

/**
 * Types a hovered suggestion into the composer. It only ever replaces an empty
 * box or text it typed itself: once the athlete edits the box, it is theirs.
 */
function useTypeIntoComposer() {
  const { value, setInput } = usePromptInputController().textInput;
  const valueRef = useRef(value);
  const typedRef = useRef("");
  const timerRef = useRef(null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  // Any start of what we typed counts as ours: the box trails a tick behind
  // while typing, and a re-hover mid-word must not mistake that for an edit.
  const isOurs = (value, typed = typedRef.current) =>
    value === "" || typed.startsWith(value);

  const typeOut = useCallback(
    (text) => {
      clearTimeout(timerRef.current);
      if (!isOurs(valueRef.current)) return;
      // Hovering the same chip again carries on rather than starting over.
      let length =
        valueRef.current && text.startsWith(typedRef.current)
          ? typedRef.current.length
          : 0;
      const tick = () => {
        length = Math.min(text.length, length + TYPE_CHARS_PER_TICK);
        const next = text.slice(0, length);
        const typed = typedRef.current;
        // Leaves the box alone if the athlete typed in the meantime.
        setInput((current) => (isOurs(current, typed) ? next : current));
        typedRef.current = next;
        if (length < text.length) {
          timerRef.current = setTimeout(tick, TYPE_TICK_MS);
        }
      };
      tick();
    },
    [setInput],
  );

  // Before sending a picked suggestion, empty the box if we filled it.
  const release = useCallback(() => {
    clearTimeout(timerRef.current);
    if (isOurs(valueRef.current)) setInput("");
    typedRef.current = "";
  }, [setInput]);

  return { typeOut, release };
}

/**
 * A suggested question as a button that fades up in turn, with a hover arrow.
 * @param {Object} props
 * @param {string} props.question
 * @param {React.ReactNode} [props.label] Shown in place of the question.
 * @param {number} props.index Position in the set, for the staggered entrance.
 * @param {React.ComponentType} [props.icon] Leading icon, Sparkles by default.
 * @param {boolean} [props.disabled]
 * @param {(question: string) => void} props.onSelect
 */
export function SuggestionChip({
  question,
  label,
  index,
  icon: Icon = Sparkles,
  disabled,
  onSelect,
  className,
  ...props
}) {
  return (
    <Suggestion
      className={cn(
        "group border-border/70 bg-background text-foreground hover:border-primary/50 hover:bg-primary/5 hover:text-foreground disabled:text-muted-foreground animate-in fade-in slide-in-from-bottom-2 fill-mode-both h-auto min-h-11 max-w-full gap-2 py-2 pr-3 pl-3.5 text-left whitespace-normal shadow-xs duration-500 hover:-translate-y-px hover:shadow-sm",
        className,
      )}
      style={{ animationDelay: `${index * 70}ms` }}
      suggestion={question}
      disabled={disabled}
      onClick={onSelect}
      {...props}
    >
      <Icon className="text-primary/70 group-hover:text-primary size-3.5 shrink-0 transition-colors" />
      <span className="min-w-0 wrap-anywhere">{label ?? question}</span>
      <ArrowRight className="text-primary ml-auto size-3.5 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
    </Suggestion>
  );
}

/**
 * @param {Object} props
 * @param {string} props.greeting
 * @param {string} props.description
 * @param {{ label: string, prompt: string }|null} [props.celebration] A fresh
 *   PR to cheer: a chip showing the label that asks the coach the prompt.
 * @param {React.ReactNode} props.composer The message box, centred under the
 *   greeting until the chat starts.
 * @param {{ text: string, icon: React.ComponentType }[]|null} props.suggestions
 *   Null until the chat has hydrated, so the chips don't flash.
 * @param {boolean} [props.disabled]
 * @param {(question: string) => void} props.onSelect
 * @param {() => void} [props.onShuffle] Swaps in fresh suggestions.
 */
export function CoachWelcome({
  greeting,
  description,
  celebration,
  composer,
  suggestions,
  disabled,
  onSelect,
  onShuffle,
}) {
  const robotRef = useRef(null);
  const pickedRef = useRef(false);
  const { typeOut, release } = useTypeIntoComposer();
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [isHappy, setIsHappy] = useState(false);
  const [move, setMove] = useState({ name: null, count: 0 });

  const playMove = useCallback((name) => {
    setMove((previous) => ({ name, count: previous.count + 1 }));
  }, []);

  // A flag, not the object: the page rebuilds the celebration every render.
  const isCelebrating = Boolean(celebration);

  // Idle: a random move after a random gap. A PR opens with a double hop.
  useEffect(() => {
    let timer;
    const scheduleNext = (delay) => {
      timer = setTimeout(() => {
        playMove(IDLE_MOVES[Math.floor(Math.random() * IDLE_MOVES.length)]);
        scheduleNext(2500 + Math.random() * 4500);
      }, delay);
    };
    if (isCelebrating) {
      timer = setTimeout(() => {
        playMove("coach-bot-cheer");
        scheduleNext(4000);
      }, 700);
    } else {
      scheduleNext(2500 + Math.random() * 2500);
    }
    return () => clearTimeout(timer);
  }, [isCelebrating, playMove]);

  // The eyes follow whichever chip the pointer or keyboard is on.
  function lookAt(event, question) {
    typeOut(question);
    const robot = robotRef.current?.getBoundingClientRect();
    const chip = event.currentTarget.getBoundingClientRect();
    if (!robot) return;
    const dx = chip.left + chip.width / 2 - (robot.left + robot.width / 2);
    const dy = chip.top + chip.height / 2 - (robot.top + robot.height / 2);
    const length = Math.hypot(dx, dy) || 1;
    setLook({ x: dx / length, y: dy / length });
    setIsHappy(true);
  }

  function lookAway() {
    setLook({ x: 0, y: 0 });
    setIsHappy(false);
  }

  function pick(question) {
    if (pickedRef.current) return;
    pickedRef.current = true;
    release();
    setIsHappy(true);
    playMove("coach-bot-hop");
    setTimeout(() => {
      pickedRef.current = false;
      onSelect(question);
    }, PICK_DELAY_MS);
  }

  return (
    <div className="relative flex w-full flex-col items-center">
      {/* A soft glow behind the greeting */}
      <div
        aria-hidden
        className="bg-primary/5 pointer-events-none absolute top-0 left-1/2 size-48 -translate-x-1/2 rounded-full blur-3xl"
      />
      <div className="relative flex w-full max-w-3xl flex-col items-center gap-3">
        <CoachPress
          robotRef={robotRef}
          look={look}
          isHappy={isHappy}
          isCelebrating={isCelebrating}
          move={move}
        />
        <h2 className="animate-in fade-in slide-in-from-bottom-1 max-w-full text-center text-2xl font-semibold tracking-tight text-balance wrap-anywhere duration-700 sm:text-4xl">
          {greeting}
        </h2>
        {celebration && (
          <SuggestionChip
            question={celebration.prompt}
            label={celebration.label}
            index={2}
            icon={Trophy}
            disabled={disabled}
            onSelect={pick}
            onPointerEnter={(event) => lookAt(event, celebration.prompt)}
            onPointerLeave={lookAway}
            onFocus={(event) => lookAt(event, celebration.prompt)}
            onBlur={lookAway}
            className="border-primary/40 bg-primary/10 hover:bg-primary/15 my-1 font-semibold"
          />
        )}
        <p className="text-muted-foreground animate-in fade-in max-w-lg text-center text-sm text-balance duration-1000 sm:text-base">
          {description}
        </p>
        <div className="animate-in fade-in slide-in-from-bottom-2 mt-4 w-full duration-700">
          {composer}
        </div>
        {suggestions && (
          <div className="mt-2 w-full">
            <div className="mb-2 flex items-center justify-between px-1">
              <h3 className="text-sm font-medium">Try asking</h3>
              {onShuffle && (
                <Suggestion
                  suggestion="More ideas"
                  variant="ghost"
                  onClick={() => {
                    playMove("coach-bot-nod");
                    onShuffle();
                  }}
                  className="group text-muted-foreground hover:text-foreground gap-2 px-2 text-xs"
                >
                  <Shuffle className="size-3.5 transition-transform group-hover:rotate-12" />
                  More ideas
                </Suggestion>
              )}
            </div>
            <Suggestions className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-2">
              {suggestions.map(({ text, icon }, i) => (
                <SuggestionChip
                  key={text}
                  className="justify-start rounded-2xl py-3 font-normal"
                  question={text}
                  index={i + 3}
                  icon={icon}
                  disabled={disabled}
                  onSelect={pick}
                  onPointerEnter={(event) => lookAt(event, text)}
                  onPointerLeave={lookAway}
                  onFocus={(event) => lookAt(event, text)}
                  onBlur={lookAway}
                />
              ))}
            </Suggestions>
          </div>
        )}
      </div>
    </div>
  );
}

// The rep count belongs only to this welcome. A press never sends a
// message, consumes quota or becomes part of the athlete's training log.
function CoachPress({ robotRef, ...face }) {
  const [reps, setReps] = useState(0);
  const [lifting, setLifting] = useState(false);
  const milestone = reps > 0 && reps % 5 === 0;
  return (
    <button
      ref={robotRef}
      type="button"
      title="Give your coach a rep"
      aria-label="Give your coach a rep"
      onClick={() => {
        if (lifting) return;
        setLifting(true);
        setReps((count) => count + 1);
      }}
      className="group focus-visible:outline-ring relative cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      <LiftingRobot
        {...face}
        isHappy={lifting || face.isHappy}
        lifting={lifting}
        onRest={() => setLifting(false)}
        className="w-24 transition-transform group-hover:scale-105"
      />
      <span
        role="status"
        className="text-muted-foreground absolute top-1/2 left-full -translate-y-1/2 text-xs font-medium whitespace-nowrap tabular-nums"
      >
        {reps > 0 && (
          <span
            key={reps}
            className={cn(
              "animate-in fade-in slide-in-from-bottom-1 inline-flex items-center gap-1 duration-300",
              milestone && "text-foreground",
            )}
          >
            {milestone && (
              <Trophy aria-hidden className="text-chart-4 size-4" />
            )}
            {reps} {reps === 1 ? "rep" : "reps"}
          </span>
        )}
      </span>
      {milestone && lifting && (
        <span
          aria-hidden
          className="coach-press-stars text-chart-4 pointer-events-none absolute -inset-2"
        >
          <Sparkles className="absolute top-0 left-0 size-5" />
          <Sparkles className="text-chart-2 absolute top-1 right-0 size-4" />
        </span>
      )}
    </button>
  );
}

// Only an in-flight reply animates. Older answers have no timers.
export function CoachReplyMark({ pending = false, streaming = false }) {
  return (
    <div
      className="text-muted-foreground flex h-8 items-center gap-2 text-sm font-medium"
      role={pending ? "status" : undefined}
    >
      {pending ? (
        <LiftingRobot lifting repeat className="w-10" />
      ) : (
        <Bot aria-hidden className="size-5" />
      )}
      {pending ? "Thinking…" : streaming ? "Writing…" : "Coach"}
    </div>
  );
}

/**
 * The follow-up questions under the latest answer.
 * @param {Object} props
 * @param {string[]} props.questions
 * @param {boolean} [props.disabled]
 * @param {(question: string) => void} props.onSelect
 */
export function FollowUpSuggestions({ questions, disabled, onSelect }) {
  const { typeOut, release } = useTypeIntoComposer();

  return (
    <Suggestions className="divide-border/60 grid w-full grid-cols-1 gap-0 divide-y">
      {questions.map((question, i) => (
        <SuggestionChip
          key={question}
          variant="ghost"
          icon={CornerDownRight}
          className="hover:text-primary w-full justify-start rounded-none bg-transparent px-1 font-normal shadow-none hover:translate-y-0 hover:bg-transparent hover:shadow-none"
          question={question}
          index={i}
          disabled={disabled}
          onSelect={(picked) => {
            release();
            onSelect(picked);
          }}
          onPointerEnter={() => typeOut(question)}
          onFocus={() => typeOut(question)}
        />
      ))}
    </Suggestions>
  );
}
