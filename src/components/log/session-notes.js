/**
 * The day's session note on the log: a few words about the whole session.
 *
 * Today it closes the session, under its lifts, where the lifter is when
 * they finish ("Done 12:02pm, 80 minutes, felt strong"). Looking back at a
 * past day, the log page lifts the note above the lifts instead (see
 * sessionNotesOnTop in log.js), because then it is the story of the day and
 * the first thing worth reading.
 *
 * One note a day, in its own tinted card in reading-size text; tapping it
 * edits it in place, and emptying it deletes it. Without a note it is one
 * quiet "Add a note" line.
 *
 * The note is kept as a "Session Note" row in the sheet, written through the
 * log's sync like a set (see saveSessionNote and src/lib/session-notes.js).
 * Older sheets may spread a day's note over several rows; they read here as
 * one note, a line each.
 */
import { useState } from "react";
import { MessageCircle, NotebookPen, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { logFatActionClass } from "@/components/log/session-footer-actions";

/**
 * @param {Object} props
 * @param {Array} props.notes The day's note rows from the log's sync
 *   (notes, _key, _pending), in sheet order. Usually one.
 * @param {boolean} props.canWrite False in the demo, an import preview, or a
 *   sheet with no Notes column to keep it in.
 * @param {boolean} props.isToday
 * @param {Function} props.onSave (text) => void; empty text deletes the note.
 * @param {boolean} [props.asAction] Sits among the session's footer actions,
 *   so an empty note is one of their tall outline buttons, not a quiet line.
 * @param {(() => void)|null} [props.onFollowUp] Opens the AI Coach chat about
 *   the review saved in this note; left out when it holds none.
 */
export function SessionNotes({
  notes,
  canWrite,
  isToday,
  onSave,
  asAction = false,
  onFollowUp = null,
}) {
  const [editing, setEditing] = useState(false);

  const text = notes
    .map((note) => String(note.notes ?? "").trim())
    .filter(Boolean)
    .join("\n");
  const isPending = notes.some((note) => note._pending);

  if (!text && !canWrite) return null;

  const placeholder = isToday ? "How did today go?" : "How did it go?";

  const editor = (
    <NoteEditor
      initialText={text}
      placeholder={placeholder}
      onSave={(next) => {
        onSave(next);
        setEditing(false);
      }}
      onCancel={() => setEditing(false)}
      onDelete={
        text
          ? () => {
              onSave("");
              setEditing(false);
            }
          : undefined
      }
    />
  );

  if (!text) {
    return (
      <section aria-label="Session note">
        {editing ? (
          editor
        ) : (
          <Button
            type="button"
            variant={asAction ? "outline" : "ghost"}
            size={asAction ? "default" : "sm"}
            className={
              asAction ? logFatActionClass : "text-muted-foreground h-9 gap-2"
            }
            onClick={() => setEditing(true)}
          >
            <NotebookPen className="h-4 w-4" aria-hidden />
            {asAction
              ? isToday
                ? "Add a note about today"
                : "Add a note"
              : "Add a note about this session"}
          </Button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Session note"
      className="border-primary/25 bg-primary/5 rounded-xl border px-4 py-3.5 sm:px-5"
    >
      <h2 className="text-primary mb-2 flex items-center gap-2 text-sm font-medium">
        <NotebookPen className="h-4 w-4 shrink-0" aria-hidden />
        Session Note
      </h2>

      {editing ? (
        editor
      ) : canWrite ? (
        <button
          type="button"
          aria-label="Edit the session note"
          onClick={() => setEditing(true)}
          className="group hover:bg-primary/10 focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <NoteText text={text} isPending={isPending} />
          <Pencil
            className="text-muted-foreground mt-1 h-3.5 w-3.5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden
          />
        </button>
      ) : (
        <NoteText text={text} isPending={isPending} />
      )}
      {onFollowUp && !editing && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3 gap-2"
          onClick={onFollowUp}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          Ask a follow-up
        </Button>
      )}
    </section>
  );
}

function NoteText({ text, isPending }) {
  return (
    <p
      className={cn(
        "min-w-0 flex-1 text-base leading-relaxed break-words whitespace-pre-wrap",
        isPending && "opacity-70",
      )}
    >
      {text}
    </p>
  );
}

function NoteEditor({ initialText, placeholder, onSave, onCancel, onDelete }) {
  const [text, setText] = useState(initialText);
  const trimmed = text.trim();
  // An edit may empty a note (which deletes it); a new note needs words.
  const canSave = onDelete ? trimmed !== initialText.trim() : Boolean(trimmed);

  const save = (event) => {
    event?.preventDefault();
    if (!canSave) return;
    onSave(trimmed);
  };

  return (
    <form onSubmit={save} className="space-y-2">
      <label className="sr-only" htmlFor="session-note-text">
        Session note
      </label>
      <Textarea
        id="session-note-text"
        autoFocus
        rows={3}
        value={text}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // Enter writes a new line; Cmd or Ctrl with it saves.
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            save(event);
          } else if (event.key === "Escape") {
            onCancel();
          }
        }}
        className="bg-card"
      />
      <div className="flex items-center gap-1">
        <Button type="submit" size="sm" disabled={!canSave}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {onDelete && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ml-auto h-9 w-9"
            aria-label="Delete this note"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </form>
  );
}
