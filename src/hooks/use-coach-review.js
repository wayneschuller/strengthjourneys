/**
 * The state behind the SJ AI Coach's session review on /log: ask, stream the
 * answer in, close. Kept apart from the panel that draws it, so the coach's
 * button can sit in the log's footer row while the panel (and its markdown
 * renderer) loads only once a review is asked for.
 *
 * @param {Object} args
 * @param {() => { liftingContext: string, request: string } | null} args.buildRequest
 * @param {string} args.resetKey The session date: a new day starts fresh.
 */
import { useEffect, useRef, useState } from "react";

const FAILED = "The coach couldn't answer just now.";

export function useCoachReview({ buildRequest, resetKey }) {
  const [state, setState] = useState("idle"); // idle | loading | done | error
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  // The chat catalog ID of the model that wrote the review, from the server.
  const [modelId, setModelId] = useState(null);
  const [forKey, setForKey] = useState(resetKey);
  const abortRef = useRef(null);

  // Another day's session: drop the review, as a fresh mount would.
  if (forKey !== resetKey) {
    setForKey(resetKey);
    setState("idle");
    setText("");
    setError("");
    setModelId(null);
  }

  // Leaving the day (or the page) stops a review still on its way.
  useEffect(() => () => abortRef.current?.abort(), [resetKey]);

  // A model from lib/ai/chat-model-catalog.js; left out, the review's default.
  const ask = async (requestedModelId) => {
    const payload = buildRequest();
    if (!payload) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState("loading");
    setText("");
    setError("");
    setModelId(null);

    try {
      const response = await fetch("/api/log-coach/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          today: new Intl.DateTimeFormat("en-CA").format(new Date()),
          ...(typeof requestedModelId === "string"
            ? { modelId: requestedModelId }
            : {}),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || FAILED);
      }
      setModelId(response.headers.get("X-Log-Coach-Model"));
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let received = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
        setText(received);
      }
      received += decoder.decode();
      if (!received.trim()) throw new Error(FAILED);
      setText(received);
      setState("done");
    } catch (caught) {
      if (caught?.name === "AbortError") return;
      setError(caught?.message || FAILED);
      setState("error");
    }
  };

  const close = () => {
    abortRef.current?.abort();
    setState("idle");
    setText("");
    setError("");
    setModelId(null);
  };

  return { state, text, error, modelId, ask, close };
}
