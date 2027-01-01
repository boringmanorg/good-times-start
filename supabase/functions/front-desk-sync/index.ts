// Front Desk live sync (owner, 1 Jan 2027). Three callers, told apart by their header:
// 1. ZimmerStack's webhook, signed: an OTA or website booking was made, changed or cancelled. It is
//    saved at once and every open Front Desk screen shows it through Supabase realtime.
// 2. The pg_cron job `front-desk-sync`, every minute: reads any event the webhook missed, and the free
//    rooms, which also move when somebody books at ZimmerStack's own desk.
// 3. Refresh on the Front Desk, by a signed-in owner, manager or Reception: the same at once, and the
//    full reading (a Claude scheduled task) is started.
// It only ever READS from ZimmerStack. Secrets (Supabase → Edge Functions → Secrets):
// ZIMMERSTACK_CONNECT_KEY (read-only key), ZIMMERSTACK_WEBHOOK_SECRET and CLAUDE_UPDATE_TOKEN (starts that
// one task and nothing else). Each part rests until its secret is there.
// Deploy with verify_jwt off: the signature and the key check below are the only ways in.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ZimmerStack, verifyWebhook } from "npm:@zimmerstack/connect@1.3.2";
import { catchUp, receive, refresh, type Db, type Hotel, type Zs, type ZsEvent } from "./sync.ts";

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
    ask: async (r) =>
      (must(await c.rpc("front_desk_ask", { _restaurant: r })) as string | null) || null,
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

/** Starts the full reading now. Its token can only start that one task. */
const starter = (token: string) => async (routine: string) => {
  const r = await fetch(
    `https://api.anthropic.com/v1/claude_code/routines/${encodeURIComponent(routine)}/fire`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "experimental-cc-routine-2026-04-01",
        "content-type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!r.ok) console.error("full reading not started:", r.status, (await r.text()).slice(0, 300));
  return r.ok;
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST",
};
/** The hotels this person may see: their own sign-in asks, so the table's own rules decide. */
async function hotelsOf(authorization: string, restaurant: unknown): Promise<Hotel[]> {
  const c = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { authorization } },
  });
  const { data } = await c
    .from("front_desk_sync")
    .select("restaurant_id, hotel_id, last_sequence")
    .eq("restaurant_id", String(restaurant));
  return (data ?? []) as Hotel[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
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

  const person = req.headers.get("authorization");
  if (person && !req.headers.has("x-front-desk-key")) {
    const body = (await req.json().catch(() => ({}))) as { restaurant?: string };
    const [hotel] = await hotelsOf(person, body.restaurant);
    if (!hotel) return Response.json({ error: "Not allowed" }, { status: 403, headers: CORS });
    const token = Deno.env.get("CLAUDE_UPDATE_TOKEN");
    const done = await refresh(
      hotel,
      db,
      key ? zimmerstack(key) : null,
      token ? starter(token) : null,
    );
    return Response.json(done, { headers: CORS });
  }

  if (!(await db.keyOk(req.headers.get("x-front-desk-key") ?? "")))
    return new Response("forbidden", { status: 403 });
  if (!key) return Response.json({ connected: false });
  for (const hotel of await db.hotels()) await catchUp(hotel, db, zimmerstack(key));
  return Response.json({ connected: true });
});
