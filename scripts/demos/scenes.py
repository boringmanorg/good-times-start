"""The opening picture of each kind of outlet: flat drawings, 700 x 800, that move a little. t is seconds."""
import math
import cairocffi as cairo

INK, CREAM, PAPER = "#1f2230", "#faf7f2", "#ffffff"
SKIN = ["#8d5a3b", "#c68a5e", "#a8714a", "#6f452c"]
W, H = 700, 800


def rgb(h, a=1.0):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (a,)


def mix(a, b, k):
    x, y = rgb(a), rgb(b)
    return "#" + "".join(f"{round((p * (1 - k) + q * k) * 255):02x}" for p, q in zip(x[:3], y[:3]))


class Pen:
    def __init__(self, c, t):
        self.c, self.t = c, t

    def fill(self, col, a=1.0):
        self.c.set_source_rgba(*rgb(col, a)); self.c.fill()

    def rect(self, x, y, w, h, col, r=0, a=1.0):
        c = self.c; r = min(r, w / 2, h / 2)
        if r <= 0:
            c.rectangle(x, y, w, h)
        else:
            c.new_sub_path(); c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
            c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi); c.close_path()
        self.fill(col, a)

    def disc(self, x, y, r, col, a=1.0):
        self.c.new_sub_path(); self.c.arc(x, y, r, 0, 2 * math.pi); self.fill(col, a)

    def oval(self, x, y, rx, ry, col, a=1.0):
        c = self.c; c.save(); c.translate(x, y); c.scale(rx, ry); c.new_sub_path(); c.arc(0, 0, 1, 0, 2 * math.pi); c.restore(); self.fill(col, a)

    def poly(self, pts, col, a=1.0):
        self.c.move_to(*pts[0]); [self.c.line_to(*p) for p in pts[1:]]; self.c.close_path(); self.fill(col, a)

    def line(self, pts, col, w=4, a=1.0):
        c = self.c; c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.set_line_width(w); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND); c.set_source_rgba(*rgb(col, a)); c.stroke()

    def dome(self, x, y, r, col, a=1.0):
        self.c.new_sub_path(); self.c.arc(x, y, r, math.pi, 0); self.c.close_path(); self.fill(col, a)

    def glow(self, x, y, r, col, a):
        g = cairo.RadialGradient(x, y, 0, x, y, r); g.add_color_stop_rgba(0, *rgb(col, a)); g.add_color_stop_rgba(1, *rgb(col, 0))
        self.c.set_source(g); self.c.new_sub_path(); self.c.arc(x, y, r, 0, 2 * math.pi); self.c.fill()

    def steam(self, x, y, h=70, col="#ffffff", a=0.6):
        c = self.c
        for k in (-1, 0, 1):
            for i in range(14):
                u = i / 14; v = (i + 1) / 14; wob = lambda q: x + k * 13 + 8 * math.sin(q * 6 + self.t * 2.4 + k)
                c.move_to(wob(u), y - u * h); c.line_to(wob(v), y - v * h); c.set_line_width(5); c.set_line_cap(cairo.LINE_CAP_ROUND)
                c.set_source_rgba(*rgb(col, a * math.sin(math.pi * u))); c.stroke()

    def person(self, x, y, top, skin=0, hair="#2a1d18", s=1.0, bun=False, arm=None, hold=None, legs=True, bob=0.0, apron=None):
        """Standing figure; (x, y) is the floor between the feet. arm is where the near hand reaches."""
        c = self.c; c.save(); c.translate(x, y + bob * math.sin(self.t * 2 + x)); c.scale(s, s); sk = SKIN[skin]
        if legs:
            self.rect(-24, -120, 21, 120, INK, 9); self.rect(3, -120, 21, 120, INK, 9)
        self.rect(-38, -262, 76, 160, top, 30)
        if apron:
            self.rect(-26, -214, 52, 116, apron, 8)
        self.rect(-10, -284, 20, 34, sk, 8); self.disc(0, -308, 31, sk)
        c.new_sub_path(); c.arc(0, -312, 33, math.pi * 0.98, math.pi * 2.02); c.close_path(); self.fill(hair)
        if bun:
            self.disc(0, -350, 14, hair)
        if arm:
            ax, ay = arm; self.line([(26, -240), ((26 + ax) / 2 + 8, (-240 + ay) / 2 + 26), (ax, ay)], mix(top, INK, 0.16), 21); self.disc(ax, ay, 11, sk)
            if hold == "phone":
                self.rect(ax - 11, ay - 34, 24, 42, INK, 5); self.rect(ax - 8, ay - 30, 18, 33, CREAM, 2)
            if hold == "cup":
                self.poly([(ax - 13, ay - 34), (ax + 13, ay - 34), (ax + 9, ay + 4), (ax - 9, ay + 4)], PAPER)
        c.restore()

    def till(self, x, y, accent, s=1.0, tablet=False):
        """A counter screen standing on (x, y), showing dish tiles and a bill."""
        c = self.c; c.save(); c.translate(x, y); c.scale(s, s)
        self.poly([(-34, 0), (34, 0), (20, -26), (-20, -26)], "#3a3f52"); self.rect(-88, -142, 176, 120, INK, 10); self.rect(-80, -134, 160, 104, CREAM, 4)
        for i in range(6):
            lit = int(self.t * 2.2) % 6 == i
            self.rect(-74 + (i % 3) * 32, -126 + (i // 3) * 32, 27, 27, accent if lit else mix(accent, CREAM, 0.72), 5)
        self.rect(28, -126, 46, 88, PAPER, 4)
        for i in range(4):
            self.rect(33, -118 + i * 13, 36 if i % 2 else 28, 5, "#c9c4bb", 2)
        self.rect(33, -56, 36, 13, accent, 4); c.restore()

    def lamp(self, x, y, col, r=34, light=True):
        self.line([(x, 0), (x, y)], INK, 3)
        if light:
            self.glow(x, y + 16, 150, "#ffd98a", 0.42 + 0.03 * math.sin(self.t * 1.7 + x))
        self.dome(x, y + 16, r, col); self.disc(x, y + 18, 8, "#ffe9b8")

    def plant(self, x, y, s=1.0):
        c = self.c; c.save(); c.translate(x, y); c.scale(s, s)
        for k, a in enumerate((-0.75, -0.35, 0.05, 0.42, 0.8)):
            c.save(); c.rotate(a + 0.03 * math.sin(self.t * 1.3 + k)); self.oval(0, -84, 14, 48, "#3f6b4b" if k % 2 else "#4f7f58"); c.restore()
        self.poly([(-26, -44), (26, -44), (19, 0), (-19, 0)], "#b5653f"); c.restore()

    def qr(self, x, y, s):
        self.rect(x, y, s, s, PAPER, s * 0.12); u = s / 9
        for i in range(7):
            for j in range(7):
                corner = (i < 2 or i > 4) and (j < 2 or j > 4) and not (i > 4 and j > 4)
                if corner or (i * 7 + j * 11 + i * j * 5) % 5 in (0, 3):
                    self.rect(x + u + i * u, y + u + j * u, u + .4, u + .4, INK)


def cafe(p, ac):
    p.rect(0, 0, W, H, "#efe2d2"); p.rect(0, 640, W, 160, "#d8c1a6")
    p.rect(60, 90, 270, 170, INK, 12)
    for i in range(4):
        p.rect(84, 116 + i * 33, 130 - i * 14, 9, "#efe2d2", 4, .85); p.rect(268, 116 + i * 33, 36, 9, "#e9b97c", 4)
    for x in (410, 520, 630):
        p.lamp(x, 130, ac)
    for i in range(5):
        p.rect(70 + i * 50, 316, 32, 34, [ac, PAPER, "#c99263", PAPER, ac][i], 6)
    p.rect(50, 350, 290, 10, "#8c6a4b", 4)
    p.person(250, 690, "#f7efe4", 1, legs=False, apron=ac, arm=(70, -196), bob=2)
    p.rect(20, 480, 400, 250, ac, 14); p.rect(10, 462, 420, 28, "#5e3b22", 8)
    for i in range(7):
        p.rect(44 + i * 54, 510, 6, 196, "#ffffff", 3, .13)
    p.rect(42, 352, 148, 110, "#cfd3da", 12); p.rect(42, 352, 148, 26, "#8f96a5", 12); p.disc(74, 402, 9, ac); p.disc(104, 402, 9, INK); p.rect(130, 398, 14, 22, INK, 3); p.rect(120, 440, 34, 22, PAPER, 5); p.steam(137, 432, 66)
    p.till(350, 462, ac, .72)
    p.person(500, 760, "#2f6f6b", 0, bun=True, arm=(-62, -200), bob=2); p.person(596, 768, "#d9902f", 2, arm=(34, -186), hold="phone", bob=2); p.person(680, 776, "#7a4e86", 3, bob=2, hair="#120e0c")


def restaurant(p, ac):
    p.rect(0, 0, W, H, "#f3e3cf"); p.rect(0, 560, W, 240, "#d9b48c")
    p.rect(60, 210, 170, 210, "#b9d3cf", 85); p.rect(60, 320, 170, 100, "#b9d3cf"); p.line([(145, 212), (145, 420)], PAPER, 6); p.line([(60, 330), (230, 330)], PAPER, 6)
    for x in (145, 355, 565):
        p.lamp(x, 120, ac, 42)
    p.plant(640, 560, 1.15)

    def table(x, y, s, a, b):
        c = p.c; c.save(); c.translate(x, y); c.scale(s, s)
        p.person(-112, 74, a[0], a[1], legs=False, arm=(66, -120), bun=a[2], bob=1.5); p.person(112, 74, b[0], b[1], legs=False, bun=b[2], bob=1.5)
        p.rect(-8, -30, 16, 118, INK); p.oval(0, 92, 54, 11, INK); p.oval(0, -46, 150, 32, "#fffaf2"); p.oval(0, -38, 150, 32, "#fffaf2")
        p.oval(-54, -54, 34, 12, ac); p.oval(-54, -57, 26, 8, "#e9b04a"); p.oval(46, -52, 38, 13, "#cfd3da"); p.oval(46, -55, 28, 8, "#b8402f"); p.steam(46, -62, 56); p.rect(-4, -86, 16, 32, "#e5edf0", 4); c.restore()
    table(180, 600, .92, ("#9c3f52", 1, True), ("#35566e", 3, False))
    table(520, 690, .98, ("#4e7a51", 0, False), ("#c98a2b", 2, True))
    p.person(352, 640, PAPER, 2, arm=(58, -204), hold="phone", apron=INK, s=1.02, bob=2)
    for i in range(3):
        k = (p.t * .7 + i / 3) % 1; p.disc(420 + 210 * k, 400 - 170 * k - 40 * math.sin(k * 3.1), 6, ac, math.sin(math.pi * k))
    p.rect(604, 170, 78, 96, PAPER, 8); [p.rect(616, 186 + i * 17, 54 - i * 8, 7, ac if i == 0 else "#c9c4bb", 3) for i in range(4)]


def bakery(p, ac):
    p.rect(0, 0, W, H, "#f8e3ea"); p.rect(0, 650, W, 150, "#eac3cf")
    for i in range(9):
        p.c.new_sub_path(); p.c.arc(i * 88 - 2, 92, 44, 0, math.pi); p.c.close_path(); p.fill(ac if i % 2 else PAPER)
    [p.rect(i * 88 - 46, 0, 88, 94, ac) for i in range(1, 9, 2)]; [p.rect(i * 88 - 46, 0, 88, 94, PAPER) for i in range(0, 9, 2)]
    for y in (236, 330):
        p.rect(60, y, 330, 12, "#b98a63", 4)
        for i in range(5):
            p.oval(96 + i * 64, y - 14, 26, 16, "#c9833f" if (i + y) % 2 else "#dca35c"); p.line([(84 + i * 64, y - 20), (92 + i * 64, y - 10)], "#f3d3a4", 3)
    p.person(520, 660, PAPER, 1, legs=False, bun=True, apron=ac, arm=(-70, -190), bob=2)

    def cake(x, y, w, tiers, base, top):
        for i in range(tiers):
            ww = w - i * w * .3; yy = y - (i + 1) * 44; p.rect(x - ww / 2, yy, ww, 46, base, 8); p.rect(x - ww / 2, yy, ww, 14, top, 7)
            for k in range(int(ww // 18)):
                p.disc(x - ww / 2 + 10 + k * 18, yy + 14, 7, top)
        p.disc(x, y - tiers * 44 - 7, 8, "#c8202f")
    p.rect(30, 420, 640, 310, PAPER, 18); p.rect(46, 436, 608, 200, "#fdf3f6", 10); p.rect(30, 650, 640, 80, ac, 12); p.rect(46, 536, 608, 7, "#e2c4cd")
    cake(120, 536, 120, 1, "#5b3425", "#7c4a34"); cake(290, 536, 116, 1, "#fff6e6", "#f3a6bd"); cake(460, 536, 116, 1, "#a62a3a", PAPER); cake(600, 536, 84, 1, "#ffe9b0", "#f2b632")
    cake(180, 636, 170, 1, "#fff6e6", "#8fc0b5"); cake(400, 636, 150, 1, "#5b3425", "#f3a6bd"); cake(576, 636, 120, 1, "#ffe9b0", PAPER)
    p.c.save(); p.c.translate(120, 420); cake(0, 0, 150, 3, "#fff6e6", "#f3a6bd"); p.c.restore()
    p.till(390, 420, ac, .8); p.poly([(60, 430), (120, 430), (270, 640), (210, 640)], PAPER, .28)


def stall(p, ac):
    p.rect(0, 0, W, H, "#2a2b45"); p.disc(590, 120, 44, "#f6e7c0"); p.disc(572, 108, 40, "#2a2b45")
    for i, (x, h) in enumerate([(0, 250), (90, 330), (200, 220), (300, 300), (430, 240), (540, 340), (640, 260)]):
        p.rect(x, 620 - h, 108, h, "#363757" if i % 2 else "#30314f")
        for k in range(8):
            if (k * 7 + i * 3) % 4 < 2:
                p.rect(x + 16 + (k % 3) * 28, 640 - h + (k // 3) * 46, 14, 20, "#f0c572", 2, .55)
    p.rect(0, 610, W, 190, "#44435f")
    for i in range(12):
        x = i * 64; y = 170 + 46 * math.sin(math.pi * ((x % 350) / 350)); on = .65 + .35 * math.sin(p.t * 3 + i * 1.7); p.glow(x, y + 10, 40, "#ffd27a", .5 * on); p.disc(x, y + 10, 8, "#ffe3a3")
    p.line([(350, 300), (350, 640)], "#c9b08a", 12)
    cx, cy, r = 350, 330, 270
    for i in range(8):
        a0 = math.pi + i * math.pi / 8; p.c.move_to(cx, cy - 170); p.c.line_to(cx + r * math.cos(a0), cy + 20 * math.sin(i * math.pi)); p.c.line_to(cx + r * math.cos(a0 + math.pi / 8), cy); p.c.close_path(); p.fill(ac if i % 2 else "#ffe7c7")
    p.glow(350, 470, 260, "#ffb95c", .35)
    p.person(300, 700, "#f1c04c", 0, legs=False, arm=(72, -206), hold="phone", bob=2, hair="#120e0c")
    p.rect(110, 500, 460, 190, ac, 16); p.rect(94, 484, 492, 26, "#ffe7c7", 8)
    for i in range(5):
        p.rect(136 + i * 88, 534, 60, 120, "#ffffff", 8, .14)
    for x in (190, 490):
        p.disc(x, 706, 54, INK); p.disc(x, 706, 40, "#8a8ca6"); p.disc(x, 706, 9, INK); [p.line([(x, 706), (x + 38 * math.cos(k * 1.047), 706 + 38 * math.sin(k * 1.047))], INK, 4) for k in range(6)]
    p.oval(472, 478, 76, 16, INK); p.oval(472, 473, 64, 11, "#c98a35"); p.steam(472, 464, 90)
    [p.oval(150 + i * 34, 478 - (i % 2) * 4, 19, 13, "#d99a45") for i in range(4)]; p.qr(520, 408, 62); p.line([(551, 470), (551, 486)], INK, 5)
    p.person(640, 776, "#4c8f86", 2, bun=True, bob=2, arm=(-60, -196), hold="phone")


def bar(p, ac):
    p.rect(0, 0, W, H, "#251a1c"); p.rect(50, 170, 600, 270, "#3a2628", 14)
    cols = ["#c98a2b", "#5c8a63", "#b2472f", "#e0c38a", "#4b6d8c", "#8d3b4a"]
    for r in range(2):
        y = 290 + r * 130; p.rect(66, y, 568, 10, "#7a4b2a", 3); p.glow(350, y - 30, 290, "#ffb95c", .13)
        for i in range(13):
            x = 82 + i * 42; h = 56 + (i * 7 + r * 5) % 26; col = cols[(i * 5 + r) % 6]; p.rect(x, y - h, 24, h, col, 6); p.rect(x + 8, y - h - 20, 8, 24, col, 2); p.rect(x + 2, y - h * .6, 20, 18, "#f7ead2", 2, .85)
    for x in (120, 350, 580):
        p.lamp(x, 96, "#d8a657", 40)
    p.person(250, 690, INK, 3, legs=False, apron="#7a4b2a", arm=(72, -190), bob=2, hair="#0f0b0a"); p.till(470, 500, ac, .8)
    p.rect(0, 500, W, 30, "#c68b4c", 4); p.rect(0, 528, W, 190, "#5a3522"); [p.rect(24 + i * 114, 552, 88, 142, "#6b412a", 6) for i in range(6)]; p.rect(0, 718, W, 82, "#1a1214")

    def pint(x, s=1.0):
        p.c.save(); p.c.translate(x, 500); p.c.scale(s, s); p.poly([(-20, -76), (20, -76), (15, 0), (-15, 0)], "#e8a32b"); p.rect(-23, -90, 46, 22, "#fff6e0", 10)
        for k in range(4):
            u = (p.t * .5 + k * .27) % 1; p.disc(-8 + k * 6, -6 - 60 * u, 2.6, "#fff1c4", .8)
        p.c.restore()
    pint(110); pint(156); pint(370, .95); p.poly([(596, 440), (656, 440), (626, 474)], "#e6eef0", .9); p.line([(626, 472), (626, 500)], "#e6eef0", 4); p.disc(640, 446, 7, "#6f9a4b")
    for x, col, sk, b in ((120, "#8d3b4a", 1, True), (330, "#3e6a72", 2, False), (560, "#d9a441", 0, True)):
        p.rect(x - 34, 640, 68, 14, "#d8a657", 6); p.line([(x - 22, 654), (x - 34, 790)], "#d8a657", 7); p.line([(x + 22, 654), (x + 34, 790)], "#d8a657", 7); p.person(x, 746, col, sk, legs=False, bun=b, bob=2, s=.98)


def hotel(p, ac):
    p.rect(0, 0, W, H, "#cfe3e0"); p.rect(60, 70, 580, 730, "#f5efe4", 10); p.rect(60, 70, 580, 34, ac, 10)
    lvl = [118, 440]; p.rect(60, 424, 580, 16, ac)
    p.rect(76, 118, 548, 306, "#e2eeea"); p.rect(440, 150, 150, 170, "#24405c", 8); [p.disc(462 + (i * 37) % 110, 168 + (i * 53) % 70, 2.5, "#fff3c9", .5 + .5 * math.sin(p.t * 2 + i)) for i in range(9)]; p.disc(560, 186, 14, "#f6e7c0"); p.line([(515, 150), (515, 320)], PAPER, 6)
    p.rect(96, 262, 24, 162, "#8a5a3a", 8); p.rect(100, 344, 290, 56, PAPER, 14); p.rect(190, 336, 200, 64, ac, 14); p.rect(104, 316, 74, 40, PAPER, 14)
    p.person(172, 452, "#e0a13c", 1, legs=False, bun=True, arm=(70, -148), hold="phone", s=.86, bob=1.5); p.rect(190, 344, 200, 56, mix(ac, PAPER, .12), 14)
    p.rect(420, 344, 92, 80, "#8a5a3a", 6); p.qr(436, 286, 58); p.glow(560, 300, 90, "#ffd98a", .4); p.rect(556, 330, 6, 94, INK); p.poly([(530, 336), (590, 336), (576, 296), (544, 296)], "#f0c572")
    p.rect(76, 440, 548, 330, "#fbf3e4"); p.rect(76, 700, 548, 70, "#dcc9a8")
    for x in (180, 330):
        p.line([(x, 440), (x, 484)], INK, 3); p.glow(x, 504, 90, "#ffd98a", .45); p.dome(x, 502, 26, ac)
    p.person(250, 752, PAPER, 2, legs=False, arm=(78, -166), s=.9, apron=INK, bob=1.5); p.rect(96, 640, 330, 100, ac, 10); p.rect(88, 626, 346, 20, "#8a5a3a", 6); p.till(150, 626, ac, .58)
    p.oval(326, 622, 50, 10, "#8f96a5"); p.dome(326, 618, 42, "#cfd3da"); p.disc(326, 574, 6, "#8f96a5")
    p.rect(470, 560, 130, 210, "#cbbf9f", 8); p.line([(535, 560), (535, 770)], "#a8997a", 4); p.rect(508, 532, 54, 20, INK, 6); k = (p.t * .55) % 1; p.poly([(522, 548), (548, 548), (535, 536)], "#f0c572", .4 + .6 * abs(math.sin(p.t * 3)))
    for i in range(4):
        k = (p.t * .6 + i / 4) % 1; x = 260 + 20 * k; p.disc(238 + (210 - 238) * k + 60 * math.sin(k * 3.14), 330 + 240 * k, 6, "#e0a13c", math.sin(math.pi * k))


def hostel(p, ac):
    p.rect(0, 0, W, H, "#e8ecd8"); p.rect(0, 690, W, 110, "#c9b58d")
    for i, col in enumerate([ac, "#d9902f", "#b2472f", "#35708a", ac, "#d9902f", "#b2472f", "#35708a"]):
        x = 24 + i * 92; p.poly([(x, 60 + 14 * math.sin(i)), (x + 60, 60 + 14 * math.sin(i)), (x + 30, 112 + 14 * math.sin(i) + 3 * math.sin(p.t * 2 + i))], col)
    p.line([(0, 58), (180, 72), (360, 54), (540, 70), (700, 58)], INK, 3)
    for x in (40, 330):
        p.rect(x, 160, 16, 560, "#8a5a3a", 5)
    for y, col, sk, top in ((330, "#35708a", 1, "#d9902f"), (580, "#d9902f", 3, "#7a4e86")):
        p.rect(40, y + 44, 306, 18, "#8a5a3a", 5); p.rect(56, y, 274, 46, PAPER, 12); p.rect(62, y - 26, 64, 34, PAPER, 12); p.person(120, y + 96, top, sk, legs=False, arm=(74, -152), hold="phone", s=.84, bob=1.2, bun=y < 400); p.rect(150, y - 4, 180, 50, col, 14)
    p.line([(360, 200), (384, 716)], "#8a5a3a", 9); p.line([(400, 200), (424, 716)], "#8a5a3a", 9); [p.line([(362 + i * 5, 260 + i * 76), (404 + i * 5, 260 + i * 76)], "#8a5a3a", 8) for i in range(6)]
    p.rect(240, 640, 74, 88, "#b2472f", 18); p.rect(254, 672, 46, 36, "#8d3524", 8); p.qr(276, 210, 46)
    p.rect(466, 176, 200, 120, INK, 10); [p.rect(486, 198 + i * 24, 110 - i * 18, 8, CREAM, 4, .85) for i in range(4)]; p.line([(560, 150), (560, 176)], INK, 4)
    p.person(590, 700, PAPER, 2, legs=False, apron=ac, arm=(-64, -196), bob=2); p.rect(452, 500, 248, 230, ac, 12); p.rect(440, 482, 260, 28, "#8a5a3a", 6); p.till(520, 482, ac, .66)
    p.rect(626, 446, 34, 36, PAPER, 6); p.steam(643, 438, 64, "#ffffff", .8); p.person(456, 776, "#35708a", 0, s=.94, bob=2); p.rect(424, 556, 58, 96, "#d9902f", 18)


def brand(p, ac):
    p.rect(0, 0, W, H, "#f4e2e4"); p.oval(350, 420, 330, 300, "#ecd0d4")
    shops = [(60, 90, "#b45309"), (430, 66, "#0f5e59"), (50, 530, "#3f6212"), (440, 540, "#35566e")]
    for i, (x, y, col) in enumerate(shops):
        cx, cy = x + 105, y + 110
        for k in range(7):
            u = (p.t * .4 + k / 7) % 1; p.disc(cx + (350 - cx) * u, cy + (400 - cy) * u, 6, ac, math.sin(math.pi * u))
    for x, y, col in shops:
        p.rect(x, y + 34, 210, 176, PAPER, 10); p.rect(x + 18, y + 104, 84, 74, "#cfe3e0", 6); p.rect(x + 126, y + 100, 58, 110, col, 6); p.disc(x + 172, y + 158, 4, "#f0c572"); p.rect(x + 18, y + 48, 174, 0.1, col)
        for k in range(6):
            p.rect(x - 6 + k * 37, y + 20, 37, 44, ac if k % 2 else "#fff4ef"); p.c.new_sub_path(); p.c.arc(x + 12.5 + k * 37, y + 64, 18.5, 0, math.pi); p.c.close_path(); p.fill(ac if k % 2 else "#fff4ef")
        p.rect(x + 30, y - 18, 150, 38, INK, 8); p.rect(x + 50, y - 3, 110, 8, CREAM, 4); p.rect(x - 14, y + 208, 238, 12, mix(ac, "#f4e2e4", .6), 5)
    b = 3 * math.sin(p.t * 2); p.glow(350, 400, 230, "#ffffff", .85); p.rect(216, 300 + b, 268, 176, INK, 14); p.rect(228, 312 + b, 244, 152, CREAM, 6); p.poly([(190, 480 + b), (510, 480 + b), (530, 500 + b), (170, 500 + b)], "#3a3f52")
    for i, (h, c2) in enumerate(((.9, "#b45309"), (.75, "#0f5e59"), (.55, "#3f6212"), (.66, "#35566e"))):
        g = min(1, max(0, p.t * 1.3 - i * .2)); p.rect(250 + i * 52, 450 + b - 104 * h * g, 34, 104 * h * g, c2, 6)


def owner(p, ac):
    p.rect(0, 0, W, H, "#e9e4f0"); p.rect(0, 640, W, 160, "#cfc3da"); p.oval(350, 700, 300, 40, "#b9a9c9")
    p.rect(70, 110, 220, 260, "#24304a", 12); p.disc(230, 170, 20, "#f6e7c0"); p.line([(180, 110), (180, 370)], PAPER, 8); p.line([(70, 240), (290, 240)], PAPER, 8); [p.rect(84 + i * 34, 330 - (i * 29) % 50, 26, 40 + (i * 29) % 50, "#3a4766") for i in range(6)]
    p.plant(600, 670, 1.5); p.rect(150, 370, 330, 290, ac, 60); p.rect(110, 480, 90, 200, mix(ac, INK, .18), 36); p.rect(430, 480, 90, 200, mix(ac, INK, .18), 36); p.person(315, 740, "#f1ece2", 1, legs=False, arm=(70, -190), hold="phone", s=1.2, bob=1.5); p.rect(190, 596, 250, 84, mix(ac, INK, .1), 26); p.rect(238, 600, 60, 150, INK, 24); p.rect(330, 600, 60, 150, INK, 24)
    k = min(1, p.t * 1.2); y = 130 + 6 * math.sin(p.t * 1.6); p.rect(400, y, 250, 190, PAPER, 20); p.rect(422, y + 22, 90, 10, "#c9c4bb", 5); p.rect(422, y + 42, 140, 20, INK, 6)
    [p.rect(424 + i * 30, y + 166 - h * k, 20, h * k, ac if i == 6 else mix(ac, PAPER, .55), 5) for i, h in enumerate((34, 46, 40, 58, 52, 72, 86))]; p.poly([(430, y + 188), (462, y + 188), (426, y + 222)], PAPER)


SCENES = {f.__name__: f for f in (cafe, restaurant, bakery, stall, bar, hotel, hostel, brand, owner)}


def draw(ctx, key, accent, t):
    """Draw in a 700 x 800 box at the context's origin, with rounded corners."""
    ctx.save(); ctx.new_sub_path(); r = 36
    ctx.arc(W - r, r, r, -math.pi / 2, 0); ctx.arc(W - r, H - r, r, 0, math.pi / 2); ctx.arc(r, H - r, r, math.pi / 2, math.pi); ctx.arc(r, r, r, math.pi, 1.5 * math.pi); ctx.close_path(); ctx.clip()
    SCENES[key](Pen(ctx, t), accent); ctx.restore()
