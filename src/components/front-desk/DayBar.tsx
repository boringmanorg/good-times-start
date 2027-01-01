import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays, type Board } from "@/lib/front-desk/board";

/** Moves through the board's days: back, a date to jump to, forward, and today. */
export function DayBar({
  board,
  day,
  setDay,
  step,
  last,
  unit,
}: {
  board: Board;
  day: string;
  setDay: (d: string) => void;
  step: number;
  /** The latest day that may be chosen. */
  last: string;
  unit: string;
}) {
  const first = board.nights[0] ?? day;
  const go = (d: string) => setDay(d < first ? first : d > last ? last : d);
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="secondary"
        size="icon"
        aria-label={`Earlier ${unit}`}
        disabled={day <= first}
        onClick={() => go(addDays(day, -step))}
      >
        <ChevronLeft className="size-5" />
      </Button>
      <input
        type="date"
        aria-label="Go to a date"
        value={day}
        min={first}
        max={last}
        onChange={(e) => e.target.value && go(e.target.value)}
        className="h-10 rounded-lg border border-input bg-card px-2.5 text-sm font-semibold text-foreground [color-scheme:dark]"
      />
      <Button
        variant="secondary"
        size="icon"
        aria-label={`Later ${unit}`}
        disabled={day >= last}
        onClick={() => go(addDays(day, step))}
      >
        <ChevronRight className="size-5" />
      </Button>
      <Button variant="secondary" disabled={day === board.day} onClick={() => go(board.day)}>
        Today
      </Button>
    </div>
  );
}
