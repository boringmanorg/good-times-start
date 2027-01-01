import { placeText, places, type Board, type Stay } from "./board";

/** How a stay looks and reads on the Front Desk screens. */
export const STATE: Record<Stay["state"], { label: string; bar: string }> = {
  in: { label: "Checked in", bar: "bg-primary text-primary-foreground" },
  due: { label: "Booked", bar: "border border-primary/70 bg-primary-tint text-foreground" },
  out: { label: "Checked out", bar: "bg-secondary text-muted-foreground" },
};
export type StayFacts = Pick<
  Stay,
  "guest" | "rooms" | "arrives" | "leaves" | "via" | "state" | "balance"
>;

/** "Room 4, Beds A, B", or how many beds still wait for a number. */
export function roomText(board: Board, rooms: string[]): string {
  const given = rooms.filter((r) => !r.startsWith("?"));
  const waiting = rooms.length - given.length;
  return [
    ...places(board, given).map(placeText),
    ...(waiting
      ? [waiting === 1 ? "1 room or bed to give" : `${waiting} rooms or beds to give`]
      : []),
  ].join("; ");
}
