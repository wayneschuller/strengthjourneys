/**
 * AI lifting assistant chat API. Streams model output for the public AI page.
 *
 * Anonymous users get a limited allowance tracked via cookie + KV; signed-in
 * users get a higher daily cap. Quota is enforced server-side before any model
 * call so it cannot be bypassed from the client.
 */

import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  convertToModelMessages,
} from "ai";
import { devLog } from "@/lib/processing-utils";
import {
  appendAiChatQuotaHeaders,
  resolveAiChatQuota,
} from "@/lib/ai/chat-quota";
import { isAllowedOrigin } from "@/lib/ai/chat-origin";
import { getActivePromptEdition } from "@/lib/ai/prompt-editions";
import { getChatModel, getFallbackChatModel } from "@/lib/ai/models";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import {
  MAX_CHAT_MESSAGE_CHARS as MAX_MESSAGE_CHARS,
  MAX_CHAT_METADATA_CHARS as MAX_METADATA_CHARS,
} from "@/lib/ai/chat-metadata-limit";
import {
  MAX_OUTPUT_TOKENS,
  SYSTEM_PROMPT,
  buildChatPrompt,
  readLifterToday,
} from "@/lib/ai/chat-instructions";

const MAX_MESSAGES = 20;
const DATA_SOURCES = new Set(["demo", "import", "none", "sheet"]);
const MAX_TOTAL_MESSAGE_CHARS = 12000;
const ALLOWED_CLIENT_ROLES = new Set(["user", "assistant"]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  if (
    process.env.NODE_ENV === "production" &&
    !isAllowedOrigin(req.headers.origin)
  ) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const [session, body] = await Promise.all([
    getServerSession(req, res, authOptions),
    Promise.resolve(req.body),
  ]);

  const validation = validateChatRequest(body);
  if (validation.error) {
    return res.status(validation.status).json({ error: validation.error });
  }

  const {
    messages: userMessages,
    userProvidedMetadata,
    hasLiftingLog,
    requestedModel,
    today,
    dataSource,
    importedFrom,
  } = validation;

  // The lifter's pick from the model switcher; getChatModel only honours
  // catalog models this lifter may use and otherwise falls back to the default.
  const chatModel = getChatModel(requestedModel, {
    isSignedIn: Boolean(session?.user),
  });
  if (!chatModel) {
    return res.status(500).json({ error: "No AI API key is set" });
  }

  let quota;
  try {
    quota = await resolveAiChatQuota({
      req,
      res,
      session,
      increment: true,
    });
  } catch {
    return res.status(503).json({ error: "Quota service unavailable" });
  }

  appendAiChatQuotaHeaders(res, quota);

  if (quota.blocked) {
    return res.status(403).json({
      error:
        quota.code === "SIGN_IN_REQUIRED"
          ? "Sign in to continue chatting."
          : "AI quota exhausted. Try again tomorrow.",
      ...quota,
    });
  }

  // The coach prompt is proprietary, so it lives in KV as a versioned edition
  // (see lib/ai/prompt-editions.js). With no edition to hand, such as a KV
  // outage on a cold instance, the open-source SYSTEM_PROMPT answers.
  const edition = await getActivePromptEdition();
  const promptText = edition?.text || SYSTEM_PROMPT;
  devLog(
    `Coach prompt: ${edition ? `edition ${edition.id}` : "baseline"} (${promptText.length} chars)`,
  );

  const { instructions: systemMessages, messages: modelMessages } =
    buildChatPrompt({
      promptText,
      today,
      liftingContext: userProvidedMetadata,
      hasLiftingLog,
      dataSource,
      importedFrom,
      isSignedIn: Boolean(session?.user),
      userName: session?.user?.name,
      messages: await convertToModelMessages(userMessages),
    });

  devLog(`AI model: ${chatModel.id}`);

  const streamReplyFrom = (picked) =>
    streamText({
      model: picked.model,
      instructions: systemMessages,
      messages: modelMessages,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      providerOptions: picked.providerOptions,
      reasoning: picked.reasoning,
      // The lifter only ever sees "An error occurred", so keep the cause in the logs.
      onError: ({ error }) => {
        console.error(
          `AI chat model ${picked.id} failed:`,
          error?.message ?? error,
        );
      },
    }).toUIMessageStream({
      originalMessages: userMessages,
      sendSources: true,
      // The UI never renders reasoning parts, so don't pay to ship them.
      sendReasoning: false,
      // Each reply carries what produced it, so the UI can label it and a
      // thumbs vote can be counted against the right edition and model.
      // A null edition means the baseline prompt answered, which is not voted on.
      messageMetadata: ({ part }) =>
        part.type === "start"
          ? { edition: edition?.id ?? null, model: picked.id }
          : undefined,
    });

  // A picked model that fails before writing anything (its provider is down,
  // or the AI Gateway is out of credit) hands the question to the fallback
  // model, which skips the gateway, so the lifter still gets an answer. The opening chunks are held
  // back until then, because they name the model and must name the one that
  // actually answers.
  const fallbackModel = getFallbackChatModel({
    isSignedIn: Boolean(session?.user),
  });
  const canFallBack =
    Boolean(fallbackModel) && fallbackModel.id !== chatModel.id;

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      let reader = streamReplyFrom(chatModel).getReader();
      let held = canFallBack ? [] : null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        if (!held) {
          writer.write(value);
          continue;
        }

        if (value.type === "error") {
          reader.cancel().catch(() => {});
          reader = streamReplyFrom(fallbackModel).getReader();
          held = null;
          continue;
        }

        held.push(value);
        if (value.type !== "start" && value.type !== "start-step") {
          held.forEach((chunk) => writer.write(chunk));
          held = null;
        }
      }

      held?.forEach((chunk) => writer.write(chunk));
    },
  });

  const response = createUIMessageStreamResponse({
    stream,
  });

  response.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  // no-transform stops the Next server gzipping the stream, which on next dev
  // held every token back until the reply ended.
  res.setHeader("Cache-Control", "no-cache, no-transform");

  appendAiChatQuotaHeaders(res, quota);

  res.status(response.status);

  if (response.body) {
    const { Readable } = require("stream");
    const nodeStream = Readable.fromWeb(response.body);
    nodeStream.pipe(res);
  } else {
    res.end();
  }
}

