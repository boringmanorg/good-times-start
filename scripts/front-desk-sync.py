#!/usr/bin/env python3
"""Compares ZimmerStack's answers with what the Front Desk has and prints the SQL for the difference.

usage: front-desk-sync.py <folder> <restaurant id> <stored>
<folder>: JSON answers of get_front_desk_day (today is a must, any other days), list_rooms, and
find_bookings with status "upcoming", and get_booking for the bookings it asks for (check-in and
check-out times), or one file x.times with a line booking|arrives|room|checkedInAt|checkedOutAt|people per room. <stored>: the saved answer of
  select public.front_desk_read('<restaurant id>', current_date - 1, current_date + 400)
or "-" for a first load. Exit 3 names more days to read: read them into the folder and run again.
"read these bookings too" on stderr asks for times: the SQL is good without them, better with them.
Guest data never goes into this repository: keep the folder outside it.
"""
import datetime as dt, glob, hashlib, json, os, re, sys

folder, restaurant, stored = sys.argv[1:4]
assert re.fullmatch(r"[0-9a-f-]{36}", restaurant), "restaurant id"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
today = str(dt.datetime.now(IST).date())
days, rooms, coming, read_at, one = {}, None, None, [], {}
for f in sorted(glob.glob(os.path.join(folder, "*"))):
    if os.path.isdir(f): continue
    if f.endswith(".times"):  # booking|arrives|room|checkedInAt|checkedOutAt|people, as get_booking says them
        for line in filter(None, map(str.strip, open(f))):
            b, a, r, i, o, *n = (x.strip() for x in line.split("|"))
            n = n[0] if n else ""
            at = r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30)?"
            assert b.isdigit() and re.fullmatch(at, i) and re.fullmatch(r"\d{0,2}", n) and re.fullmatch(at, o) and (not i or abs((dt.date.fromisoformat(i[:10]) - dt.date.fromisoformat(a)).days) <= 1), "not a time: " + line
            one.setdefault(int(b), []).append({"room": r, "arrives": a, "checkedInAt": i or None, "checkedOutAt": o or None, "adults": int(n or 0)})
        continue
    try: d = json.load(open(f))
    except ValueError: continue
    if not isinstance(d, dict): continue
    if "inHouse" in d and "date" in d:
        days[d["date"]] = d
        if d["date"] == today: read_at.append(os.path.getmtime(f))
    elif "everyRoomByState" in d: rooms = d
    elif "bookings" in d and "count" in d: coming = d
    elif "bookingId" in d and isinstance(d.get("rooms"), list): one[d["bookingId"]] = d["rooms"]
assert rooms and coming, "list_rooms or the upcoming bookings are missing"
assert days.get(today, {}).get("isToday"), "today's front desk is missing"

CODE = {"checked in": "in", "checked out": "out", "not arrived yet": "due"}
VIA = {"the desk": "Reception", "the hotel's booking page": "Website"}
have = {}  # (booking, arrives, room) -> (guest, leaves, state, via, balance)
for day, d in days.items():
    assert all(d[k]["count"] == len(d[k]["rows"]) for k in ("arrivals", "departures", "inHouse")), "a list was cut: " + day
    waiting, seen = {}, set()
    for k in ("arrivals", "departures", "inHouse"):
        for i, r in enumerate(d[k]["rows"]):
            x = dict(zip(d["columns"], r))
            if x["stay"] not in CODE:  # a no-show or a cancelled stay holds no bed
                if not re.search(r"no.?show|cancel", x["stay"]): raise SystemExit("new stay status: " + x["stay"])
                continue
            room = x["room"]
            if not room:  # twins with no bed yet are told apart by counting them within one list
                w = (k, x["bookingId"], x["arrives"], x["roomType"])
                waiting[w] = waiting.get(w, 0) + 1
                room = "?%s#%d" % (x["roomType"], waiting[w])
            v = (x["guest"], x["leaves"], CODE[x["stay"]], VIA.get(x["bookedThrough"], x["bookedThrough"]), x["balanceDue"] or 0)
            key = (x["bookingId"], x["arrives"], room)
            # today's answer is the newest word on anybody it names
            if key not in have or day == today: have[key] = v

old, house, had, heads = {}, {}, {}, {}
if stored != "-":
    t = json.load(open(stored))
    t = t.get("result", t) if isinstance(t, dict) else t
    if isinstance(t, str): t = json.loads(t[t.index("[{"):t.rindex("}]") + 2])
    t = t[0]["front_desk_read"] if isinstance(t, list) else t
    t = json.loads(t) if isinstance(t, str) else t
    house = t["house"] or {}
    for b, g, rs, a, l, s, v, bal, *at in t["stays"]:
        for r in rs:
            old[(b, a, r)] = (g, l, s, v, float(bal))
            had[(b, a, r)] = tuple(at[:2]) if len(at) > 1 else (None, None)
            heads[(b, a, r)] = (at[2] or {}).get(r) if len(at) > 2 else None

