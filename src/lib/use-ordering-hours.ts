import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase-app";
import { asOrderingHours, hoursText, isOrderingOpen, nextOpeningText, type OrderingHours } from "./ordering-hours";

/**
 * The guest page's view of the outlet's QR ordering hours: read once (guest_ordering_hours, hours
 * only) and re-checked against the clock every minute. The cloud refuses orders outside the hours
 * anyway; this only tells the guest before they try. A cloud without the function = always open.
 */
export function useOrderingHours(slug: string): { open: boolean; closedNote: string | null; hoursLine: string } {
  const query = useQuery({
    queryKey: ["ordering-hours", slug],
    queryFn: async (): Promise<OrderingHours | null> => {
      const { data, error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>)("guest_ordering_hours", { _slug: slug });
      if (error || !data || typeof data !== "object") return null;
      return asOrderingHours((data as { hours?: unknown }).hours);
    },
    staleTime: 10 * 60_000,
  });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const hours = query.data ?? null;
  const at = new Date(now);
  return { open: isOrderingOpen(hours, at), closedNote: nextOpeningText(hours, at), hoursLine: hoursText(hours) };
}
