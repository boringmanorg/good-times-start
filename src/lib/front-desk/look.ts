import { placeText, places, type Board, type Stay } from "./board";

/** How a stay looks and reads on the Front Desk. Colours follow the board staff already know: amber in house, blue to come, grey gone. */
export const STATE: Record<Stay["state"], { label: string; bar: string; dot: string }> = {
  in: {
    label: "In house",
    bar: "border border-[#f5a623] bg-[#4a3410] text-[#ffe2ad] hover:bg-[#5c4115]",
    dot: "bg-[#f5a623]",
  },
  due: {
    label: "To arrive",
    bar: "border border-[#5b8def] bg-[#16264a] text-[#d5e3ff] hover:bg-[#1d315e]",
    dot: "bg-[#5b8def]",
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
