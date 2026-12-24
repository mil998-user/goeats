// Keeps an app signed in: the token lives in memory and the key that renews it, in the phone's encrypted storage.
interface Parts {
  read(): Promise<string | null>;
  write(key: string): Promise<void>;
  clear(): Promise<void>;
  // null: the server closed this session. It throws when there is no answer
  renew(key: string): Promise<{ token: string; refreshToken: string } | null>;
}
export type SessionState = "in" | "out" | "offline";

const RENEW_BEFORE_MS = 60_000;

function endsAt(token: string) {
  try {
    return Number(JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp) * 1000 || 0;
  } catch {
    return 0;
  }
}

export function createKeeper({ read, write, clear, renew }: Parts) {
  let token: string | null = null;
  let owner = 0; // Changes when someone signs in or out: an answer that arrives late no longer counts
  let running: Promise<SessionState> | null = null;

  const run = async (): Promise<SessionState> => {
    const mine = owner;
    const key = await read().catch(() => null);
    if (!key) return "out";
    let answer;
    try {
      answer = await renew(key);
    } catch {
      return "offline";
    }
    if (mine !== owner) return token ? "in" : "out";
    if (!answer) {
      token = null;
      await clear().catch(() => {});
      return "out";
    }
    // Saved first: if the app closes here, the next start already has the new key
    await write(answer.refreshToken).catch(() => {});
    if (mine !== owner) {
      if (!token) await clear().catch(() => {});
      return token ? "in" : "out";
    }
    token = answer.token;
    return "in";
  };
  const start = () => (running ??= run().finally(() => (running = null)));

  return {
    start,
    token: () => token,
    // The token to use now; near its end it is renewed first
    async fresh() {
      if (token && endsAt(token) - Date.now() < RENEW_BEFORE_MS) await start();
      return token;
    },
    // The server refused `used`: nothing to do if another request already renewed it
    renewIf: async (used: string): Promise<SessionState> => (token && token !== used ? "in" : start()),
    async save(next: string, key?: string) {
      token = next;
      if (!key) return;
      owner++;
      await write(key);
    },
    async drop() {
      owner++;
      token = null;
      await clear().catch(() => {});
    },
  };
}
