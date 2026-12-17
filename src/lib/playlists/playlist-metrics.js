import { kv } from "@/lib/kv";

// Server-only. Keep attribution off the public playlist and retain it after
// deletion. Each published ID contributes exactly one field in its UTC day.
export function playlistActor(session, isAdmin) {
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return "anonymous";
  if (email === process.env.FEEDBACK_EMAIL_TO?.trim().toLowerCase())
    return "owner";
  return isAdmin ? "admin" : "signed_in";
}

export async function trackPlaylist(field, publication) {
  const env = process.env.VERCEL_ENV === "production" ? "prod" : "dev";
  const day = new Date(publication?.timestamp ?? Date.now())
    .toISOString()
    .slice(0, 10);
  const key = "sj:metrics:playlists:" + env + ":daily:" + day;
  try {
    if (publication) {
      await kv.hset(key, {
        ["published_playlist:" + publication.id]: {
          submittedAtUtc: new Date(publication.timestamp).toISOString(),
          submitterType: field,
        },
      });
    } else await kv.hincrby(key, field, 1);
  } catch {
    console.warn("Playlist metrics unavailable");
  }
}
