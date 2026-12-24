// The public list is the same for every visitor and changes rarely, so it is kept for a few seconds
// instead of asking the database on every visit. PUBLIC_LIST_CACHE_SECONDS=0 turns it off.
// A change announced to the screens drops it: whoever asks again must find the change.
const CACHE_MS = Math.max(0, Number(process.env.PUBLIC_LIST_CACHE_SECONDS ?? 30)) * 1000 || 0;
let kept: { expiresAt: number; restaurants: unknown[] } | null = null;
let version = 0;

export const publicListVersion = () => version;
export const readPublicList = () => (kept && kept.expiresAt > Date.now() ? kept.restaurants : null);

// `asOf`: the version when the reading started. If something changed meanwhile, the answer is already old
export function keepPublicList(restaurants: unknown[], asOf: number) {
  if (CACHE_MS > 0 && asOf === version) kept = { expiresAt: Date.now() + CACHE_MS, restaurants };
}

export function dropPublicList() {
  version++;
  kept = null;
}
