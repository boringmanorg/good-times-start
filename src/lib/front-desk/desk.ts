/** Front Desk hours and freshness (owner, 1 Jan 2027). */
export const CHECK_OUT_BY = "10 AM";
export const CHECK_IN_FROM = "11 AM";

/** Minutes since the whole hotel was last read. Lists older than this must not be printed unnoticed. */
export const FRESH_MINUTES = 10;
export const minutesOld = (made: string, now = Date.now()) =>
  Math.max(0, Math.round((now - Date.parse(made)) / 60_000));
