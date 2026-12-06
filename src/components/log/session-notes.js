/**
 * The day's session notes on the log: a few words about the whole session.
 *
 * Today they close the session, under its lifts, where the lifter is when
 * they finish ("Done 12:02pm, 80 minutes, felt strong"). Looking back at a
 * past day, the log page lifts a day's notes above its lifts instead (see
 * placement in log.js), because then the note is the story of the day and
 * the first thing worth reading.
 *
 * Notes sit in their own tinted card in reading-size text. Tapping a note
 * edits it in place; adding another appends a new note rather than replacing
 * the last, because lifters note things as the session goes ("back feels
 * tweaky, stopping here"). Emptying a note deletes it. Without notes it is
 * one quiet "Add a note" line.
 *
 * Each note is its own "Session Note" row in the sheet, written through the
 * log's sync like a set. See src/lib/session-notes.js.
 */
import { useState } from "react";
import { NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * @param {Object} props
 * @param {Array} props.notes The day's note rows from the log's sync
 *   (notes, _key, _pending), in sheet order.
 * @param {boolean} props.canWrite False in the demo, an import preview, or a
 *   sheet with no Notes column to keep them in.
 * @param {boolean} props.isToday
 * @param {Function} props.onAdd (text) => void
 * @param {Function} props.onUpdate (key, text) => void
 * @param {Function} props.onDelete (key) => void
 */
export function SessionNotes({
  notes,
  canWrite,
  isToday,
  onAdd,
  onUpdate,
  onDelete,
}) {
  // null: nothing open. "new": the add box. Otherwise the key being edited.
  const [editing, setEditing] = useState(null);

  if (!notes.length && !canWrite) return null;

  const placeholder = isToday ? "How did today go?" : "How did it go?";

  const newNoteEditor = (
    <NoteEditor
      initialText=""
      placeholder={placeholder}
      onSave={(text) => {
        onAdd(text);
        setEditing(null);
      }}
      onCancel={() => setEditing(null)}
    />
  );

  if (!notes.length) {
    return (
      <section aria-label="Session notes">
        {editing === "new" ? (
          newNoteEditor
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-9 gap-2"
            onClick={() => setEditing("new")}
          >
            <NotebookPen className="h-4 w-4" aria-hidden />
            Add a note about this session
          </Button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Session notes"
      className="border-primary/25 bg-primary/5 rounded-xl border px-4 py-3.5 sm:px-5"
    >
      <h2 className="text-primary mb-2 flex items-center gap-2 text-sm font-medium">
        <NotebookPen className="h-4 w-4 shrink-0" aria-hidden />
        {notes.length > 1 ? "Session Notes" : "Session Note"}
      </h2>

      <ul className="divide-primary/15 divide-y">
        {notes.map((note) => (
          <li key={note._key} className="py-1.5 first:pt-0 last:pb-0">
            {editing === note._key ? (
              <NoteEditor
                initialText={note.notes ?? ""}
                placeholder={placeholder}
                onSave={(text) => {
                  onUpdate(note._key, text);
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
                onDelete={() => {
                  onDelete(note._key);
                  setEditing(null);
                }}
              />
            ) : canWrite ? (
              <button
                type="button"
                aria-label={`Edit note: ${note.notes}`}
                onClick={() => setEditing(note._key)}
                className="group hover:bg-primary/10 focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <NoteText note={note} />
                <Pencil
                  className="text-muted-foreground mt-1 h-3.5 w-3.5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  aria-hidden
                />
              </button>
            ) : (
              <div className="py-1.5">
                <NoteText note={note} />
              </div>
            )}
          </li>
        ))}
      </ul>

      {canWrite &&
        (editing === "new" ? (
          <div className="border-primary/15 mt-2 border-t pt-3">
            {newNoteEditor}
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground mt-1 -ml-2 h-8 gap-1.5"
            onClick={() => setEditing("new")}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add another note
          </Button>
        ))}
    </section>
  );
}

function NoteText({ note }) {
  return (
    <p
      className={cn(
        "min-w-0 flex-1 text-base leading-relaxed break-words whitespace-pre-wrap",
        note._pending && "opacity-70",
      )}
    >
      {note.notes}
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
