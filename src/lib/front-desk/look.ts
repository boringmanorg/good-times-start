import { placeText, places, type Board, type Stay } from "./board";

/** How a stay looks and reads on the Front Desk. Colours follow the board staff already know: amber in house, blue to come, grey gone. */
export const STATE: Record<Stay["state"], { label: string; bar: string; dot: string }> = {
  in: {
    label: "Occupied",
    bar: "border-2 border-[#b36b00] bg-[#f5a623] text-[#2e1d00] hover:bg-[#ffb43a]",
    dot: "bg-[#f5a623]",
  },
  due: {
    label: "To arrive",
    bar: "border-2 border-[#234aa8] bg-[#2f5fd0] text-white hover:bg-[#3a6ce0]",
    dot: "bg-[#2f5fd0]",
  },
  out: {
    label: "Checked out",
    bar: "border border-border bg-secondary text-muted-foreground hover:bg-raised",
    dot: "bg-muted-foreground",
  },
};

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
