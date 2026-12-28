"""The films as 1080 x 1920 Reels and Shorts, with an original music bed: python3 tall.py <film...> [--stills] [--out DIR].

Text and screens keep clear of the areas Instagram and YouTube cover with their own buttons (top 200, bottom 300 px).
"""
import os
import subprocess
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import compose as K  # noqa: E402
import scenes  # noqa: E402
from compose import Card, ease, mix, out_ease  # noqa: E402
from scenes import CREAM, INK, PAPER  # noqa: E402

K.W, K.H = 1080, 1920
K.FRAME = {"computer": (40, 452, 1000, 1110), "tablet": (40, 452, 1000, 1110), "phone": (262, 452, 556, 1112)}
VIEW, FPS = K.VIEW, K.FPS
clamp = lambda v, a, b: max(a, min(b, v))


class Tall(K.Film):
    def opening(self, t):
        c = Card(); k = out_ease(t / .6); c.c.save(); c.c.translate(120, 800 + 60 * (1 - k)); c.c.scale(1.2, 1.2 * .92); scenes.draw(c.c, self.key, self.ac, t); c.c.restore()
        c.box(90, 236, 84 * k, 10, self.ac, 5); u = out_ease((t - .1) / .6); y = c.text(self.d["title"], 90, 360 + 24 * (1 - u), 124, head=True, w=900, lead=.98, a=u)
        v = out_ease((t - .35) / .6); c.text(self.d["line"], 90, y + 92, 52, mix(INK, CREAM, .22), bold=False, w=900, lead=1.3, a=v); return c.rgb()

    def closing(self, t):
        c = Card(self.ac); k = out_ease(t / .5); c.text(self.d["title"], 540, 460, 112, PAPER, head=True, centre=True, w=920, lead=1, a=k)
        for i, chip in enumerate(self.d["chips"]):
            u = out_ease((t - .2 - i * .16) / .45); y = 760 + i * 150 + 20 * (1 - u); c.font(50); w = c.width(chip) + 140; c.box(540 - w / 2, y, w, 112, PAPER, 56, u); x = 540 - w / 2
            c.c.move_to(x + 44, y + 57); c.c.rel_line_to(13, 14); c.c.rel_line_to(26, -30); c.c.set_line_width(9); c.c.set_source_rgba(*scenes.rgb(self.ac, u)); c.c.stroke(); c.text(chip, x + 102, y + 74, 50, INK, a=u)
        u = out_ease((t - .8) / .5); c.text("POS by XTSY", 540, 1350, 84, PAPER, head=True, centre=True, a=u); c.text("posbyxtsy.club", 540, 1424, 50, PAPER, bold=False, centre=True, a=u); return c.rgb()

    def base(self, kind, say):
        key = (kind, say)
        if key not in self.pics:
            c = Card(); c.box(0, 800, 1080, 1120, mix(self.ac, CREAM, .82)); c.font(72); n = len(c.wrap(say, 900)); c.box(60, 344 - (n - 1) * 80 - 62, 12, 76 + (n - 1) * 80, self.ac, 6); c.text(say, 96, 344 - (n - 1) * 80, 72, w=900, lead=80 / 72)
            if kind != "slips":
                x, y, w, h = K.FRAME[kind]; r = 58 if kind == "phone" else 26; c.shadow(x - 14, y - 14, w + 28, h + 28, r); c.box(x - 14, y - 14, w + 28, h + 28, INK, r); c.text("Sample outlet and figures", 540, 1614, 28, mix(INK, CREAM, .36), bold=False, centre=True)
            self.pics[key] = c.rgb()
        return self.pics[key]

    def screen(self, img, kind):
        if img not in self.pics:
            full = cv2.cvtColor(cv2.imread(img), cv2.COLOR_BGR2RGB); w, h = K.FRAME["phone"][2:]; self.pics[img] = (full, cv2.resize(full, (w, h), interpolation=cv2.INTER_AREA) if kind == "phone" else cv2.resize(full, None, fx=.72, fy=.72, interpolation=cv2.INTER_AREA))
        return self.pics[img]

    def crop(self, img, kind, cam):
        full, small = self.screen(img, kind)
        if kind == "phone":
            return small
        w, h = K.FRAME[kind][2:]; vw, _ = VIEW[kind]; f = w * cam[0] / vw; src = small if f / (small.shape[1] / vw) <= 1.02 else full; s = src.shape[1] / vw
        return cv2.warpAffine(src, np.float32([[f / s, 0, w / 2 - cam[1] * f], [0, f / s, h / 2 - cam[2] * f]]), (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def camera(self, kind, focus=None, near=None):
        """Full height of the screen, or closer on a dialog or the bill; it follows the last tap."""
        vw, vh = VIEW[kind]
        if kind == "phone":
            return (1.0, vw / 2, vh / 2)
        w, h = K.FRAME[kind][2:]; f = h / vh; cx, cy = near or (70 + w / f / 2, vh / 2)
        if focus:
            x, y, fw, fh = focus; tall = fh > vh * .72; f = clamp(min(w * .95 / fw, 9 if tall and x > vw / 2 else h * .96 / fh), h / vh, 2.1); cx = x + fw / 2; cy = (near[1] if near else vh * .36) if tall and x > vw / 2 else y + fh / 2
        hw, hh = w / f / 2, h / f / 2; return (f * vw / w, clamp(cx, hw, vw - hw), clamp(cy, hh, vh - hh))

    def shots(self):
        yield 2.9, self.opening
        say, cam, cur, at, fresh = "", None, None, {}, False; steps = self.d["steps"]
        for i, s in enumerate(steps):
            if "say" in s:
                say, fresh = s["say"], True; continue
            if "slips" in s:
                yield s["hold"] + .5, (lambda t, s=s, say=say: self.slips(s["slips"], say, t)); cur = cam = None; fresh = False; continue
            kind, dev = s["kind"], s["dev"]; vw, vh = VIEW[kind]; w, h = K.FRAME[kind][2:]
            if "tap" in s:
                if not cur or cur[1:] != (kind, dev):
                    last = next((q for q in reversed(steps[:i]) if q.get("img") and q["dev"] == dev), None)
                    if not last:
                        continue
                    cur = (last["img"], kind, dev); cam = self.camera(kind, last["focus"], at.get(dev))
                b = tuple(s["tap"]); f = w * cam[0] / vw; hw, hh = w / f / 2, h / f / 2; ok = abs(b[0] - cam[1]) < hw - 24 and abs(b[1] - cam[2]) < hh - 16
                to = cam if ok else (cam[0], cam[1], clamp(b[1], hh, vh - hh)) if abs(b[0] - cam[1]) < hw - 24 else self.camera(kind, None, b); a0 = at.get(dev, (cam[1], cam[2] + 60)); self.taps.append(self.clock + .4)
                yield .55, (lambda t, img=cur[0], kind=kind, c0=cam, c1=to, a0=a0, b=b, say=say: self.app(img, None, kind, c0, c1, t / .38, a0, b, t / .36, max(0, (t - .38) / .32), say)); at[dev] = b; cam = to; continue
            a = at.get(dev); same = cur and cur[1:] == (kind, dev); old = cur[0] if same else None; wide = kind != "phone" and not s["focus"] and s["hold"] >= .9
            if wide:  # too wide for a tall picture: glide across it
                hw = w / (h / vh) / 2; z = h / vh * vw / w; frm = (z, 62 + hw, vh / 2); to = (z, 62 + hw + .7 * (vw - 62 - 2 * hw), vh / 2); d = 2.9
                yield d, (lambda t, img=s["img"], kind=kind, c0=frm, c1=to, say=say, d=d: self.app(img, None, kind, c0, c1, (t - .5) / (d - 1.0), None, None, 1, 0, say))
            else:
                to = cam if same and cam and not s["focus"] else self.camera(kind, s["focus"], a); frm = cam if same and cam else to; d = max(.14, s["hold"]) + (.25 if fresh else 0)
                yield d, (lambda t, img=s["img"], old=old, kind=kind, c0=frm, c1=to, a=a, say=say, d=d: self.app(img, (old, t / .13) if old and d > .2 else None, kind, c0, c1, t / .42, a, a, 1, .47 + t / .3 if a and t < .16 else 0, say))
            fresh = False; cur = (s["img"], kind, dev); cam = to
        yield 2.8, self.closing

    def frames(self):
        self.taps, self.clock = [], 0.0; inner = self.shots; film = self

        def timed():
            for d, p in inner():
                yield d, p; film.clock += d
        self.shots = timed; yield from K.Film.frames(self); self.shots = inner

    def slips(self, slips, say, t):
        c = Card(); c.c.set_source_surface(self.surface(self.base("slips", say))); c.c.paint(); w = 760
        y = 500
        for i, s in enumerate(slips):
            u = out_ease((t - i * .22) / .5); hh = 330 + 84 * len(s["lines"]); c.c.save(); c.c.translate(540, y + 120 * (1 - u)); c.c.rotate((-.02, .018, -.01)[i % 3] * u); c.c.translate(-w / 2, 0)
            if u > .01:
                where = s["where"] if s["where"].lower().startswith(("room", "take")) else f"{'Bed' if self.key == 'hostel' else 'Table'} {s['where']}"
                c.shadow(0, 0, w, hh, 6); c.box(0, 0, w, hh, PAPER, 6, u); c.box(0, 0, w, 110, self.ac, 6, u); c.text(s["station"].upper(), w / 2, 78, 70, PAPER, head=True, centre=True, a=u); c.text(where, 44, 192, 60, a=u); c.text(s["no"], 44, 240, 34, mix(INK, PAPER, .4), bold=False, a=u); c.box(44, 268, w - 88, 3, "#c9c4bb", 0, u)
                for j, (q, name) in enumerate(s["lines"]):
                    tx = f"{q} × {name}"; c.font(46); c.text(tx, 44, 336 + j * 84, min(46, 46 * (w - 88) / c.width(tx)), a=u)
            c.c.restore(); y += hh + 60
        return c.rgb()


class TallOverview(K.Overview):
    def __init__(self):
        make = K.Film; K.Film = Tall
        try:
            super().__init__()
        finally:
            K.Film = make
        self.taps = []

    def opening(self, t):
        c = Card(); u = out_ease(t / .5); c.text("One POS.", 540, 310, 150, head=True, centre=True, a=u); c.text("Eight kinds of outlet.", 540, 430, 104, head=True, centre=True, a=out_ease((t - .15) / .5))
        for i, (f, _) in enumerate(self.films):
            k = out_ease((t - .25 - i * .08) / .5); c.c.save(); c.c.translate(170 + (i % 2) * 380, 500 + (i // 2) * 274 + 60 * (1 - k)); c.c.rectangle(0, 0, 360, 258 * k); c.c.clip(); c.c.scale(.5143, .5143); c.c.translate(0, -230); scenes.draw(c.c, f.key, f.ac, t); c.c.restore()
        return c.rgb()

    def part(self, i, t):
        f, shots = self.films[i]; c = Card(mix(f.ac, CREAM, .84)); u = out_ease(t / .45); c.font(104, True); c.text(f.d["title"], 540, 300, min(104, 104 * 960 / c.width(f.d["title"])), head=True, centre=True, a=u); kind = shots[0]["kind"]
        c.c.save(); c.c.translate(170, 350); c.c.scale(740 / 700, 740 / 700); c.c.rectangle(0, 0, 700, 640); c.c.clip(); scenes.draw(c.c, f.key, f.ac, t + 1); c.c.restore()
        k = min(len(shots) - 1, int(max(0, t - .5) / .62)); s = shots[k]; vw, vh = VIEW[kind]; full = f.screen(s["img"], kind)[0]; r = 46 if kind == "phone" else 22
        w, h = (330, 660) if kind == "phone" else (900, 540); x, y = (640, 850) if kind == "phone" else (90, 960); y = int(y + 70 * (1 - u)); c.shadow(x - 12, y - 12, w + 24, h + 24, r); c.box(x - 12, y - 12, w + 24, h + 24, INK, r)
        for j, chip in enumerate(f.d["chips"] if kind == "phone" else []):
            v = out_ease((t - .3 - j * .14) / .4); scenes.Pen(c.c, 0).disc(100, 1106 + j * 130, 11, f.ac, v); c.text(chip, 130, 1122 + j * 130, 46, w=460, a=v)
        if kind != "phone":
            c.text("  ·  ".join(f.d["chips"][:2]), 540, 1590, 42, centre=True, a=out_ease((t - .4) / .4))
        out = c.rgb(); sc = w / vw
        if kind != "phone" and s["focus"]:
            fx, fy, fw, fh = s["focus"]; sc = clamp(h * .97 / fh, w / vw, 1.3) if fx < vw / 2 else 1.25; cx, cy = fx + fw / 2, fy + (fh / 2 if fx < vw / 2 else 220)
        else:
            cx, cy = vw / 2, vh / 2
        hw, hh = w / sc / 2, h / sc / 2; cx, cy = clamp(cx, hw, vw - hw), clamp(cy, hh, max(hh, vh - hh)); q = full.shape[1] / vw; small = cv2.resize(full, None, fx=sc / q, fy=sc / q, interpolation=cv2.INTER_AREA)
        pic = cv2.warpAffine(small, np.float32([[1, 0, w / 2 - cx * sc], [0, 1, h / 2 - cy * sc]]), (w, h), borderMode=cv2.BORDER_REPLICATE); keep = K.FRAME["phone"]; name = "phone" if kind == "phone" else "_wide"; K.FRAME[name] = (x, y, w, h); f.place(out, pic, name); K.FRAME["phone"] = keep; return out

    def closing(self, t):
        c = Card("#a32444"); u = out_ease(t / .5); c.text("Which one is yours?", 540, 820, 170, PAPER, head=True, centre=True, w=900, lead=1, a=u); v = out_ease((t - .4) / .5); c.text("POS by XTSY", 540, 1180, 84, PAPER, head=True, centre=True, a=v); c.text("posbyxtsy.club", 540, 1254, 50, PAPER, bold=False, centre=True, a=v); return c.rgb()


def music(sec, taps, path, seed=0):
    """An original bed written here (no samples, no rights to clear): soft plucks over four chords, light drums, a click for each tap."""
    sr = 44100; n = int(sec * sr); out = np.zeros((n + sr * 3, 2), np.float32); beat = 60 / 104; rng = np.random.default_rng(7); shift = (0, 2, -2, 3, 5)[seed % 5]
    hz = lambda m: 440 * 2 ** ((m + shift - 69) / 12)

    def put(t, x, g, pan=0.0):
        i = int(t * sr)
        if i < n:
            x = x[:len(out) - i]; out[i:i + len(x), 0] += x * g * (1 - max(0, pan)); out[i:i + len(x), 1] += x * g * (1 + min(0, pan))

    def pluck(m, d=1.1):
        t = np.arange(int(d * sr)) / sr; f = hz(m); return (np.sin(2 * np.pi * f * t) * np.exp(-5 * t) + .32 * np.sin(4 * np.pi * f * t) * np.exp(-9 * t) + .1 * np.sin(8 * np.pi * f * t) * np.exp(-22 * t)) * np.minimum(1, t * 400)

    def pad(m, d):
        t = np.arange(int(d * sr)) / sr; f = hz(m); env = np.minimum(1, t / .5) * np.minimum(1, (d - t) / .5); return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 1.004 * t) + .18 * np.sin(4 * np.pi * f * t)) * env
    t = np.arange(int(.28 * sr)) / sr; kick = np.sin(2 * np.pi * (48 * t + 16 * (1 - np.exp(-t * 34)))) * np.exp(-14 * t); hiss = np.diff(rng.standard_normal(int(.06 * sr) + 1)); hat = hiss * np.exp(-np.arange(len(hiss)) / sr * 90); clap = np.diff(rng.standard_normal(int(.14 * sr) + 1)) * np.exp(-np.arange(int(.14 * sr)) / sr * 34)
    chords = [(48, (60, 64, 67, 71)), (45, (60, 64, 67, 69)), (41, (60, 65, 69, 72)), (43, (59, 62, 67, 74))]; order = (0, 2, 1, 3, 2, 1, 3, 2); bar = 4 * beat
    for b in range(int(sec / bar) + 1):
        root, notes = chords[b % 4]; T = b * bar
        for m in notes[:3]:
            put(T, pad(m, bar + .4), .022)
        for k in (0, 1.5, 2.5):
            put(T + k * beat, pluck(root, .9), .17)
        for k in range(8):
            put(T + k * beat / 2, pluck(notes[order[k]] + (12 if k in (3, 6) and b % 2 else 0)), .105 if k % 2 == 0 else .07, (-.35, .35)[k % 2])
        if b:
            for k in range(4):
                put(T + k * beat, kick, .34 if k % 2 == 0 else .2); put(T + (k + .5) * beat, hat, .05, .3)
            for k in (1, 3):
                put(T + k * beat, clap, .045, -.15)
    c = np.arange(int(.05 * sr)) / sr; click = np.sin(2 * np.pi * 1500 * c) * np.exp(-110 * c)
    for x in taps:
        put(x, click, .13)
    out = out[:n]; out *= np.minimum(1, (n - np.arange(n)) / (1.6 * sr))[:, None]; out = np.tanh(out * 1.5); out *= .7 / np.abs(out).max(); import wave
    with wave.open(path, "wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(sr); f.writeframes((out * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    args = sys.argv[1:]; out = args[args.index("--out") + 1] if "--out" in args else "/tmp/tall"; os.makedirs(out, exist_ok=True); keys = [a for a in args if not a.startswith("--") and a != out]
    names = ["outlets", "cafe", "restaurant", "bakery", "stall", "bar", "hotel", "hostel", "brand", "owner"]
    for key in keys:
        film = TallOverview() if key == "outlets" else Tall(key)
        if "--stills" in args:
            film.taps, film.clock = [], 0; total = 0
            for i, (d, paint) in enumerate(film.shots()):
                total += d; cv2.imwrite(f"{out}/{key}-{i:02d}.jpg", cv2.cvtColor(paint(d - .02), cv2.COLOR_RGB2BGR))
            print(key, f"{total:.1f} s"); continue
        sec = K.encode(f"{out}/{key}-silent.mp4", film.frames()); music(sec, film.taps, f"{out}/{key}.wav", names.index(key))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{out}/{key}-silent.mp4", "-i", f"{out}/{key}.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-af", "loudnorm=I=-15:TP=-1.5:LRA=9", "-ar", "44100", "-shortest", "-movflags", "+faststart", f"{out}/{key}-reel.mp4"], check=True)
        print(key, f"{sec:.1f} s", os.path.getsize(f"{out}/{key}-reel.mp4") // 1024, "KB", flush=True)
