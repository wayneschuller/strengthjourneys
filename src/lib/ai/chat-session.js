/**
 * The AI Coach chat as this browser tab keeps it, in sessionStorage. The chat
 * page restores it on load, so another page can hand it a conversation by
 * writing one here first: /log opens a session review this way, with nothing
 * sent until the lifter asks something.
 *
 * A chat already going is never wiped by that. It is set aside, and the chat
 * page offers a way back that swaps the two.
 */
import { MAX_CHAT_MESSAGE_CHARS } from "@/lib/ai/chat-metadata-limit";
import { hashSeed } from "@/lib/copy-variants";

export const CHAT_STORAGE_KEY = "chat:/ai";
export const CHAT_SUGGESTIONS_STORAGE_KEY = "chat:/ai:suggestions";
export const CHAT_CONTEXT_STORAGE_KEY = "chat:/ai:context";
const EARLIER_CHAT_STORAGE_KEY = "chat:/ai:earlier";

/**
 * @typedef {Object} StoredChat
 * @property {Object[]} messages
 * @property {Object} suggestions Follow-up questions by message ID.
 * @property {string} context The lifting summary last sent.
 */

/** @returns {StoredChat|null} Null when there is no chat, or no storage. */
function readCurrentChat() {
  const messages = JSON.parse(
    sessionStorage.getItem(CHAT_STORAGE_KEY) ?? "null",
  );
  if (!Array.isArray(messages) || !messages.length) return null;
  return {
    messages,
    suggestions: JSON.parse(
      sessionStorage.getItem(CHAT_SUGGESTIONS_STORAGE_KEY) ?? "{}",
    ),
    context: sessionStorage.getItem(CHAT_CONTEXT_STORAGE_KEY) ?? "",
  };
}

function writeCurrentChat({ messages, suggestions, context }) {
  sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
  sessionStorage.setItem(
    CHAT_SUGGESTIONS_STORAGE_KEY,
    JSON.stringify(suggestions ?? {}),
  );
  sessionStorage.setItem(CHAT_CONTEXT_STORAGE_KEY, context ?? "");
}

function readEarlierChat() {
  const chat = JSON.parse(
    sessionStorage.getItem(EARLIER_CHAT_STORAGE_KEY) ?? "null",
  );
  return chat?.messages?.length ? chat : null;
}

/** Forget the current chat. One set aside stays. */
export function clearStoredChat() {
  try {
    sessionStorage.removeItem(CHAT_STORAGE_KEY);
    sessionStorage.removeItem(CHAT_SUGGESTIONS_STORAGE_KEY);
    sessionStorage.removeItem(CHAT_CONTEXT_STORAGE_KEY);
  } catch {
    // Storage is blocked, so nothing was kept.
  }
}

export function hasEarlierChat() {
  try {
    return Boolean(readEarlierChat());
  } catch {
    return false;
  }
}

/**
 * Trade the current chat for the one set aside.
 * @returns {StoredChat|null} The chat that is now current, or null if none
 *   was set aside.
 */
export function swapEarlierChat() {
  try {
    const earlier = readEarlierChat();
    if (!earlier) return null;
    const current = readCurrentChat();
    if (current) {
      sessionStorage.setItem(EARLIER_CHAT_STORAGE_KEY, JSON.stringify(current));
    } else {
      sessionStorage.removeItem(EARLIER_CHAT_STORAGE_KEY);
    }
    writeCurrentChat(earlier);
    return earlier;
  } catch {
    return null;
  }
}

// The chat refuses a longer message. Whole lines go first, from the end.
function fitMessage(text) {
  const clean = String(text ?? "").trim();
  if (clean.length <= MAX_CHAT_MESSAGE_CHARS) return clean;
  const cut = clean.slice(0, MAX_CHAT_MESSAGE_CHARS);
  const lineEnd = cut.lastIndexOf("\n");
  return lineEnd > MAX_CHAT_MESSAGE_CHARS / 2 ? cut.slice(0, lineEnd) : cut;
}

/**
 * Make a finished session review the current chat, as if the lifter had asked
 * for it there, so the coach can read the session and what it said. Asking
 * again about the same review returns to that conversation.
 *
 * @param {Object} args
 * @param {string} args.request The session as the review was given it.
 * @param {string} args.review
 * @returns {boolean} False when this browser would not store it.
 */
export function startReviewFollowUpChat({ request, review }) {
  const text = fitMessage(review);
  // By the review alone: saving it changes the session's notes, and with them
  // the request.
  const id = `session-review-${hashSeed(text)}`;
  const isThisReview = (chat) =>
    chat?.messages.some((message) => message.id === id);
  try {
    const current = readCurrentChat();
    if (isThisReview(current)) return true;
    if (isThisReview(readEarlierChat())) return Boolean(swapEarlierChat());
    if (current) {
      sessionStorage.setItem(EARLIER_CHAT_STORAGE_KEY, JSON.stringify(current));
    }
    writeCurrentChat({
      messages: [
        {
          id: `${id}-request`,
          role: "user",
          parts: [{ type: "text", text: fitMessage(request) }],
        },
        { id, role: "assistant", parts: [{ type: "text", text }] },
      ],
      suggestions: {},
      context: "",
    });
    return true;
  } catch {
    return false;
  }
}
