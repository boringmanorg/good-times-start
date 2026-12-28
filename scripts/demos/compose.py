"""Turns the recorded steps (record.mjs) into the films: python3 compose.py <film...> [--stills] [--out DIR].

1600 x 1000 at 30 fps, silent, made to loop. A film is: an opening scene, beats of the real app with a large
caption, and a closing card. --stills writes a few full-size frames to look at before encoding.
"""
import json
import math
import os
import subprocess
import sys

import cairocffi as cairo
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import scenes  # noqa: E402
from scenes import CREAM, INK, PAPER, mix, rgb  # noqa: E402

W, H, FPS = 1600, 1000, 30
SRC = os.environ.get("DEMO_OUT", "/tmp/demos")
VIEW = {"computer": (1280, 800), "tablet": (1024, 720), "phone": (390, 780)}
FRAME = {"computer": (152, 152, 1296, 810), "tablet": (228, 160, 1144, 804), "phone": (1040, 62, 438, 876)}
ease = lambda x: (lambda u: u * u * (3 - 2 * u))(min(1.0, max(0.0, x)))
out_ease = lambda x: 1 - (1 - min(1.0, max(0.0, x))) ** 3


class Card:
    """A cairo drawing that hands back an RGB picture."""
    def __init__(self, bg=CREAM):
        self.s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); self.c = cairo.Context(self.s); self.c.set_source_rgba(*rgb(bg)); self.c.paint()

    def font(self, size, head=False, bold=True):
        self.c.select_font_face("Staatliches" if head else "Inter", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL if head or not bold else cairo.FONT_WEIGHT_BOLD); self.c.set_font_size(size)

    def width(self, t):
        return self.c.text_extents(t)[4]

    def wrap(self, t, w):
        lines, cur = [], ""
        for word in t.split():
            if cur and self.width(f"{cur} {word}") > w:
                lines.append(cur); cur = word
            else:
                cur = f"{cur} {word}".strip()
        return lines + [cur]

    def text(self, t, x, y, size, col=INK, head=False, bold=True, w=None, lead=1.1, a=1.0, centre=False):
        self.font(size, head, bold); lines = self.wrap(t, w) if w else [t]
        for i, l in enumerate(lines):
            self.c.move_to(x - (self.width(l) / 2 if centre else 0), y + i * size * lead); self.c.set_source_rgba(*rgb(col, a)); self.c.show_text(l)
        return y + (len(lines) - 1) * size * lead

    def box(self, x, y, w, h, col, r=0, a=1.0):
        scenes.Pen(self.c, 0).rect(x, y, w, h, col, r, a)

    def shadow(self, x, y, w, h, r):
        for i in range(14, 0, -1):
            self.box(x - i * 2, y - i * 2 + 14, w + i * 4, h + i * 4, INK, r + i * 2, 0.011)

    def rgb(self):
        self.s.flush(); a = np.frombuffer(self.s.get_data(), np.uint8).reshape(H, W, 4); return cv2.cvtColor(a, cv2.COLOR_BGRA2RGB)


