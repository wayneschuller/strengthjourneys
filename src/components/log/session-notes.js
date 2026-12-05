/**
 * The day's session notes on the log: a few words about the whole session,
 * under its lifts. Most notes close a session ("Done 12:02pm, 80 minutes,
 * felt strong"), so they sit at the bottom, where the lifter is when they
 * finish, and never push the lifts down on a phone.
 *
 * Without notes it is one quiet "Add a note" line. Each note shows in full
 * with its own edit button; adding another appends a new note rather than
 * replacing the last, because lifters note things as the session goes ("back
 * feels tweaky, stopping here"). Emptying a note deletes it.
 *
 * Each note is its own "Session Note" row in the sheet, written through the
 * log's sync like a set. See src/lib/session-notes.js.
 */
import { useState } from "react";
import { NotebookPen, Pencil, Trash2 } from "lucide-react";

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

  return (
    <section aria-label="Session notes" className="space-y-2">
      {notes.length > 0 && (
        <div className="bg-card space-y-2 rounded-xl border px-4 py-3">
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <NotebookPen className="h-4 w-4 shrink-0" aria-hidden />
            Session notes
          </p>
          <ul className="space-y-2">
            {notes.map((note) =>
              editing === note._key ? (
                <li key={note._key}>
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
                </li>
              ) : (
                <li key={note._key} className="group flex items-start gap-2">
                  <p
                    className={cn(
                      "min-w-0 flex-1 text-sm break-words whitespace-pre-wrap",
                      note._pending && "opacity-70",
                    )}
                  >
                    {note.notes}
                  </p>
                  {canWrite && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="-my-1 h-8 w-8 shrink-0"
                      aria-label="Edit this note"
                      onClick={() => setEditing(note._key)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </li>
              ),
            )}
          </ul>
        </div>
      )}

      {canWrite &&
        (editing === "new" ? (
          <NoteEditor
            initialText=""
            placeholder={placeholder}
            onSave={(text) => {
              onAdd(text);
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-9 gap-2"
            onClick={() => setEditing("new")}
          >
            <NotebookPen className="h-4 w-4" aria-hidden />
            {notes.length
              ? "Add another note"
              : "Add a note about this session"}
          </Button>
        ))}
    </section>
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
