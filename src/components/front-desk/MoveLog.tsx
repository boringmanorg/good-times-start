import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { formatINR } from "@/lib/billing";
import { supabase } from "@/lib/supabase-app";

interface Row {
  id: string;
  guest: string;
  from_room: string;
  to_room: string;
  bill_no: string | null;
  total: number;
  how: "auto" | "chosen" | "joined";
  done_at: string;
}
const HOW = {
  auto: "Moved by itself",
  chosen: "Room chosen at the counter",
  joined: "Added to the bill there",
};

/** The last restaurant bills that followed their guest to another room. */
export function MoveLog({ restaurantId }: { restaurantId: string }) {
  const { data } = useQuery({
    queryKey: ["front-desk-moves", restaurantId],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Row[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("front_desk_moves")
        .select("id, guest, from_room, to_room, bill_no, total, how, done_at")
        .eq("restaurant_id", restaurantId)
        .gte("done_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
        .order("done_at", { ascending: false })
        .limit(20);
      return error ? [] : ((data ?? []) as Row[]);
    },
  });
  if (!data?.length) return null;
  return (
    <section className="mt-5 overflow-hidden rounded-xl border border-border bg-card">
      <h2 className="border-b border-border bg-secondary px-4 py-2.5 text-base font-bold">
        Bills moved with their guests
      </h2>
      <ul className="divide-y divide-border">
        {data.map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm"
          >
            <span className="font-bold">{m.guest}</span>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              Room {m.from_room}
              <ArrowRight className="size-4 text-primary" aria-label="to" />
              Room {m.to_room}
            </span>
            <span className="tabular-nums">
              {m.bill_no ? `${m.bill_no}, ` : ""}
              {formatINR(Number(m.total), 0)}
            </span>
            <span className="ml-auto text-xs text-muted-foreground">
              {HOW[m.how]},{" "}
              {new Date(m.done_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
