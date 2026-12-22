// Nightly database backup (owner, 22 Dec 2026). Called by the pg_cron job `nightly-backup`
// (migration 20261222140000) with the vault key in `x-backup-key`. Saves every public table and
// the sign-in list (no passwords) as gzipped JSON in the private bucket db-backups/<day>/,
// writes manifest.json with row counts, and removes days older than KEEP_DAYS.
// Deployed to the owner's Supabase project (wxwqandzadyzpnfqrimv) with verify_jwt off; the key
// check below is the only way in.
import { createClient } from "jsr:@supabase/supabase-js@2";

const BUCKET = "db-backups";
const KEEP_DAYS = 14;

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function indiaDay(ms: number): string {
  return new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: ok } = await db.rpc("backup_key_ok", { _key: req.headers.get("x-backup-key") ?? "" });
  if (ok !== true) return new Response("forbidden", { status: 403 });

  const started = Date.now();
  const day = indiaDay(started);
  const manifest: { day: string; startedAt: string; tables: Record<string, number>; bytes: number; errors: string[]; pruned: string[] } = {
    day, startedAt: new Date(started).toISOString(), tables: {}, bytes: 0, errors: [], pruned: [],
  };

  const save = async (name: string, rows: unknown) => {
    const body = await gzip(JSON.stringify(rows));
    const { error } = await db.storage.from(BUCKET).upload(`${day}/${name}.json.gz`, body, {
      contentType: "application/gzip", upsert: true,
    });
    if (error) throw new Error(`${name}: ${error.message}`);
    manifest.tables[name] = Array.isArray(rows) ? rows.length : 0;
    manifest.bytes += body.byteLength;
  };

  const { data: tables, error: listError } = await db.rpc("backup_tables");
  if (listError) manifest.errors.push(`list tables: ${listError.message}`);
  for (const table of (tables ?? []) as string[]) {
    try {
      const { data, error } = await db.rpc("backup_table_json", { _table: table });
      if (error) throw new Error(`${table}: ${error.message}`);
      await save(table, data ?? []);
    } catch (e) {
      manifest.errors.push(String((e as Error).message ?? e));
    }
  }
  try {
    const { data, error } = await db.rpc("backup_auth_users");
    if (error) throw new Error(`auth_users: ${error.message}`);
    await save("auth_users", data ?? []);
  } catch (e) {
    manifest.errors.push(String((e as Error).message ?? e));
  }

  // Only prune once today's backup is complete, so a failing night never eats older copies.
  if (!manifest.errors.length) {
    const cutoff = indiaDay(started - KEEP_DAYS * 86400_000);
    const { data: folders } = await db.storage.from(BUCKET).list("", { limit: 1000 });
    for (const f of folders ?? []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.name) || f.name >= cutoff) continue;
      const { data: files } = await db.storage.from(BUCKET).list(f.name, { limit: 1000 });
      const paths = (files ?? []).map((x) => `${f.name}/${x.name}`);
      if (paths.length) await db.storage.from(BUCKET).remove(paths);
      manifest.pruned.push(f.name);
    }
  }

  const summary = { ...manifest, seconds: Math.round((Date.now() - started) / 1000) };
  await db.storage.from(BUCKET).upload(`${day}/manifest.json`, new Blob([JSON.stringify(summary, null, 2)]), {
    contentType: "application/json", upsert: true,
  });
  return new Response(JSON.stringify(summary), {
    status: manifest.errors.length ? 500 : 200,
    headers: { "content-type": "application/json" },
  });
});
