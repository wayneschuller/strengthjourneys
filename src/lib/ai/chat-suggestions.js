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
import { getAppPrompt } from "@/lib/ai/app-prompts";
import { getSuggestionModel } from "@/lib/ai/models";
import { devLog } from "@/lib/processing-utils";

export const MAX_SUGGESTION_INPUT_CHARS = 5000;
export const MAX_SUGGESTION_TEXT_CHARS = 90;
export const MAX_SUGGESTIONS = 3;

const SUGGESTION_MAX_OUTPUT_TOKENS = 300;

// What the parser below needs, whichever prompt answers.
const SUGGESTION_FORMAT = `Return only JSON in this shape: {"questions":["..."]}, with exactly ${MAX_SUGGESTIONS} questions, each under ${MAX_SUGGESTION_TEXT_CHARS} characters.`;

export async function generateSuggestedQuestions({
  latestUserMessage,
  assistantText,
}) {
  if (!latestUserMessage?.trim() || !assistantText?.trim()) return [];

  const suggestionModel = getSuggestionModel();
  if (!suggestionModel) return [];

  try {
    const { text: promptText } = await getAppPrompt("chatSuggestions");
    const result = await generateText({
      model: suggestionModel.model,
      providerOptions: suggestionModel.providerOptions,
      reasoning: suggestionModel.reasoning,
      instructions: `${promptText}\n\n${SUGGESTION_FORMAT}`,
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
