// Joins many requests to reload into one, and never runs two loads of the same screen at once.
export function createRefreshQueue(load: () => Promise<void> | void, waitMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  let stopped = false;

  const run = async () => {
    timer = undefined;
    // What changed during a load may not be in its answer: one more at the end
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await load();
    } catch {
      // The screen keeps what it had; the next notice tries again
    } finally {
      running = false;
      if (again && !stopped) {
        again = false;
        void run();
      }
    }
  };

  return {
    request() {
      // The first one sets the time: with constant notices the screen still moves
      if (!stopped) timer ??= setTimeout(() => void run(), waitMs);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
