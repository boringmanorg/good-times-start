import { placeText, places, type Board, type Stay } from "./board";

/** How a stay looks and reads on the Front Desk. Colours follow the board staff already know: ink and gold in house, blue to come, sand gone. */
export const STATE: Record<Stay["state"], { label: string; bar: string; dot: string }> = {
  in: {
    label: "Occupied",
    bar: "border border-[#14151f] bg-[#14151f] text-[#f3dda0] hover:bg-[#262939]",
    dot: "bg-[#14151f]",
  },
  due: {
    label: "To arrive",
    bar: "border border-[#24507a] bg-[#24507a] text-white hover:bg-[#2f6496]",
    dot: "bg-[#24507a]",
  },
  out: {
    label: "Checked out",
    bar: "border border-border bg-secondary text-muted-foreground hover:bg-border",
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