class Film:
    def __init__(self, key):
        d = json.load(open(f"{SRC}/{key}/steps.json")); self.key, self.d, self.ac = key, d, d["accent"]; self.pics = {}

    # ---- cards
    def opening(self, t):
        c = Card(); k = out_ease(t / .6); c.c.save(); c.c.translate(812 + 60 * (1 - k), 100); scenes.draw(c.c, self.key, self.ac, t); c.c.restore()
        c.box(90, 214, 84 * k, 10, self.ac, 5); u = out_ease((t - .1) / .6)
        y = c.text(self.d["title"], 90, 340 + 24 * (1 - u), 112, head=True, w=660, lead=.98, a=u); v = out_ease((t - .35) / .6)
        c.text(self.d["line"], 90, y + 86 + 18 * (1 - v), 44, mix(INK, CREAM, .22), bold=False, w=640, lead=1.32, a=v); self.mark(c, v); return c.rgb()

    def mark(self, c, a=1.0):
        c.text("POS BY XTSY", 90, 890, 34, self.ac if self.key == "stall" else "#a32444", head=True, a=a)

    def closing(self, t):
        c = Card(self.ac); k = out_ease(t / .5); c.text(self.d["title"], 800, 250, 92, PAPER, head=True, centre=True, w=1300, a=k); y = 330
        for i, chip in enumerate(self.d["chips"]):
            u = out_ease((t - .2 - i * .16) / .45); yy = y + i * 128 + 20 * (1 - u); c.font(46); w = c.width(chip) + 130; c.box(800 - w / 2, yy, w, 100, PAPER, 50, u)
            c.c.move_to(800 - w / 2 + 42, yy + 51); c.c.rel_line_to(12, 13); c.c.rel_line_to(24, -28); c.c.set_line_width(8); c.c.set_line_cap(cairo.LINE_CAP_ROUND); c.c.set_source_rgba(*rgb(self.ac, u)); c.c.stroke()
            c.text(chip, 800 - w / 2 + 96, yy + 66, 46, INK, a=u)
        u = out_ease((t - .8) / .5); c.text(f"Suits the {self.d['plan']} plan  ·  posbyxtsy.club", 800, 850, 42, PAPER, bold=False, centre=True, a=u); return c.rgb()

    def base(self, kind, say):
        """Everything behind the screen of a beat: caption, device body, small print."""
        k = (kind, say)
        if k in self.pics:
            return self.pics[k]
        c = Card(); note = mix(INK, CREAM, .42)
        if kind == "phone":
            x, y, w, h = FRAME["phone"]; c.box(860, 0, 740, H, mix(self.ac, CREAM, .84)); c.box(90, 150, 84, 10, self.ac, 5); c.text(say, 90, 262, 92, w=720, lead=1.12)
            c.shadow(x - 16, y - 16, w + 32, h + 32, 58); c.box(x - 16, y - 16, w + 32, h + 32, INK, 58); self.mark(c); c.text("Sample outlet and figures", 330, 888, 24, note, bold=False)
        elif kind == "slips":
            c = Card(mix(self.ac, CREAM, .84)); c.box(152, 52, 10, 64, self.ac, 5); c.text(say, 186, 105, 58)
        else:
            x, y, w, h = FRAME[kind]; c.box(0, 420, W, H - 420, mix(self.ac, CREAM, .84)); c.box(x, 46, 10, 64, self.ac, 5); c.font(60); size = min(60, 60 * (w - 40) / c.width(say)); c.text(say, x + 34, 100, size)
            c.text("Sample outlet and figures", x, 994, 20, note, bold=False); c.shadow(x - 12, y - 12, w + 24, h + 24, 24); c.box(x - 12, y - 12, w + 24, h + 24, INK, 24)
        self.pics[k] = c.rgb(); return self.pics[k]

    # ---- the app's screens
    def screen(self, img, kind):
        if img not in self.pics:
            full = cv2.cvtColor(cv2.imread(img), cv2.COLOR_BGR2RGB); w, h = FRAME[kind][2:]; self.pics[img] = (full, cv2.resize(full, (round(w * 1.25), round(h * 1.25)), interpolation=cv2.INTER_AREA), cv2.resize(full, (w, h), interpolation=cv2.INTER_AREA))
        return self.pics[img]

    def crop(self, img, kind, cam):
        full, mid, one = self.screen(img, kind); w, h = FRAME[kind][2:]; z, cx, cy = cam
        if z < 1.002:
            return one
        src = mid if z < 1.25 else full; vw, vh = VIEW[kind]; s = src.shape[1] / vw; f = w * z / vw / s
        m = np.float32([[f, 0, w / 2 - cx * s * f], [0, f, h / 2 - cy * s * f]]); return cv2.warpAffine(src, m, (w, h), flags=cv2.INTER_LINEAR if f > .75 else cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)

    def camera(self, kind, focus, near=None):
        vw, vh = VIEW[kind]
        if kind == "phone" or not focus:
            return (1.0, vw / 2, vh / 2)
        x, y, w, h = focus; z = min(1.72, max(1.0, .9 * vh / h if h < vh * .8 else 1.5)); z = min(z, vw * .95 / w)
        hw, hh = vw / z / 2, vh / z / 2; cy = y + h / 2 if h < vh * .8 else (near or vh * .36)
        return (z, min(vw - hw, max(hw, x + w / 2)), min(vh - hh, max(hh, cy)))

    def place(self, frame, pic, kind):
        x, y, w, h = FRAME[kind]; r = 42 if kind == "phone" else 12; roi = frame[y:y + h, x:x + w]; key = ("corner", r)
        if key not in self.pics:
            s = cairo.ImageSurface(cairo.FORMAT_A8, 64, 64); c = cairo.Context(s); c.arc(r, r, r, 0, 7); c.fill(); s.flush(); self.pics[key] = np.frombuffer(s.get_data(), np.uint8).reshape(64, s.get_stride())[:r, :r].copy()
        m = self.pics[key]; keep = [(slice(0, r), slice(0, r), m), (slice(0, r), slice(w - r, w), m[:, ::-1]), (slice(h - r, h), slice(0, r), m[::-1]), (slice(h - r, h), slice(w - r, w), m[::-1, ::-1])]
        ink = np.array([round(v * 255) for v in rgb(INK)[:3]], np.float32); pic = pic.copy()
        for ys, xs, a in keep:
            k = (a.astype(np.float32) / 255)[..., None]; pic[ys, xs] = (pic[ys, xs] * k + ink * (1 - k)).astype(np.uint8)
        roi[:] = pic

    def pointer(self, frame, kind, cam, at, press):
        x0, y0, w, h = FRAME[kind]; vw, _ = VIEW[kind]; f = w * cam[0] / vw; x = x0 + w / 2 + (at[0] - cam[1]) * f; y = y0 + h / 2 + (at[1] - cam[2]) * f
        if not (x0 <= x <= x0 + w and y0 <= y <= y0 + h):
            return
        P = 90; X, Y = int(x) - P, int(y) - P; ax, ay = max(0, X), max(0, Y); bx, by = min(W, X + 2 * P), min(H, Y + 2 * P)
        s = cairo.ImageSurface(cairo.FORMAT_ARGB32, 2 * P, 2 * P); c = cairo.Context(s); px, py = x - X, y - Y; pen = scenes.Pen(c, 0)
        if press > 0:
            pen.disc(px, py, 18 + 44 * press, self.ac, .42 * (1 - press))
        if kind == "computer":
            c.translate(px, py); q = 1.5 - .15 * math.sin(math.pi * min(1, press * 2)); c.scale(q, q); pts = [(0, 0), (0, 25), (6, 19.5), (10.5, 29.5), (15, 27.5), (10.6, 18), (18.5, 17.4)]; c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.close_path()
            c.set_source_rgb(1, 1, 1); c.set_line_width(3.4); c.set_line_join(cairo.LINE_JOIN_ROUND); c.stroke_preserve(); c.set_source_rgba(*rgb(INK)); c.fill()
        else:
            pen.disc(px, py, 25, INK, .3); pen.disc(px, py, 19, "#ffffff", .8)
        s.flush(); a = np.frombuffer(s.get_data(), np.uint8).reshape(2 * P, 2 * P, 4)[ay - Y:by - Y, ax - X:bx - X]; roi = frame[ay:by, ax:bx]; k = 255 - a[..., 3:4].astype(np.uint16)
        roi[:] = (roi * k // 255 + a[..., 2::-1]).clip(0, 255).astype(np.uint8)

    def slips(self, slips, say, t):
        c = Card(); c.c.set_source_surface(self.surface(self.base("slips", say))); c.c.paint(); n = len(slips); w = 520 if n < 3 else 430; gap = 70; x0 = (W - n * w - (n - 1) * gap) / 2
        for i, s in enumerate(slips):
            u = out_ease((t - i * .22) / .5); hh = 330 + 74 * len(s["lines"]); x = x0 + i * (w + gap); y = 216 + 120 * (1 - u); c.c.save(); c.c.translate(x + w / 2, y); c.c.rotate((-.018, .016, -.01)[i % 3] * u); c.c.translate(-w / 2, 0)
            if u > 0.01:
                c.shadow(0, 0, w, hh, 6); c.box(0, 0, w, hh, PAPER, 6, u); c.box(0, 0, w, 96, self.ac, 6, u); c.text(s["station"].upper(), w / 2, 68, 58, PAPER, head=True, centre=True, a=u)
                where = s["where"] if s["where"].lower().startswith(("room", "take")) else f"Table {s['where']}" if self.key != "hostel" else f"Bed {s['where']}"
                c.text(where, 36, 166, 50, INK, a=u); c.text(s["no"], 36, 212, 30, mix(INK, PAPER, .4), bold=False, a=u); c.c.set_dash([10, 8]); c.c.move_to(36, 240); c.c.line_to(w - 36, 240); c.c.set_line_width(3); c.c.set_source_rgba(*rgb("#c9c4bb", u)); c.c.stroke(); c.c.set_dash([])
                for j, (q, name) in enumerate(s["lines"]):
                    c.font(38); tx = f"{q} × {name}"; size = min(38, 38 * (w - 72) / c.width(tx)); c.text(tx, 36, 308 + j * 74, size, INK, a=u)
            c.c.restore()
        return c.rgb()

    def surface(self, pic):
        b = cv2.cvtColor(pic, cv2.COLOR_RGB2BGRA); self._keep = b; return cairo.ImageSurface.create_for_data(bytearray(b.tobytes()), cairo.FORMAT_RGB24, W, H)

    # ---- putting it in order
    def shots(self):
        """Yield (seconds, painter) for the whole film."""
        yield 3.2, self.opening
        say, cam, cur, prev, at = "", None, None, None, {}
        steps = self.d["steps"]; new_beat = False
        for i, s in enumerate(steps):
            if "say" in s:
                say = s["say"]; new_beat = True; continue
            if "slips" in s:
                yield s["hold"] + .5, (lambda t, s=s, say=say: self.slips(s["slips"], say, t)); cur = None; cam = None; new_beat = False; continue
            kind = s["kind"]
            if "tap" in s:
                if not cur or cur[1] != kind or cur[2] != s["dev"]:  # show this device's last screen before touching it
                    last = next((q for q in reversed(steps[:i]) if q.get("img") and q["dev"] == s["dev"]), None)
                    if not last:
                        continue
                    cur = (last["img"], kind, s["dev"]); cam = self.camera(kind, last["focus"])
                z, cx, cy = cam; vw, vh = VIEW[kind]; bx, by = s["tap"]; inside = abs(bx - cx) < vw / z / 2 - 20 and abs(by - cy) < vh / z / 2 - 14; side = abs(bx - cx) < vw / z / 2 - 20; pan = (z, cx, min(vh - vh / z / 2, max(vh / z / 2, by))); to = cam if inside else pan if side else self.camera(kind, None)
                a0 = at.get(s["dev"], (vw * .55, vh * .62)); img = cur[0]
                yield .5, (lambda t, img=img, kind=kind, c0=cam, c1=to, a0=a0, a1=(bx, by), say=say: self.app(img, None, kind, c0, c1, t / .36, a0, a1, t / .34, max(0, (t - .36) / .3), say))
                at[s["dev"]] = (bx, by); cam = to; prev = cur; continue
            a = at.get(s["dev"]); to = self.camera(kind, s["focus"], a and a[1]); same = cur and cur[1] == kind and cur[2] == s["dev"]; frm = cam if same and cam else to; old = cur[0] if same else None
            d = max(.12, s["hold"]) + (.25 if new_beat else 0); new_beat = False
            yield d, (lambda t, img=s["img"], old=old, kind=kind, c0=frm, c1=to, a=a, say=say, d=d: self.app(img, (old, t / .13) if old and d > .2 else None, kind, c0, c1, t / .42, a, a, 1, .47 + t / .3 if a and t < .16 else 0, say))
            cur = (s["img"], kind, s["dev"]); cam = to
        yield 3.0, self.closing

    def app(self, img, fade, kind, c0, c1, ct, a0, a1, at, press, say):
        k = ease(ct); cam = tuple(p + (q - p) * k for p, q in zip(c0, c1)); frame = self.base(kind, say).copy(); pic = self.crop(img, kind, cam)
        if fade and fade[1] < 1:
            pic = cv2.addWeighted(pic, ease(fade[1]), self.crop(fade[0], kind, cam), 1 - ease(fade[1]), 0)
        self.place(frame, pic, kind)
        if a1:
            u = ease(at); self.pointer(frame, kind, cam, (a0[0] + (a1[0] - a0[0]) * u, a0[1] + (a1[1] - a0[1]) * u), min(1, press))
        return frame

    def frames(self):
        """Every frame, with a short dissolve wherever the layout changes."""
        last = None; tag = None; carry = 0.0
        for d, paint in self.shots():
            n = round((d + carry) * FPS); carry = d + carry - n / FPS; name = self.layout(paint); mixn = 7 if tag is not None and name != tag else 0; tag = name; hold = last
            for i in range(n):
                f = paint(i / FPS)
                if i < mixn and hold is not None:
                    f = cv2.addWeighted(f, ease((i + 1) / (mixn + 1)), hold, 1 - ease((i + 1) / (mixn + 1)), 0)
                last = f; yield f

    def layout(self, paint):
        v = paint.__defaults__ or (); return tuple(x for x in v if isinstance(x, str) and not x.endswith(".jpg")) or getattr(paint, "__name__", "")


class Overview:
    """One POS, eight kinds of outlet: each one's scene beside its own screen."""
    HERO = [("cafe", "Size, milk"), ("restaurant", "The counter sees"), ("bakery", "Weight,"), ("stall", "The total adds"), ("bar", "Split by"), ("hotel", "No app"), ("hostel", "Ask for UPI"), ("brand", "Every outlet")]

    def __init__(self):
        self.films = []
        for key, say in self.HERO:
            f = Film(key); steps = f.d["steps"]; i = next(i for i, s in enumerate(steps) if s.get("say", "").startswith(say)); shots = []
            for s in steps[i + 1:]:
                if "say" in s:
                    break
                if s.get("img") and s["hold"] >= .35:
                    shots.append(s)
            self.films.append((f, shots[:3] if key == "hotel" else shots[:1] if key == "hostel" else shots[1:2] if key == "stall" else shots[-1:] if key in ("brand", "bar") else shots[-3:]))

    def opening(self, t):
        c = Card(); u = out_ease(t / .5); c.text("One POS. Eight kinds of outlet.", 800, 168, 112, head=True, centre=True, a=u)
        for i, (f, _) in enumerate(self.films):
            k = out_ease((t - .25 - i * .09) / .5); c.c.save(); c.c.translate(214 + (i % 4) * 296, 236 + (i // 4) * 356 + 60 * (1 - k)); c.c.scale(.405, .405); c.c.rectangle(-4, -4, 708, 808 * k); c.c.clip(); scenes.draw(c.c, f.key, f.ac, t); c.c.restore()
        return c.rgb()

    def part(self, i, t):
        f, shots = self.films[i]; c = Card(mix(f.ac, CREAM, .84)); u = out_ease(t / .45); c.box(60, 52, 10, 70, f.ac, 5); c.text(f.d["title"], 92, 118, 92, head=True, a=u)
        c.c.save(); c.c.translate(60, 176); c.c.scale(.95, .95); scenes.draw(c.c, f.key, f.ac, t + 1); c.c.restore(); kind = shots[0]["kind"]
        w, h = {"computer": (780, 488), "tablet": (760, 534), "phone": (350, 700)}[kind]; x = {"computer": 768, "tablet": 780, "phone": 800}[kind] + 50 * (1 - u); y = 206 if kind == "phone" else 190
        r = 46 if kind == "phone" else 20; c.shadow(x - 12, y - 12, w + 24, h + 24, r); c.box(x - 12, y - 12, w + 24, h + 24, INK, r); tx, ty, gap, sz = (1230, 330, 150, 44) if kind == "phone" else (780, 790, 66, 44)
        for j, chip in enumerate(f.d["chips"]):
            v = out_ease((t - .3 - j * .14) / .4); yy = ty + j * gap; scenes.Pen(c.c, 0).disc(tx, yy - 14, 9, f.ac, v); c.text(chip, tx + 28, yy, sz, INK, w=330 if kind == "phone" else None, a=v)
        out = c.rgb(); k = min(len(shots) - 1, int(max(0, t - .5) / .62)); s = shots[k]; vw, vh = VIEW[kind]; full = f.screen(s["img"], kind)[0]
        z, cx, cy = f.camera(kind, s["focus"], None); q = 1 if kind == "phone" else z; sc = w * q / vw / (full.shape[1] / vw); m = np.float32([[sc, 0, w / 2 - cx * w * q / vw], [0, sc, h / 2 - cy * w * q / vw]])
        small = cv2.warpAffine(full, m, (w, h), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE) if sc > .6 else cv2.warpAffine(cv2.resize(full, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA), np.float32([[1, 0, m[0, 2]], [0, 1, m[1, 2]]]), (w, h), borderMode=cv2.BORDER_REPLICATE)
        FRAME["_" + kind] = (int(x), int(y), w, h); f.place(out, small, "_" + kind) if kind != "phone" else self.phone(f, out, small, int(x), int(y), w, h); return out

    def phone(self, f, out, pic, x, y, w, h):
        keep = FRAME["phone"]; FRAME["phone"] = (x, y, w, h); f.place(out, pic, "phone"); FRAME["phone"] = keep

    def closing(self, t):
        c = Card("#a32444"); u = out_ease(t / .5); c.text("Which one is yours?", 800, 470, 150, PAPER, head=True, centre=True, a=u); c.text("posbyxtsy.club", 800, 590, 56, PAPER, bold=False, centre=True, a=out_ease((t - .4) / .5)); return c.rgb()

    def shots(self):
        yield 2.9, self.opening
        for i in range(8):
            yield 2.6, (lambda t, i=i, n=f"part {i}": self.part(i, t))
        yield 2.4, self.closing

    frames = Film.frames
    layout = Film.layout


def encode(path, frames):
    tmp = path[:-4] + ".part.mp4"
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-crf", "25", "-preset", "medium", "-tune", "animation", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", tmp], stdin=subprocess.PIPE)
    n = 0
    for f in frames:
        p.stdin.write(f.tobytes()); n += 1
    p.stdin.close()
    if p.wait() == 0:
        os.replace(tmp, path)
    return n / FPS


if __name__ == "__main__":
    args = sys.argv[1:]; out = args[args.index("--out") + 1] if "--out" in args else "/tmp/films"; os.makedirs(out, exist_ok=True); keys = [a for a in args if not a.startswith("--") and a != out]
    for key in keys:
        film = Overview() if key == "outlets" else Film(key)
        if "--stills" in args:
            total = 0
            for i, (d, paint) in enumerate(film.shots()):
                total += d
                cv2.imwrite(f"{out}/{key}-{i:02d}.jpg", cv2.cvtColor(paint(d - .02), cv2.COLOR_RGB2BGR))
            print(key, f"{total:.1f} s"); continue
        print(key, f"{encode(f'{out}/{key}.mp4', film.frames()):.1f} s", os.path.getsize(f"{out}/{key}.mp4") // 1024, "KB", flush=True)
