/**
 * The chat models a lifter can pick in the AI assistant, as plain data.
 *
 * Both sides read this list: the page renders the model switcher from it, and
 * lib/ai/models.js builds the provider model for a requested ID only if it is
 * listed here, so a client cannot ask for an unlisted (pricier) model. It has
 * no imports on purpose, so the page never bundles provider SDKs.
 *
 * Prefer low latency. Models that require reasoning use a low effort
 * setting to keep answers quick. Benchmarks on the
 * Sep 26 2026 prompt edition, median of five questions, full answer time and
 * cost per 1,000 answers: grok-4.20 4.7s $4.00, gpt-6-luna 3.6s $0.31,
 * gpt-5.6-luna 3.9s $0.81, gpt-6-sol 4.3s $6.06. grok-4.7 was left out: it
 * always reasons (15.7s, $12.67).
 *
 * Claude Haiku 5.5 is the default since Oct 26 2026. On the 2026-10-26c
 * edition (which asks for depth matched to the question), five general
 * questions, medians: haiku-5.5 0.9s first word, 2.7s full, 174 words,
 * $0.68 per 1,000 answers; gpt-6-luna 1.0s, 3.3s, 91 words, $0.10 with its
 * prompt cached and $0.39 without. Haiku's longer answers were the more
 * useful: asked for a 4-week plan, Luna only asked questions, Haiku asked
 * the same and laid out the plan's shape. Anthropic prompt caching was left
 * off: its cache lasts 5 minutes, and at our traffic most requests would pay
 * the cache-write premium for nothing. GPT-6 Luna was the default before,
 * and is now the fallback (FALLBACK_CHAT_MODEL_ID). The switcher marks the default as "Recommended", so changing
 * it here moves the badge. The menu lists providers in catalog order, so
 * Anthropic comes first.
 *
 * Blurbs describe how a model answers, never how recent it is: "newest"
 * goes stale the day another model ships.
 *
 * Under the blurb the switcher shows two plain facts. `openWeights` says
 * whether anyone can download and run the model (DeepSeek publishes its
 * weights on Hugging Face; the rest are closed). `cost` is what an answer
 * costs the site to produce, in broad bands from the benchmarks above: under
 * $1 per 1,000 answers is low, $1 to $10 is mid, above that is the highest.
 *
 * Every entry is served through the Vercel AI Gateway (`gatewayId`) on one
 * shared key, so no provider needs a key or billing account of its own. The
 * OpenAI and xAI models moved there on Dec 29 2026, for zero data retention.
 * Claude Sonnet 5.5 and DeepSeek V4 Flash arrived this way on Oct 2 2026.
 * Benchmarked that day on five general questions with no lifting data,
 * median first word, full answer and cost per 1,000 answers: gpt-6-luna
 * 1.6s 3.0s $0.36, gpt-6-sol 1.2s 4.9s $7.41, claude-sonnet-5.5 2.0s 7.3s
 * $15.60. Claude costs twice GPT-6 Sol at the same list price because it
 * counts more input tokens for the same prompt and writes answers about
 * three times as long.
 * deepseek-v4-flash-0731 is the cheapest model here at $0.27, but the
 * slowest and least steady: 1.4-2.1s to the first word and 5.9-11.8s for a
 * full answer across two rounds, from a single gateway provider.
 * deepseek-v4.1-flash was quicker (1.1s, 2.9-7.2s) at $1.01-1.39 and was
 * offered briefly, then dropped: two DeepSeek entries confused the menu.
 * The plain deepseek-v4-flash was never offered: $0.50 and no quicker.
 *
 * Oct 26 2026: Claude Haiku 5.5 joined for everyone, and DeepSeek V4.1 Flash
 * 1017 replaced V4 Flash 0731. Smoke test, one short coaching question with
 * reasoning off, first word and full answer over two runs: haiku-5.5 0.9-1.6s
 * 2.7-3.8s, v4.1-flash-1017 0.8-2.1s 2.2-3.6s, v4-flash-0731 1.6-2.3s
 * 5.7-6.0s. Both list at about GPT-6 Luna's price, so an estimated $0.30-0.80
 * per 1,000 answers on the live prompt (not yet benchmarked on it). The 1017
 * build doubles its price in two weekday windows, 01:00-04:00 and
 * 06:00-10:00 UTC, which stays low cost.
 * gpt-6.1-sol was tried as an upgrade for gpt-6-sol and held back: it cannot
 * turn reasoning off, and on "low" took 1.3-6.4s to the first word and
 * 7.0-11.6s in full, against 0.7-1.3s and 3.6-4.6s.
 *
 * Dec 17 2026: Muse Ember 1.1 (Meta) joined for everyone. It cannot turn
 * reasoning off, so its entry sets `reasoning` to its lowest level; entries
 * without one run on "none". The hidden reasoning is billed as output and
 * counts against the answer's token cap.
 * On the 2026-12-09b edition with a synthetic log it passed 21 of 22 eval
 * cases to Haiku's 17, and both passed all 12 under-18 runs. Answers took
 * 1.0-4.6s in full. Weak spots: a muddled 12-week program and one garbled
 * phrase, so it is an option and not the default.
 *
 * `access` gates a model: "everyone", or "signed-in", which doubles as a
 * sign-in nudge in the switcher. The server enforces it (lib/ai/models.js);
 * the page only uses it to show the lock. A future supporter level would be
 * a third value here plus a server-side check of who is asking.
 */

