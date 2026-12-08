#!/usr/bin/env python3
"""One-time copy of every table from the current database to the restaurant's own Supabase project.

Rows go through public._migration_import (created by the baseline migration), which switches the
guards, audit and version triggers off for the insert so every row arrives exactly as saved.
Nothing is written to the repository and no row is printed.

  python3 scripts/copy-to-own-supabase.py --check     # is the structure there? how many rows each side?
  python3 scripts/copy-to-own-supabase.py --copy      # copy tables (safe to repeat: existing rows are kept)
  python3 scripts/copy-to-own-supabase.py --verify    # compare every row on both sides
  python3 scripts/copy-to-own-supabase.py --reset --copy --verify   # start again when the source changed since the copy
  python3 scripts/copy-to-own-supabase.py --finish    # after the switch: add the sign-up trigger, remove the helpers
  python3 scripts/copy-to-own-supabase.py --local-disposable --copy --verify   # test against 127.0.0.1:55440

Source: the managed PG* connection. Target: EXTERNAL_SUPABASE_URL and EXTERNAL_SUPABASE_SERVICE_ROLE_KEY.
Sign-in accounts are copied separately (they live outside these tables) and must exist first.
"""
import json, os, subprocess, sys, urllib.request, urllib.error

LOCAL = "--local-disposable" in sys.argv
CHUNK_ROWS, CHUNK_BYTES = 400, 1_500_000

def src(sql):
    env = dict(os.environ, PGOPTIONS="-c timezone=UTC")
    r = subprocess.run(["psql", "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], capture_output=True, text=True, env=env)
    if r.returncode: sys.exit("Source read failed: " + r.stderr[:300])
    return [l for l in r.stdout.split("\n") if l]

def local(sql, stdin=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    env.update(PGSSLMODE="disable", PGOPTIONS="-c timezone=UTC")
    r = subprocess.run(["psql", "-X", "-At", "-h", "127.0.0.1", "-p", "55440", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"] + (["-f", "-"] if stdin else ["-c", sql]),
                       input=stdin, capture_output=True, text=True, env=env)
    if r.returncode: sys.exit("Local test database failed: " + r.stderr[:500])
    return [l for l in r.stdout.split("\n") if l]

def api(method, path, body=None, headers=None):
    url, key = os.environ["EXTERNAL_SUPABASE_URL"].rstrip("/"), os.environ["EXTERNAL_SUPABASE_SERVICE_ROLE_KEY"]
    h = {"apikey": key, "Content-Type": "application/json"}
    if not key.startswith("sb_"): h["Authorization"] = "Bearer " + key
    h.update(headers or {})
    req = urllib.request.Request(url + path, data=body.encode() if body is not None else None, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as res: return res.status, res.read().decode(), dict(res.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:400], dict(e.headers)

def tables_in_order():
    rows = src("""select c.relname, coalesce(string_agg(distinct r.relname, ',') filter (where r.relname is not null and r.relname <> c.relname), '')
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      left join pg_constraint k on k.conrelid = c.oid and k.contype = 'f'
      left join pg_class r on r.oid = k.confrelid and r.relnamespace = n.oid
      where n.nspname = 'public' and c.relkind = 'r' group by 1 order by 1""")
    deps = {a: set(filter(None, b.split(","))) for a, b in (l.split("|") for l in rows)}
    order = []
    while deps:
        ready = sorted(t for t, d in deps.items() if not d - set(order))
        if not ready: sys.exit("Tables reference each other in a circle: " + ", ".join(deps))
        order += ready
        for t in ready: del deps[t]
    return order

def source_rows(table):
    return src(f'select to_jsonb(t) from public."{table}" t')

def target_count(table):
    if LOCAL: return int(local(f'select count(*) from public."{table}"')[0])
    status, body, headers = api("GET", f"/rest/v1/{table}?select=*&limit=1", headers={"Prefer": "count=exact", "Range-Unit": "items", "Range": "0-0"})
    if status >= 400: return None
    return int(headers.get("Content-Range", "*/0").split("/")[-1] or 0)

def target_rows(table):
    if LOCAL: return local(f'select to_jsonb(t) from public."{table}" t')
    out, start = [], 0
    while True:
        status, body, _ = api("GET", f"/rest/v1/{table}?select=*", headers={"Range-Unit": "items", "Range": f"{start}-{start + 999}"})
        if status >= 400: sys.exit(f"Could not read {table} back: {status} {body}")
        page = json.loads(body, parse_float=str, parse_int=str)
        out += page; start += 1000
        if len(page) < 1000: return out

def send(table, lines):
    payload = "[" + ",".join(lines) + "]"
    if LOCAL:
        tag = "$mig_rows$"
        return int(local(None, stdin=f"select public._migration_import('{table}', {tag}{payload}{tag}::jsonb);")[0])
    status, body, _ = api("POST", "/rest/v1/rpc/_migration_import", json.dumps({"_table": table})[:-1] + ',"_rows":' + payload + "}")
    if status >= 400: sys.exit(f"Copy of {table} stopped: {status} {body}")
    return int(body)

def canon(rows):
    parsed = [r if isinstance(r, dict) else json.loads(r, parse_float=str, parse_int=str) for r in rows]
    return sorted(json.dumps(r, sort_keys=True) for r in parsed)

def main():
    order = tables_in_order()
    if "--check" in sys.argv:
        for t in order:
            print(f"{t}: here {len(source_rows(t))}, there {target_count(t)}")
    if "--reset" in sys.argv:
        print(local("select public._migration_reset()") if LOCAL else api("POST", "/rest/v1/rpc/_migration_reset", "{}")[:2])
    if "--copy" in sys.argv:
        for t in order:
            lines, done, batch, size = source_rows(t), 0, [], 0
            for line in lines:
                batch.append(line); size += len(line)
                if len(batch) >= CHUNK_ROWS or size >= CHUNK_BYTES:
                    done += send(t, batch); batch, size = [], 0
            if batch: done += send(t, batch)
            print(f"{t}: {len(lines)} rows, {done} added")
    if "--verify" in sys.argv:
        bad = 0
        for t in order:
            a, b = canon(source_rows(t)), canon(target_rows(t))
            same = a == b
            bad += 0 if same else 1
            print(f"{t}: {len(a)} / {len(b)} {'same' if same else 'DIFFERENT'}")
        print("ALL TABLES MATCH" if not bad else f"{bad} table(s) differ")
        sys.exit(1 if bad else 0)
    if "--finish" in sys.argv and not LOCAL:
        print(api("POST", "/rest/v1/rpc/_migration_finish", "{}")[:2])

main()