# A day's answer names every stay that touches it, so a stored one it leaves out is gone.
drop = []
for (b, a, r), v in old.items():
    if (b, a, r) in have: continue
    for day in days:
        late = day == today and a < today and v[2] == "due"  # not arrived since yesterday: today's lists leave it out
        if a <= day <= v[1] and not late: drop.append([b, a, r]); break

known = {k: v for k, v in {**old, **have}.items() if [k[0], k[1], k[2]] not in drop}
span = {}
for (b, a, r), v in known.items():
    s = span.setdefault(b, [a, v[1], float(v[4]), 0]); s[3] += 1; s[0] = min(s[0], a); s[1] = max(s[1], v[1]); s[2] = float(v[4])
col = coming["columns"]; more = set(); listed = set()
for r in coming["bookings"]:
    x = dict(zip(col, r)); listed.add(x["bookingId"])
    s = span.get(x["bookingId"])
    if s and s[:2] == [x["arrives"], x["leaves"]] and abs(s[2] - max(0, x["total"] - x["paid"])) <= 1 and s[3] == x["rooms"]: continue
    # new or changed: its first day, its last, then (a booking in several parts) every day between
    n = (dt.date.fromisoformat(x["leaves"]) - dt.date.fromisoformat(x["arrives"])).days
    each = [str(dt.date.fromisoformat(x["arrives"]) + dt.timedelta(i)) for i in (0, n, *range(1, n))]
    unread = [d for d in each if d not in days]
    if unread: more.update(unread if all(d in days for d in each[:2]) else [d for d in each[:2] if d in unread])
if more: print("read these days too:", " ".join(sorted(more))); sys.exit(3)
if coming["count"] == len(coming["bookings"]) < 50:  # the whole list: a stored booking missing from it was cancelled
    for (b, a, r), v in old.items():
        if b not in listed and v[2] == "due" and span.get(b, [a])[0] > today and [b, a, r] not in drop: drop.append([b, a, r])

groups = {}
for (b, a, r), v in have.items():
    if [b, a, r] in drop: continue
    o = old.get((b, a, r))
    if o and (o[0], o[1], o[2], o[3], float(o[4])) == (v[0], v[1], v[2], v[3], float(v[4])): continue
    groups.setdefault((b, v[0], a, v[1], v[2], v[3], v[4]), []).append(r)
put = [[k[0], k[1], sorted(rs), *k[2:]] for k, rs in sorted(groups.items(), key=lambda g: (g[0][2], g[0][0]))]
# The day's check-ins and check-outs whose time isn't known yet.
times, want = [], set()
for (b, a, r), v in have.items():
    if [b, a, r] in drop or r.startswith("?"): continue
    was = old.get((b, a, r))
    i, o = had.get((b, a, r), (None, None))
    if v[2] == "due" or (was and was[2] == "due"): i = None
    if v[2] != "out" or (was and was[2] != "out"): o = None
    if not ((a == today and v[2] != "due" and not i) or (v[1] == today and v[2] == "out" and not o)): continue
    if b not in one: want.add(b); continue
    for x in one[b]:
        if x.get("room") == r and x.get("arrives") == a and (x.get("checkedInAt") or x.get("checkedOutAt")):
            times.append([b, a, r, x.get("checkedInAt"), x.get("checkedOutAt")])
# How many people are in each private room; a bed is one guest and needs no asking.
private = {r[1] for t in rooms["roomTypes"] if t["soldAs"] == "room" for r in t["rows"]}
people = []
for (b, a, r), v in have.items():
    if [b, a, r] in drop or r not in private: continue
    n = next((x.get("adults", 0) + (x.get("children") or 0) for x in one.get(b, []) if x.get("room") == r and x.get("arrives") == a), 0)
    if n and n != heads.get((b, a, r)): people.append([b, a, r, n])
    elif not n and not heads.get((b, a, r)) and b not in one: want.add(b)
types = [{"id": t["roomTypeId"], "name": t["roomType"], "sold": t["soldAs"], "rooms": [r[1] for r in t["rows"]]} for t in rooms["roomTypes"]]
closed, states = {}, {}
for t in rooms["roomTypes"]:
    for r in t["rows"]:
        m = re.search(r"until (\d{4}-\d{2}-\d{2})", r[6] or "")
        if m and m.group(1) > today: closed[r[1]] = m.group(1)
        if r[2] not in ("vacant and ready", "occupied"): states[r[1]] = r[2]
body = {"v": 3, "read": dt.datetime.fromtimestamp(min(read_at), IST).isoformat(timespec="seconds"), "hotel": rooms["hotel"],
        "types": types, "closed": closed, "states": states, "put": put, "drop": drop, "times": sorted(times), "people": sorted(people)}
text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
assert "$fd$" not in text
print("select public.front_desk_put('%s', $fd$%s$fd$, '%s');" % (restaurant, text, hashlib.md5(text.encode()).hexdigest()))
print("check: %d changed, %d gone" % (len(put), len(drop)), file=sys.stderr)
if want: print("read these bookings too (get_booking; one line per room in a .times file as bookingId|arrives|room|checkedInAt|checkedOutAt|adults plus children), then run again:", " ".join(map(str, sorted(want)[:40])), file=sys.stderr)