export const DEFAULT_CHAT_MODEL_ID = "claude-haiku-5.5";

// Answers when the picked model fails before writing anything. From another
// provider than the default, so one provider's outage doesn't stop both. A
// gateway outage or an empty gateway balance stops every model.
export const FALLBACK_CHAT_MODEL_ID = "gpt-6-luna";

/**
 * @type {{ id: string, label: string, provider: "xai"|"openai"|"anthropic"|"deepseek"|"meta", blurb: string, openWeights: boolean, cost: string, access: "everyone"|"signed-in", gatewayId: string, reasoning?: string }[]}
 */
export const CHAT_MODELS = [
  {
    id: "claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    provider: "anthropic",
    gatewayId: "anthropic/claude-haiku-5.5",
    blurb: "Quick, well-organized answers",
    openWeights: false,
    cost: "Low cost",
    access: "everyone",
  },
  {
    id: "claude-sonnet-5.6",
    label: "Claude Sonnet 5.6",
    provider: "anthropic",
    gatewayId: "anthropic/claude-sonnet-5.6",
    // The lowest effort Gateway offers; asked for none, it still reasons.
    reasoning: "low",
    blurb: "The newest Sonnet, thinks before it answers",
    openWeights: false,
    cost: "Highest cost",
    access: "signed-in",
  },
  {
    id: "claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    provider: "anthropic",
    gatewayId: "anthropic/claude-sonnet-5.5",
    blurb: "The most thorough answers, laid out step by step",
    openWeights: false,
    cost: "Highest cost",
    access: "signed-in",
  },
  {
    id: "gpt-6-luna",
    label: "GPT-6 Luna",
    provider: "openai",
    gatewayId: "openai/gpt-6-luna",
    blurb: "The quickest full answers, short and precise",
    openWeights: false,
    cost: "Low cost",
    access: "everyone",
  },
  {
    id: "gpt-5.6-luna",
    label: "GPT-5.6 Luna",
    provider: "openai",
    gatewayId: "openai/gpt-5.6-luna",
    blurb: "A balance of detail and length",
    openWeights: false,
    cost: "Low cost",
    access: "signed-in",
  },
  {
    id: "gpt-6-sol",
    label: "GPT-6 Sol",
    provider: "openai",
    gatewayId: "openai/gpt-6-sol",
    blurb: "OpenAI's larger model, concise and careful",
    openWeights: false,
    cost: "Mid cost",
    access: "signed-in",
  },
  {
    id: "grok-4.20-non-reasoning",
    label: "Grok 4.20",
    provider: "xai",
    gatewayId: "xai/grok-4.20-non-reasoning",
    // Never reasons, and warns if told not to.
    reasoning: "provider-default",
    blurb: "Quickest to start, with detailed answers",
    openWeights: false,
    cost: "Mid cost",
    access: "everyone",
  },
  {
    id: "deepseek-v4.1-flash-1017",
    label: "DeepSeek V4.1 Flash",
    provider: "deepseek",
    gatewayId: "deepseek/deepseek-v4.1-flash-1017",
    blurb: "Quick, conversational answers",
    openWeights: true,
    cost: "Low cost",
    access: "everyone",
  },
  {
    id: "muse-ember-1.1",
    label: "Muse Ember 1.1",
    provider: "meta",
    gatewayId: "meta/muse-ember-1.1",
    reasoning: "minimal",
    blurb: "Thinks briefly first, then answers quickly",
    openWeights: false,
    cost: "Low cost",
    access: "everyone",
  },
];

export const PROVIDER_NAMES = {
  xai: "xAI",
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  meta: "Meta",
};

/**
 * @param {{ access: string }} model A catalog entry.
 * @param {boolean} isSignedIn
 */
export function canUseChatModel(model, isSignedIn) {
  return model.access === "everyone" || isSignedIn;
}

// Retired catalog IDs and the model that took their place, so a lifter's
// remembered pick carries over instead of falling back to the default.
const REPLACED_CHAT_MODEL_IDS = {
  "deepseek-v4-flash-0731": "deepseek-v4.1-flash-1017",
};

/**
 * @param {string} id A catalog ID, possibly a retired one.
 * @returns {string} The ID to use now.
 */
export function resolveChatModelId(id) {
  return REPLACED_CHAT_MODEL_IDS[id] ?? id;
}

/**
 * @param {string} id
 */
export function findChatModel(id) {
  return CHAT_MODELS.find((model) => model.id === id) || null;
}
