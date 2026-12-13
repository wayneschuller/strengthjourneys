/*
 * Shared Redis client for operational metadata and lightweight app features.
 * It accepts both legacy Vercel KV and current Upstash environment variables.
 */
import { Redis } from "@upstash/redis";

export const kv = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Keep the first increment and expiry atomic. A dropped second request could
// otherwise leave a permanent throttle. Later hits must not extend the window.
// Also used inside the journey and quota scripts to avoid another round trip.
export const incrementWindowLua = `
local function incrementWindow(key, seconds)
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('EXPIRE', key, seconds) end
  return count
end`;

export function incrementWindow(key, seconds) {
  return kv.eval(
    `${incrementWindowLua}\nreturn incrementWindow(KEYS[1], ARGV[1])`,
    [key],
    [seconds],
  );
}
