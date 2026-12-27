/**
 * The state behind the /log AI review of a session: ask, stream the answer
 * in, close. Kept apart from the panel that draws it, so the review button
 * can sit in the log's footer row while the panel loads only once a review
 * is asked for.
 *
 * Each ask adds a review to a list instead of replacing the last one, so
 * reviews from several models (or several tries of one) can be read side by
 * side. Each streams on its own and can be dismissed on its own. When a
 * compare model is set, the review button asks both together (askPair; see
 * lib/ai/log-coach-models.js).
 *
 * @param {Object} args
 * @param {() => { liftingContext: string, request: string } | null} args.buildRequest
 * @param {string} args.resetKey The session date: a new day starts fresh.
 */
import { useEffect, useRef, useState } from "react";

import { LOG_COACH_COMPARE_MODEL_ID } from "@/lib/ai/log-coach-models";

const FAILED = "The review couldn't be written just now.";

/**
 * @typedef {Object} CoachReviewEntry
 * @property {number} id
 * @property {"loading"|"done"|"error"} state
 * @property {string} text
 * @property {string} error
 * @property {string} asked The session it was sent.
 * @property {string|null} requestedModelId The model asked for, if any.
 * @property {string|null} modelId The chat catalog model that wrote it, from the server.
 */

export function useCoachReview({ buildRequest, resetKey }) {
  /** @type {[CoachReviewEntry[], Function]} */
  const [reviews, setReviews] = useState([]);
  const [forKey, setForKey] = useState(resetKey);
  const controllersRef = useRef(new Map());
  const nextIdRef = useRef(1);

  const abortAll = () => {
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
    controllersRef.current.clear();
  };

  // Another day's session: drop the reviews, as a fresh mount would.
  if (forKey !== resetKey) {
    setForKey(resetKey);
    setReviews([]);
  }

  // Leaving the day (or the page) stops reviews still on their way.
  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, [resetKey]);

  const update = (id, changes) =>
    setReviews((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...changes } : entry,
      ),
    );

  // A model from lib/ai/chat-model-catalog.js; left out, the review's default.
  // Anything else (a click event, say) also means the default.
  const ask = async (requestedModelId) => {
    const payload = buildRequest();
    if (!payload) return;
    const modelChoice =
      typeof requestedModelId === "string" ? requestedModelId : null;
    const id = nextIdRef.current++;
    const controller = new AbortController();
    controllersRef.current.set(id, controller);
    setReviews((current) => [
      ...current,
      {
        id,
        state: "loading",
        text: "",
        error: "",
        asked: payload.request,
        requestedModelId: modelChoice,
        modelId: null,
      },
    ]);

    try {
      const response = await fetch("/api/log-coach/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          today: new Intl.DateTimeFormat("en-CA").format(new Date()),
          ...(modelChoice ? { modelId: modelChoice } : {}),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || FAILED);
      }
      update(id, { modelId: response.headers.get("X-Log-Coach-Model") });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let received = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
        update(id, { text: received });
      }
      received += decoder.decode();
      if (!received.trim()) throw new Error(FAILED);
      update(id, { text: received, state: "done" });
    } catch (caught) {
      if (caught?.name === "AbortError") return;
      update(id, { error: caught?.message || FAILED, state: "error" });
    } finally {
      controllersRef.current.delete(id);
    }
  };

  // The coach's model, and the compare model beside it when there is one.
  const askPair = () => {
    ask();
    if (LOG_COACH_COMPARE_MODEL_ID) ask(LOG_COACH_COMPARE_MODEL_ID);
  };

  // One review out of the list.
  const dismiss = (id) => {
    controllersRef.current.get(id)?.abort();
    controllersRef.current.delete(id);
    setReviews((current) => current.filter((entry) => entry.id !== id));
  };

  // Every review, and the panel with them.
  const close = () => {
    abortAll();
    setReviews([]);
  };

  return {
    state: reviews.length ? "open" : "idle",
    reviews,
    ask,
    askPair,
    dismiss,
    close,
  };
}
