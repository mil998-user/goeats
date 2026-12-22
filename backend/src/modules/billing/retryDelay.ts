// Minutes to wait after each failed attempt: 1, 5, 15, 60 and then every hour for 24 hours.
// Null when there is nothing left to try alone
const FIRST_DELAYS = [1, 5, 15, 60];
const HOURLY_ATTEMPTS = 24;

export function getRetryDelayMinutes(attempts: number): number | null {
  if (attempts <= FIRST_DELAYS.length) return FIRST_DELAYS[attempts - 1];
  return attempts <= FIRST_DELAYS.length + HOURLY_ATTEMPTS ? 60 : null;
}
