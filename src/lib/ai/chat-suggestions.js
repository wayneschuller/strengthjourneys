/**
 * Follow-up question generation for the AI lifting assistant.
 *
 * This runs as its own request after the main answer has finished streaming,
 * so a slow suggestion call can never hold the chat stream open. It uses a
 * cheap non-reasoning model because the task is a few lines of JSON, not
 * coaching, and it sees only the latest question and answer: the answer
 * already carries the lifter's numbers, so the lifting summary is not sent.
 */

import { generateText } from "ai";
import { getSuggestionModel } from "@/lib/ai/models";
import { devLog } from "@/lib/processing-utils";

export const MAX_SUGGESTION_INPUT_CHARS = 5000;
export const MAX_SUGGESTION_TEXT_CHARS = 90;
export const MAX_SUGGESTIONS = 3;

const SUGGESTION_MAX_OUTPUT_TOKENS = 300;

const SUGGESTION_INSTRUCTIONS = [
  "Create clickable suggested next questions for a strength coaching chat.",
  'Return only JSON in this shape: {"questions":["..."]}.',
  `Return exactly ${MAX_SUGGESTIONS} questions.`,
  `Each question must be under ${MAX_SUGGESTION_TEXT_CHARS} characters.`,
  "Each question must be from the user's point of view, addressed to the AI coach.",
  "Do not ask the user for information. Do not write questions the coach would ask the user.",
  "Write sets as reps@weight with the unit, like 3@112.5kg or 3x5@225lb, never weight×reps.",
  'Good: "Estimate my e1RM from 3@112.5kg".',
  'Bad: "How did 3@112.5kg feel?".',
  "Prefer concrete next-step questions tied to the latest answer.",
  "Do not include medical diagnosis prompts.",
].join(" ");

export async function generateSuggestedQuestions({
  latestUserMessage,
  assistantText,
}) {
  if (!latestUserMessage?.trim() || !assistantText?.trim()) return [];

  const suggestionModel = getSuggestionModel();
  if (!suggestionModel) return [];

  try {
    const result = await generateText({
      model: suggestionModel.model,
      providerOptions: suggestionModel.providerOptions,
      reasoning: suggestionModel.reasoning,
      instructions: SUGGESTION_INSTRUCTIONS,
      prompt: buildSuggestionPrompt({ latestUserMessage, assistantText }),
      maxOutputTokens: SUGGESTION_MAX_OUTPUT_TOKENS,
    });

    return parseSuggestedQuestions(result.text);
  } catch (error) {
    devLog("Failed to generate AI follow-up suggestions", error);
    return [];
  }
}

function buildSuggestionPrompt({ latestUserMessage, assistantText }) {
  return truncateText(
    [
      "Latest user message:",
      latestUserMessage,
      "",
      "Latest assistant answer:",
      assistantText,
    ].join("\n"),
    MAX_SUGGESTION_INPUT_CHARS,
  );
}

export function parseSuggestedQuestions(text) {
  const trimmedText = text?.trim();
  if (!trimmedText) return [];

  try {
    const jsonText = trimmedText.match(/\{[\s\S]*\}/)?.[0] || trimmedText;
    const parsed = JSON.parse(jsonText);
    const questions = Array.isArray(parsed?.questions) ? parsed.questions : [];

    return [
      ...new Set(
        questions
          .filter((question) => typeof question === "string")
          .map((question) => question.trim())
          .filter((question) => question.length > 0)
          .map((question) =>
            question.length > MAX_SUGGESTION_TEXT_CHARS
              ? `${question.slice(0, MAX_SUGGESTION_TEXT_CHARS - 1).trim()}?`
              : question,
          ),
      ),
    ].slice(0, MAX_SUGGESTIONS);
  } catch {
    return [];
  }
}

function truncateText(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars).trim()}\n[truncated]`;
}
