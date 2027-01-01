import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase-app";
import { parseBoard, type Board } from "./board";

/** The newest board the cloud holds for this outlet (owner, manager and Reception only), or null. */
export function useFrontDeskBoard(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: ["front-desk", restaurantId],
    enabled: !!restaurantId,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Board | null> => {
      const { data, error } = await (
        supabase.from("front_desk_boards" as never) as unknown as {
          select: (c: string) => {
            eq: (
              c: string,
              v: string,
            ) => {
              order: (
                c: string,
                o: { ascending: boolean },
              ) => {
                limit: (n: number) => PromiseLike<{
                  data: { payload: unknown }[] | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        }
      )
        .select("payload")
        .eq("restaurant_id", restaurantId!)
        .order("day", { ascending: false })
        .limit(1);
      if (error) throw new Error(error.message);
      return parseBoard(data?.[0]?.payload);
    },
  });
}
