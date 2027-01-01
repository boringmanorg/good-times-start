/** What Refresh did, in the desk's words (owner, 1 Jan 2027). Pure; tested in refresh.test.ts. */
export interface Refreshed {
  live: "done" | "off" | "failed";
  full: "started" | "recent" | "off" | "failed";
}
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  });

export function refreshSays(
  r: Refreshed | null | undefined,
  made: string,
): { tone: "success" | "info" | "error"; text: string } {
  const from = made ? ` Showing ZimmerStack as of ${clock(made)}.` : "";
  if (!r) return { tone: "error", text: `ZimmerStack couldn't be reached. Try again.${from}` };
  const direct = r.live === "done" ? "Online bookings and cancellations are up to date. " : "";
  if (r.full === "started")
    return { tone: "info", text: `${direct}Reading everything from ZimmerStack, about a minute.` };
  if (r.full === "recent")
    return { tone: "info", text: `${direct}A full reading has just been done or is on its way.` };
  if (r.live === "failed" || r.full === "failed")
    return {
      tone: "error",
      text: `${direct}ZimmerStack couldn't be read in full. Try again.${from}`,
    };
  return direct
    ? { tone: "success", text: `${direct}Desk bookings come with the hourly update.` }
    : { tone: "info", text: `Refresh isn't connected to ZimmerStack yet.${from}` };
}
