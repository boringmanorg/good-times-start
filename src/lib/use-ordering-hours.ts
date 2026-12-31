import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase-app";
import { asOrderingHours, hoursText, isOrderingOpen, nextOpeningText, type OrderingHours } from "./ordering-hours";
import { asSectionRules, type SectionRules } from "./section-hours";
import { useMinute } from "./use-minute";

const NO_RULES: SectionRules = {};

/**
 * The guest page's view of the outlet's QR ordering hours: read once (guest_ordering_hours, hours
 * only) and re-checked against the clock every minute. The cloud refuses orders outside the hours
 * anyway; this only tells the guest before they try. A cloud without the function = always open.
 */
export function useOrderingHours(slug: string): { open: boolean; closedNote: string | null; hoursLine: string; sections: SectionRules; now: number } {
  const query = useQuery({
    queryKey: ["ordering-hours", slug],
    queryFn: async (): Promise<{ hours: OrderingHours | null; sections: SectionRules } | null> => {
      const { data, error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>)("guest_ordering_hours", { _slug: slug });
      if (error || !data || typeof data !== "object") return null;
      return { hours: asOrderingHours((data as { hours?: unknown }).hours), sections: asSectionRules((data as { sections?: unknown }).sections) };
    },
    // A section closed by hand reaches a guest already reading the menu within two minutes.
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  const now = useMinute();
  const hours = query.data?.hours ?? null;
  const at = new Date(now);
  return { open: isOrderingOpen(hours, at), closedNote: nextOpeningText(hours, at), hoursLine: hoursText(hours), sections: query.data?.sections ?? NO_RULES, now };
}
