import { useQuery } from "@tanstack/react-query";
import { useStaff } from "@/lib/staff";
import { supabase } from "@/lib/supabase-app";
import { hostelName } from "./board";

const key = (rid: string) => `xtsy-hostel-name:${rid}`;
const kept = (rid: string) => {
  try {
    return window.localStorage.getItem(key(rid)) ?? "";
  } catch {
    return "";
  }
};

/**
 * The name over the hostel's own section (owner, 2 Jan 2027). It comes with the hostel's data and is kept
 * on the device, so the menu reads right at once and offline. "Hostel" until it is first known.
 */
export function useHostelName(on: boolean): string {
  const { user } = useStaff();
  const rid = on ? (user?.restaurantId ?? "") : "";
  const q = useQuery({
    queryKey: ["hostel-name", rid],
    enabled: !!rid,
    staleTime: 12 * 60 * 60_000,
    queryFn: async () => {
      // The table is newer than the generated types.
      const from = supabase.from as unknown as (t: string) => {
        select: (c: string) => {
          eq: (
            c: string,
            v: string,
          ) => { maybeSingle: () => PromiseLike<{ data: { hotel?: string } | null }> };
        };
      };
      const { data } = await from
        .call(supabase, "front_desk_house")
        .select("hotel")
        .eq("restaurant_id", rid)
        .maybeSingle();
      const name = hostelName(data?.hotel ?? "");
      if (!name) return kept(rid);
      try {
        window.localStorage.setItem(key(rid), name);
      } catch {
        /* a device that keeps nothing asks again next time */
      }
      return name;
    },
  });
  return q.data || (rid ? kept(rid) : "") || "Hostel";
}