function validateChatRequest(body) {
  const {
    messages,
    userProvidedMetadata,
    hasLiftingLog,
    model,
    today,
    dataSource,
    importedFrom,
  } = body || {};

  if (!Array.isArray(messages) || messages.length === 0) {
    devLog("WARNING: No messages received from client");
    return { status: 400, error: "No messages provided" };
  }

  if (messages.length > MAX_MESSAGES) {
    return { status: 413, error: "Too many chat messages" };
  }

  if (
    userProvidedMetadata != null &&
    typeof userProvidedMetadata !== "string"
  ) {
    return { status: 400, error: "Invalid chat metadata" };
  }

  if ((userProvidedMetadata?.length ?? 0) > MAX_METADATA_CHARS) {
    return { status: 413, error: "Chat metadata is too large" };
  }

  let totalChars = 0;
  const sanitizedMessages = [];

  for (const message of messages) {
    if (!message || typeof message !== "object") {
      return { status: 400, error: "Invalid chat message" };
    }

    if (!ALLOWED_CLIENT_ROLES.has(message.role)) {
      return { status: 400, error: "Invalid chat message role" };
    }

    const text = getMessageText(message);
    const textLength = text.length;
    if (textLength > MAX_MESSAGE_CHARS) {
      return { status: 413, error: "Chat message is too large" };
    }

    totalChars += textLength;
    if (totalChars > MAX_TOTAL_MESSAGE_CHARS) {
      return { status: 413, error: "Chat request is too large" };
    }

    if (textLength > 0) {
      sanitizedMessages.push({
        id:
          typeof message.id === "string"
            ? message.id.slice(0, 120)
            : `message-${sanitizedMessages.length}`,
        role: message.role,
        parts: [{ type: "text", text }],
      });
    }
  }

  if (sanitizedMessages.length === 0) {
    return { status: 400, error: "No message text provided" };
  }

  return {
    messages: sanitizedMessages,
    userProvidedMetadata: userProvidedMetadata || "",
    hasLiftingLog: hasLiftingLog === true,
    requestedModel: typeof model === "string" ? model : undefined,
    today: readLifterToday(today),
    // Both only choose which next step the coach suggests, so anything
    // unexpected is dropped rather than refused.
    dataSource: DATA_SOURCES.has(dataSource) ? dataSource : null,
    importedFrom:
      typeof importedFrom === "string" &&
      /^[\w .&+()'-]{1,40}$/.test(importedFrom)
        ? importedFrom
        : null,
  };
}

function getMessageText(message) {
  if (typeof message.content === "string") {
    return message.content;
  }

  if (typeof message.text === "string") {
    return message.text;
  }

  if (Array.isArray(message.parts)) {
    return message.parts.reduce((text, part) => {
      if (part?.type === "text" && typeof part.text === "string") {
        return `${text}${part.text}`;
      }
      return text;
    }, "");
  }

  return "";
}
