// Front Desk live sync (owner, 1 Jan 2027). Two callers, told apart by their header:
// 1. ZimmerStack's webhook, signed: an OTA or website booking was made, changed or cancelled. It is
//    saved at once and every open Front Desk screen shows it through Supabase realtime.
// 2. The pg_cron job `front-desk-sync`, every minute: reads any event the webhook missed, and the free
//    rooms, which also move when somebody books at ZimmerStack's own desk.
// It only ever READS from ZimmerStack. Secrets (Supabase → Edge Functions → Secrets):
// ZIMMERSTACK_CONNECT_KEY (read-only key) and ZIMMERSTACK_WEBHOOK_SECRET. Without the key it does nothing.
// Deploy with verify_jwt off: the signature and the key check below are the only ways in.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ZimmerStack, verifyWebhook } from "npm:@zimmerstack/connect@1.3.2";
import { catchUp, receive, type Db, type Hotel, type Zs, type ZsEvent } from "./sync.ts";

const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

function database(): Db {
  const c = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
  return {
    keyOk: async (key) => must(await c.rpc("front_desk_key_ok", { _key: key })) === true,
    hotels: async () =>
      (must(await c.from("front_desk_sync").select("restaurant_id, hotel_id, last_sequence")) ??
        []) as Hotel[],
    take: async (r, rows) =>
      void must(await c.rpc("front_desk_take", { _restaurant: r, _rows: rows })),
    saveFree: async (r, free) =>
      void must(await c.rpc("front_desk_free_save", { _restaurant: r, _free: free })),
    mark: async (r, at) =>
      void must(await c.from("front_desk_sync").update(at).eq("restaurant_id", r)),
  };
}

function zimmerstack(key: string): Zs {
  const zs = new ZimmerStack({ apiKey: key });
  return {
    events: async (_hotel, after) => {
      const p = await zs.events.list({ after, limit: 100 });
      return { items: p.items as unknown as ZsEvent[], more: p.more, nextAfter: p.nextAfter };
    },
    available: async (_hotel, from, to) => (await zs.availability.get({ from, to })).cells,
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Not found", { status: 404 });
  const key = Deno.env.get("ZIMMERSTACK_CONNECT_KEY");
  const db = database();

  if (req.headers.has("webhook-signature")) {
    const secret = Deno.env.get("ZIMMERSTACK_WEBHOOK_SECRET");
    if (!secret) return new Response("not set up", { status: 503 });
    const body = await req.text();
    let event: ZsEvent;
    try {
      event = (await verifyWebhook(body, req.headers, secret)) as unknown as ZsEvent;
    } catch {
      return new Response("bad signature", { status: 400 });
    }
    // A failure here answers 500, and ZimmerStack sends the message again.
    const hotel = await receive(event, db);
    if (hotel && key) {
      // After the answer: the free rooms that go with this booking.
      const rest = catchUp(hotel, db, zimmerstack(key));
      (
        globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }
      ).EdgeRuntime?.waitUntil(rest);
    }
    return new Response(null, { status: 204 });
  }

  if (!(await db.keyOk(req.headers.get("x-front-desk-key") ?? "")))
    return new Response("forbidden", { status: 403 });
  if (!key) return Response.json({ connected: false });
  for (const hotel of await db.hotels()) await catchUp(hotel, db, zimmerstack(key));
  return Response.json({ connected: true });
});
