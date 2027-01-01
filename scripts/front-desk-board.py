#!/usr/bin/env python3
"""Packs ZimmerStack reads into the Front Desk board and prints the SQL that saves it.

usage: front-desk-board.py <folder> <restaurant id>
The folder holds the JSON answers of: get_front_desk_day for the first day and every day after it
(any file names), list_rooms, and get_prices_and_rooms_on_sale for the same nights.
Guest data never goes into this repository: keep the folder outside it.
"""
import datetime as dt, glob, hashlib, json, os, re, sys

folder, restaurant = sys.argv[1], sys.argv[2]
assert re.fullmatch(r"[0-9a-f-]{36}", restaurant), "restaurant id"
days, rooms, sale, read_at = {}, None, None, []
for f in sorted(glob.glob(os.path.join(folder, "*"))):
    if os.path.isdir(f): continue
    try: d = json.load(open(f))
    except ValueError: continue
    if not isinstance(d, dict): continue
    if "inHouse" in d and "date" in d: days[d["date"]] = d
    elif "everyRoomByState" in d: rooms = d
    elif "roomTypes" in d and "nights" in d: sale = d
    else: continue
    read_at.append(os.path.getmtime(f))
assert rooms and sale and days, "a read is missing"
nights = sale["nights"]
missing = [n for n in nights if n not in days]
assert not missing, "front desk days missing: " + ", ".join(missing)
assert min(days) == nights[0] and days[nights[0]].get("isToday"), "the first night must be today"

types = []
for t in rooms["roomTypes"]:
    s = next((x for x in sale["roomTypes"] if x["roomTypeId"] == t["roomTypeId"]), {})
    none = [None] * len(nights)
    types.append({"id": t["roomTypeId"], "name": t["roomType"], "sold": t["soldAs"], "rooms": [r[1] for r in t["rows"]],
                  "free": s.get("roomsFreeBeforeAnyTypedNumber") or s.get("roomsLeftToSell") or none, "price": s.get("lowestOpenPrice") or none})
closed = {}
for t in rooms["roomTypes"]:
    for r in t["rows"]:
        m = re.search(r"until (\d{4}-\d{2}-\d{2})", r[6] or "")
        if m and m.group(1) > nights[0]: closed[r[1]] = m.group(1)

CODE = {"checked in": "in", "checked out": "out", "not arrived yet": "due"}
seen, groups = set(), {}
for n in nights:
    for k in ("departures", "arrivals", "inHouse"):
        # a stay with no room yet can't be told apart from its twin, so it is taken once: from its
        # arrivals, or on the first day from the lists of guests who came earlier
        for r in days[n][k]["rows"]:
            x = dict(zip(days[n]["columns"], r))
            if x["stay"] not in CODE:  # a no-show or a cancelled stay holds no bed
                if not re.search(r"no.?show|cancel", x["stay"]): raise SystemExit("new stay status: " + x["stay"])
                continue
            if x["room"]:
                bed = (x["bookingId"], x["room"], x["arrives"])
                if bed in seen: continue
                seen.add(bed)
            elif k != "arrivals" and not (n == nights[0] and x["arrives"] < n): continue
            key = (x["bookingId"], x["guest"], x["arrives"], x["leaves"], CODE[x["stay"]], x["bookedThrough"], x["balanceDue"] or 0)
            groups.setdefault(key, []).append(x["room"] or "?" + x["roomType"])
stays = [[k[0], k[1], sorted(v), *k[2:]] for k, v in sorted(groups.items(), key=lambda g: (g[0][2], g[0][0]))]
now = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30)))
assert str(now.date()) == nights[0], "these reads are not from today"
# the board is as old as its oldest read: a live booking newer than this is added on top of it
made = dt.datetime.fromtimestamp(min(read_at), now.tzinfo)
board = {"v": 1, "hotel": days[nights[0]]["hotel"], "day": nights[0], "made": made.isoformat(timespec="minutes"),
         "nights": nights, "types": types, "closed": closed, "stays": stays}
text = json.dumps(board, ensure_ascii=False, separators=(",", ":"))
assert "$board$" not in text
open("board.json", "w").write(text)
print("select public.front_desk_save('%s', $board$%s$board$, '%s');" % (restaurant, text, hashlib.md5(text.encode()).hexdigest()))
d0 = days[nights[0]]
print("check: %d bookings, %d beds; today %d in, %d out" % (len(stays), sum(len(s[2]) for s in stays), len(d0["arrivals"]["rows"]), len(d0["departures"]["rows"])), file=sys.stderr)
