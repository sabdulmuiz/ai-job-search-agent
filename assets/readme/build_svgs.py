#!/usr/bin/env python3
"""Builds the README diagrams.

Pure SVG with CSS keyframes inside <style>. No JavaScript, no external fonts,
no images. Each file has a title and description for screen readers and a
still version for people who turn motion off.

Usage: python3 build_svgs.py <output folder>

The numbers in run() and applications() are arguments. Change them at the
bottom of this file (NUMBERS) and run the script again.
"""
import os
import sys

NIGHT = "#0F1424"
DEEP = "#1B2247"
INDIGO = "#6C7CFF"
PERI = "#9AA6E8"
AMBER = "#FFB454"
TEXT = "#F2F4FF"
PANEL = "#1A2145"
SANS = "system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
MONO = "ui-monospace,'SF Mono','JetBrains Mono','Cascadia Code',Menlo,Consolas,monospace"

# Real counts. run: one morning run, an example that make_public never changes. applications: the tracker's totals
# in the README's markets (make_public writes them: tailored applications, interviews, roles tracked).
NUMBERS = {
    "run": [
        (307, "Collected", "alerts and job boards"),
        (125, "New", "not seen before"),
        (32, "Scored", "passed every check"),
        (21, "Shortlisted", "a strong fit"),
        (19, "Ready to apply", "fit 85 or above"),
    ],
    "applications": {"tailored": 33, "interviews": 1, "tracked": 144},
}


def txt(x, y, s, size, fill=TEXT, weight=400, anchor="start", font=SANS, op=None, ls=None, cls=None):
    a = ['x="%s"' % x, 'y="%s"' % y, 'font-family="%s"' % font, 'font-size="%s"' % size, 'fill="%s"' % fill]
    if weight != 400:
        a.append('font-weight="%s"' % weight)
    if anchor != "start":
        a.append('text-anchor="%s"' % anchor)
    if op is not None:
        a.append('fill-opacity="%s"' % op)
    if ls is not None:
        a.append('letter-spacing="%s"' % ls)
    if cls:
        a.insert(0, 'class="%s"' % cls)
    return "<text %s>%s</text>" % (" ".join(a), s)


def frame(w, h, title, desc, css, defs, body, rx=26, flat=False, glow_at=(".5", "0"), border=False):
    """The dark navy card. glow_at: where the soft radial glow sits (fractions of the card); border: a thin light edge."""
    glow = "" if flat else '<rect width="%d" height="%d" fill="url(#glow)"/>' % (w, h)
    edge = ('<rect x=".75" y=".75" width="%s" height="%s" rx="%s" fill="none" stroke="%s" stroke-opacity=".14" stroke-width="1.5"/>'
            % (w - 1.5, h - 1.5, rx - .75, TEXT)) if border else ""
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-labelledby="t d">\n'
        '<title id="t">%s</title>\n<desc id="d">%s</desc>\n<style>%s</style>\n'
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
        '<radialGradient id="glow" cx="%s" cy="%s" r=".7"><stop offset="0" stop-color="%s" stop-opacity=".28"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient>'
        '<clipPath id="card"><rect width="%d" height="%d" rx="%d"/></clipPath>%s</defs>\n'
        '<g clip-path="url(#card)"><rect width="%d" height="%d" fill="url(#bg)"/>%s\n%s\n</g>%s</svg>\n'
        % (w, h, w, h, title, desc, css, NIGHT, DEEP, glow_at[0], glow_at[1], INDIGO, INDIGO, w, h, rx, defs, w, h, glow, body, edge)
    )


# ---------------------------------------------------------------- Scout

def scout_css(bob=3.4, blink=4.6, halo=1.8):
    return (
        ".bob{animation:bob %ss ease-in-out infinite}@keyframes bob{0%%,100%%{transform:translateY(0)}50%%{transform:translateY(-2.5px)}}"
        ".blink{transform-box:fill-box;transform-origin:center;animation:blink %ss linear infinite}"
        "@keyframes blink{0%%,46%%,52%%,100%%{transform:scaleY(1)}49%%{transform:scaleY(.12)}}"
        ".halo{transform-box:fill-box;transform-origin:center;animation:halo %ss ease-in-out infinite}"
        "@keyframes halo{0%%,100%%{transform:scale(.8);opacity:.2}50%%{transform:scale(1.3);opacity:.5}}"
    ) % (bob, blink, halo)


SCOUT_DEFS = (
    '<linearGradient id="sbody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8794FF"/><stop offset="1" stop-color="#5461DD"/></linearGradient>'
)


def scout(cx, gy, k=1.0, ticket=True):
    """Scout, the mascot. Origin is the middle of the feet, on the ground line."""
    p = []
    p.append('<g transform="translate(%s %s) scale(%s)">' % (cx, gy, k))
    p.append('<ellipse cx="0" cy="3" rx="46" ry="6" fill="#05070F" opacity=".35"/>')
    p.append('<g class="bob">')
    p.append('<rect x="-27" y="-22" width="16" height="22" rx="6" fill="#4450C4"/><rect x="11" y="-22" width="16" height="22" rx="6" fill="#4450C4"/>')
    p.append('<rect x="-34" y="-7" width="27" height="9" rx="4.5" fill="#39449F"/><rect x="7" y="-7" width="27" height="9" rx="4.5" fill="#39449F"/>')
    p.append('<line x1="0" y1="-116" x2="0" y2="-137" stroke="#A9B4FF" stroke-width="3.5" stroke-linecap="round"/>')
    p.append('<circle class="halo" cx="0" cy="-143" r="13" fill="%s" opacity=".25"/><circle cx="0" cy="-143" r="7" fill="%s"/>' % (AMBER, AMBER))
    p.append('<rect x="-50" y="-116" width="100" height="100" rx="27" fill="url(#sbody)"/>')
    p.append('<rect x="-50" y="-116" width="100" height="100" rx="27" fill="none" stroke="#C3CAFF" stroke-opacity=".45" stroke-width="1.5"/>')
    # ports: roles come in on the left, the shortlist leaves on the right
    p.append('<circle cx="-50" cy="-66" r="9.5" fill="%s" stroke="%s" stroke-width="3.5"/>' % (NIGHT, PERI))
    p.append('<circle cx="50" cy="-66" r="9.5" fill="%s" stroke="%s" stroke-width="3.5"/>' % (NIGHT, AMBER))
    p.append('<rect x="-35" y="-103" width="70" height="46" rx="15" fill="%s"/>' % NIGHT)
    p.append('<g class="blink"><rect x="-20" y="-92" width="9" height="17" rx="4.5" fill="%s"/><rect x="11" y="-92" width="9" height="17" rx="4.5" fill="%s"/></g>' % (TEXT, TEXT))
    p.append('<path d="M-7 -68q7 6 14 0" stroke="%s" stroke-width="2.6" fill="none" stroke-linecap="round"/>' % TEXT)
    if ticket:
        p.append('<rect x="-21" y="-49" width="42" height="5" rx="2.5" fill="%s" opacity=".7"/>' % NIGHT)
        p.append('<rect x="-16" y="-47" width="32" height="25" rx="3" fill="%s"/>' % TEXT)
        for yy in (-39, -30):
            p.append('<path d="M-12 %s l2.6 2.6 l4.6 -5.2" stroke="#E08A1E" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' % yy)
            p.append('<rect x="-1" y="%s" width="13" height="3" rx="1.5" fill="#5461DD"/>' % (yy - 1.5))
    p.append("</g></g>")
    return "".join(p)


def role_card(x, y, cls="", extra=""):
    """A small role card, 46 x 32, top-left at x, y."""
    return ('<g class="%s"%s><rect x="%s" y="%s" width="46" height="32" rx="7" fill="%s" stroke="%s" stroke-opacity=".6" stroke-width="1.5"/>'
            '<rect x="%s" y="%s" width="20" height="4" rx="2" fill="%s" opacity=".85"/><rect x="%s" y="%s" width="30" height="4" rx="2" fill="%s" opacity=".4"/></g>'
            % (cls, extra, x, y, PANEL, PERI, x + 8, y + 8, PERI, x + 8, y + 18, PERI))


def icon(name, cx, cy, col=TEXT):
    """Line icons, drawn in a 24 x 24 box around cx, cy."""
    a = 'fill="none" stroke="%s" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"' % col
    d = {
        "setup": '<path %s d="M-9 -6H9M-9 0H9M-9 6H9"/><circle cx="-3" cy="-6" r="2.6" fill="%s"/><circle cx="4" cy="0" r="2.6" fill="%s"/><circle cx="-1" cy="6" r="2.6" fill="%s"/>' % (a, col, col, col),
        "run": '<path %s d="M-7 4a7 7 0 0 1 14 0M-11 4H11M0 -8v-3M-8 -4l-2.2 -1.8M8 -4l2.2 -1.8"/>' % a,
        "review": '<circle %s cx="-2" cy="-2" r="6.5"/><path %s d="M3 3L9 9"/>' % (a, a),
        "pack": '<path %s d="M-7 -10h9l5 5v15h-14zM-3 0h6M-3 5h6"/>' % a,
        "apply": '<rect %s x="-9" y="-9" width="18" height="18" rx="4"/><path %s d="M-4.5 0l3.2 3.2l5.8 -6.6"/>' % (a, a),
        "chat": '<path %s d="M-9 -8h18v12h-10l-4.5 4.5v-4.5h-3.5z"/>' % a,
        "mic": '<rect %s x="-3.5" y="-10" width="7" height="12" rx="3.5"/><path %s d="M-7 0a7 7 0 0 0 14 0M0 7v3.5"/>' % (a, a),
    }[name]
    return '<g transform="translate(%s %s)">%s</g>' % (cx, cy, d)


# Advance widths per 100 px for characters 32-126, measured from system-ui (San Francisco) in Chromium; monospace is
# 60 for every character. Used to place text by its real width (the route's centring and its checks).
SANS_W = [int(v) for v in (
    "21,27,40,60,60,81,67,25,32,32,40,60,21,43,21,28,61,44,57,59,60,58,62,55,60,62,21,21,60,60,60,49,87,64,60,69,68,55,53,"
    "71,70,22,50,60,52,83,70,73,58,73,60,59,58,70,63,92,63,61,62,32,28,32,60,53,50,50,55,50,55,51,30,55,54,21,21,49,20,80,"
    "53,53,55,55,31,47,30,53,48,72,47,49,47,32,22,32,60").split(",")]


def text_width(s, size, mono=False):
    """Approximate rendered width of s at size px."""
    if mono:
        return len(s) * .6 * size
    return sum(SANS_W[ord(c) - 32] if 32 <= ord(c) < 127 else 60 for c in s) * size / 100.0


def wrap2(s):
    """Two lines, split at the space that keeps the longer line shortest (for labels under a stop or a column)."""
    w = s.split(" ")
    if len(w) < 2:
        return [s]
    cut = min(range(1, len(w)), key=lambda i: max(len(" ".join(w[:i])), len(" ".join(w[i:]))))
    return [" ".join(w[:cut]), " ".join(w[cut:])]


SKY_DEFS = (
    '<linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD08A"/><stop offset=".5" stop-color="%s"/><stop offset="1" stop-color="#F59A2E"/></linearGradient>' % AMBER
)



# ---------------------------------------------------------------- hero

def hero(tagline=("Scout looks.", "You apply."), line="The job search that runs while you sleep.", foot="Built on Claude Code and n8n. Your profile, your machine."):
    W, H, T = 1280, 430, 14
    sx, gy = 940, 318
    css = [scout_css()]
    css.append(".flow{animation:flow 1.6s linear infinite}@keyframes flow{to{stroke-dashoffset:-26}}")
    css.append(".sun{animation:sun %ds ease-out infinite}@keyframes sun{0%%{transform:translateY(104px);opacity:0}4%%{opacity:1}46%%,94%%{transform:translateY(0);opacity:1}100%%{transform:translateY(0);opacity:0}}" % T)
    css.append(".dawn{animation:dawn %ds ease-out infinite}@keyframes dawn{0%%{opacity:.1}46%%,94%%{opacity:1}100%%{opacity:.1}}" % T)
    css.append(".stars{animation:stars %ds ease-out infinite}@keyframes stars{0%%{opacity:.9}46%%,94%%{opacity:.14}100%%{opacity:.9}}" % T)
    css.append(".refl{animation:refl %ds ease-out infinite}@keyframes refl{0%%,16%%{opacity:0}46%%,94%%{opacity:1}100%%{opacity:0}}" % T)
    css.append(".card{transform-box:fill-box;transform-origin:center}")
    starts = [4 + i * 11 for i in range(6)]
    for i, a in enumerate(starts):
        css.append(".c%d{animation:c%d %ds linear infinite}" % (i, i, T))
        css.append("@keyframes c%d{0%%,%s%%{transform:translateX(0) scale(1);opacity:0}%s%%{opacity:1}%s%%{transform:translateX(160px) scale(1);opacity:1}%s%%,100%%{transform:translateX(184px) scale(.4);opacity:0}}" % (i, a, a + 1.5, a + 10.5, a + 12))
    for j in range(3):
        b = starts[2 * j + 1] + 12
        r = b + 3
        css.append(".d%d{animation:d%d %ds linear infinite}" % (j, j, T))
        css.append("@keyframes d%d{0%%,%s%%{transform:translateX(0);opacity:0}%s%%{opacity:1}%s%%{transform:translateX(62px);opacity:1}%s%%,100%%{transform:translateX(62px);opacity:0}}" % (j, b, b + 0.6, b + 2.6, b + 3.2))
        css.append(".r%d{animation:r%d %ds ease-out infinite}" % (j, j, T))
        css.append("@keyframes r%d{0%%,%s%%{opacity:0;transform:translateX(-8px)}%s%%,94%%{opacity:1;transform:translateX(0)}99%%,100%%{opacity:0;transform:translateX(0)}}" % (j, r, r + 2))
        css.append(".k%d{animation:k%d %ds linear infinite}" % (j, j, T))
        css.append("@keyframes k%d{0%%,%s%%{stroke-dashoffset:1}%s%%,100%%{stroke-dashoffset:0}}" % (j, r + 1, r + 3.5))
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}.card,.dot{opacity:0}.c1{opacity:1;transform:translateX(40px)}.c3{opacity:1;transform:translateX(110px)}.stars{opacity:.14}}")

    defs = SCOUT_DEFS + SKY_DEFS + (
        '<clipPath id="sky"><rect width="%d" height="%d"/></clipPath>'
        '<radialGradient id="dawn" cx="%s" cy="%s" r="440" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="%s" stop-opacity=".34"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient>'
        '<linearGradient id="hz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="%s" stop-opacity="0"/><stop offset=".2" stop-color="%s" stop-opacity=".55"/><stop offset=".9" stop-color="%s" stop-opacity=".55"/><stop offset="1" stop-color="%s" stop-opacity="0"/></linearGradient>'
        % (W, gy, sx, gy, AMBER, AMBER, PERI, PERI, PERI, PERI)
    )

    b = []
    b.append('<rect class="dawn" width="%d" height="%d" fill="url(#dawn)"/>' % (W, H))
    stars = [(700, 60, 1.2), (760, 44, 1.4), (822, 92, 1), (880, 52, .8), (962, 72, 1.3), (1010, 38, 1), (1072, 98, .9),
             (1130, 56, 1.4), (1190, 114, 1), (1226, 46, .9), (1104, 142, .8), (736, 132, .7), (668, 104, .8), (1236, 150, .7), (590, 50, .9), (520, 84, .7)]
    b.append('<g class="stars">%s</g>' % "".join('<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (x, y, r, TEXT) for x, y, r in stars))
    b.append('<g clip-path="url(#sky)"><circle class="sun" cx="%s" cy="%s" r="134" fill="url(#sun)"/></g>' % (sx, gy))
    b.append('<rect x="0" y="%s" width="%d" height="%d" fill="%s" opacity=".5"/>' % (gy, W, H - gy, NIGHT))
    b.append('<rect x="0" y="%s" width="%d" height="2" fill="url(#hz)"/>' % (gy - 1, W))
    b.append('<g class="refl">%s</g>' % "".join('<rect x="%s" y="%s" width="%s" height="3" rx="1.5" fill="%s" opacity="%s"/>' % (sx - w / 2, y, w, AMBER, o) for y, w, o in ((334, 180, .42), (347, 118, .3), (359, 66, .2))))

    # words
    b.append(txt(64, 86, "N8N WORKFLOW  ·  OPEN SOURCE", 18, PERI, 700, ls=2))
    b.append(txt(62, 158, "Job Search Agent", 66, TEXT, 800, ls=-1.2))
    b.append('<text x="64" y="208" font-family="%s" font-size="29" font-weight="600" fill="%s">%s <tspan fill="%s">%s</tspan></text>' % (SANS, TEXT, tagline[0], AMBER, tagline[1]))
    b.append(txt(64, 256, line, 20, "#B9C1FF", 500))

    # roles come in
    py = gy - 66
    b.append('<line x1="664" y1="%s" x2="%s" y2="%s" stroke="%s" stroke-opacity=".4" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 11" class="flow"/>' % (py, sx - 60, py, PERI))
    for i in range(6):
        b.append(role_card(676, py - 16, "card c%d" % i, ' opacity="0"'))
    # the shortlist goes out
    px, pyy, pw, ph = 1070, 152, 164, 154
    b.append('<line x1="%s" y1="%s" x2="%s" y2="%s" stroke="%s" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 11" class="flow"/>' % (sx + 60, py, px, py, AMBER))
    b.append('<rect x="%s" y="%s" width="%s" height="%s" rx="16" fill="#121834" fill-opacity=".94" stroke="%s" stroke-opacity=".55" stroke-width="1.5"/>' % (px, pyy, pw, ph, INDIGO))
    b.append(txt(px + 18, pyy + 30, "SHORTLIST", 18, PERI, 700, ls=1.4))
    for j in range(3):
        y = pyy + 62 + j * 30
        b.append('<g class="r%d"><circle cx="%s" cy="%s" r="9" fill="none" stroke="%s" stroke-width="2"/>'
                 '<path class="k%d" d="M%s %s l3.2 3.2 l5.6 -6.4" pathLength="1" stroke-dasharray="1 1" stroke="%s" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
                 '<rect x="%s" y="%s" width="%s" height="6" rx="3" fill="%s" opacity=".9"/><rect x="%s" y="%s" width="%s" height="5" rx="2.5" fill="%s" opacity=".5"/></g>'
                 % (j, px + 26, y, AMBER, j, px + 21.6, y, AMBER, px + 44, y - 8, (96, 80, 88)[j], TEXT, px + 44, y + 3, (60, 70, 52)[j], PERI))
    for j in range(3):
        b.append('<circle class="dot d%d" cx="%s" cy="%s" r="6" fill="%s" opacity="0"/>' % (j, sx + 62, py, AMBER))
    b.append(scout(sx, gy))

    b.append(txt(64, 394, foot, 18, PERI, 500, op=.9))

    return frame(W, H, "Job Search Agent. %s %s" % tagline,
                 "Scout, a small node-shaped robot, stands at daybreak. New job roles flow in on the left and a shortlist of three ticked roles fills on the right while the sun rises. " + line + " " + foot,
                 "".join(css), defs, "\n".join(b), rx=28)


# ---------------------------------------------------------------- Scout on its own

def scout_tile(loop=3.0, flat=False):
    """Scout at work: a role goes in, a ticked role comes out. One clean loop, also used for the GIF."""
    W = H = 360
    cx, gy = 180, 262
    css = [scout_css(bob=loop, blink=loop, halo=loop / 2)]
    css.append(".card{transform-box:fill-box;transform-origin:center}")
    css.append(".in{animation:in %ss linear infinite}@keyframes in{0%%{transform:translateX(0) scale(1);opacity:0}8%%{opacity:1}36%%{transform:translateX(58px) scale(1);opacity:1}44%%,100%%{transform:translateX(78px) scale(.4);opacity:0}}" % loop)
    css.append(".out{animation:out %ss linear infinite}@keyframes out{0%%,50%%{transform:translateX(-22px) scale(.4);opacity:0}58%%{transform:translateX(0) scale(1);opacity:1}86%%{transform:translateX(52px) scale(1);opacity:1}96%%,100%%{transform:translateX(64px) scale(1);opacity:0}}" % loop)
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}.in{opacity:1;transform:translateX(20px)}.out{opacity:1;transform:translateX(30px)}}")
    defs = SCOUT_DEFS + SKY_DEFS + (
        '<clipPath id="sky"><rect width="%d" height="%d"/></clipPath>'
        '<radialGradient id="dawn" cx="%s" cy="%s" r="230" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="%s" stop-opacity=".34"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient>'
        % (W, gy, cx, gy, AMBER, AMBER)
    )
    k = 1.25
    py = gy - 66 * k
    b = []
    if not flat:
        b.append('<rect width="%d" height="%d" fill="url(#dawn)"/>' % (W, H))
    b.append('<g clip-path="url(#sky)"><circle cx="%s" cy="%s" r="122" fill="%s"/></g>' % (cx, gy, AMBER if flat else "url(#sun)"))
    b.append('<rect x="0" y="%s" width="%d" height="%d" fill="%s" opacity="%s"/>' % (gy, W, H - gy, "#0B0F1C" if flat else NIGHT, 1 if flat else .5))
    b.append('<rect x="24" y="%s" width="312" height="2" fill="%s" opacity=".5"/>' % (gy - 1, PERI))
    b.append(role_card(18, py - 16, "card in"))
    b.append('<g class="card out"><rect x="%s" y="%s" width="46" height="32" rx="7" fill="%s"/><path d="M%s %s l5 5 l9 -10" stroke="%s" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>' % (cx + 76, py - 16, AMBER, cx + 92, py, NIGHT))
    b.append(scout(cx, gy, k))
    return frame(W, H, "Scout at work", "Scout the robot bobs at daybreak. A job role goes in on the left and a ticked one comes out on the right.", "".join(css), defs, "\n".join(b), rx=40, flat=flat)


# ---------------------------------------------------------------- the route

def route():
    W, T = 1280, 16
    stops = [("/setup", "Set up your profile", AMBER, "setup"),
             ("/run-now", "Find and score roles", INDIGO, "run"),
             ("/review-run", "Check the shortlist", INDIGO, "review"),
             ("/build-packs", "Tailor CV and answers", INDIGO, "pack"),
             ("/apply-assist", "Fill forms, you submit", AMBER, "apply"),
             ("/reach-out", "Message the right person", AMBER, "chat"),
             ("/interview-prep", "Practice each round", AMBER, "mic")]
    n = len(stops)
    ly, step, fs = 160, 176, 20
    # centre the stops on their visible text: the widest text under the first and the last stop sets the margins
    half = lambda cmd, sub: max([text_width(cmd, fs, mono=True)] + [text_width(t, fs) for t in wrap2(sub)]) / 2
    span = step * (n - 1)
    x0 = (W - span - half(*stops[-1][:2]) + half(*stops[0][:2])) / 2
    x1 = x0 + span
    right = x1 + half(*stops[-1][:2])
    last_base = ly + 102 + 24
    H = int(round(last_base + .24 * fs + (46 - .93 * 18)))   # bottom padding = the legend's top padding
    xs = [x0 + i * (x1 - x0) / (n - 1) for i in range(n)]
    arr = [4 + i * 12 for i in range(n)]
    css = [scout_css(), ".flow{animation:flow 1.8s linear infinite}@keyframes flow{to{stroke-dashoffset:-26}}", ".ring{transform-box:fill-box;transform-origin:center}"]
    walk = ["0%{transform:translateX(0);opacity:0}", "2%{opacity:1}"]
    done = ["0%{stroke-dashoffset:1;opacity:1}"]
    for i in range(1, n):
        walk.append("%s%%{transform:translateX(%.1fpx);opacity:1}%s%%{transform:translateX(%.1fpx);opacity:1}" % (arr[i] - 5, xs[i - 1] - x0, arr[i], xs[i] - x0))
        done.append("%s%%{stroke-dashoffset:%.4f}%s%%{stroke-dashoffset:%.4f}" % (arr[i] - 5, 1 - (i - 1) / (n - 1), arr[i], 1 - i / (n - 1)))
    walk.append("90%%{transform:translateX(%.1fpx);opacity:1}95%%,100%%{transform:translateX(%.1fpx);opacity:0}" % (x1 - x0, x1 - x0))
    done.append("90%{stroke-dashoffset:0;opacity:1}95%,100%{stroke-dashoffset:0;opacity:0}")
    css.append(".walk{animation:walk %ds ease-in-out infinite}@keyframes walk{%s}" % (T, "".join(walk)))
    css.append(".done{animation:done %ds ease-in-out infinite}@keyframes done{%s}" % (T, "".join(done)))
    for i in range(n):
        a, e = max(arr[i] - .5, 0), arr[i] + .8
        css.append(".s%d .on{animation:o%d %ds linear infinite}.s%d .ring{animation:r%d %ds ease-out infinite}.s%d .t{animation:t%d %ds linear infinite}" % (i, i, T, i, i, T, i, i, T))
        css.append("@keyframes o%d{0%%,%s%%{opacity:0}%s%%,90%%{opacity:1}95%%,100%%{opacity:0}}" % (i, a, e))
        css.append("@keyframes r%d{0%%,%s%%{transform:scale(.7);opacity:0}%s%%{opacity:.85}%s%%,100%%{transform:scale(1.8);opacity:0}}" % (i, a, e, e + 8))
        css.append("@keyframes t%d{0%%,%s%%{fill-opacity:.55}%s%%,90%%{fill-opacity:1}95%%,100%%{fill-opacity:.55}}" % (i, a, e))
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}.on{opacity:1}.done{stroke-dashoffset:0}.walk{transform:translateX(%.1fpx)}.t{fill-opacity:1}}" % (x1 - x0))
    b = []
    lx = round(right, 1)
    b.append(txt(lx, 46, "you do it", 18, TEXT, anchor="end", op=.8))
    b.append('<rect x="%s" y="32" width="15" height="15" rx="4" fill="%s"/>' % (lx - 104, AMBER))
    b.append(txt(lx - 128, 46, "the agent does it", 18, TEXT, anchor="end", op=.8))
    b.append('<rect x="%s" y="32" width="15" height="15" rx="4" fill="%s"/>' % (lx - 297, INDIGO))
    b.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="%s" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 11" class="flow"/>' % (x0, ly, x1, ly, PERI))
    b.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" pathLength="1" stroke="%s" stroke-width="3" stroke-dasharray="1 1" class="done"/>' % (x0, ly, x1, ly, PERI))
    for i, (cmd, sub, col, ic) in enumerate(stops):
        cx = xs[i]
        g = ['<g class="s%d">' % i]
        g.append('<rect class="ring" x="%.1f" y="%d" width="52" height="52" rx="15" fill="none" stroke="%s" stroke-width="2" opacity="0"/>' % (cx - 26, ly - 26, col))
        g.append('<rect x="%.1f" y="%d" width="52" height="52" rx="15" fill="%s" stroke="%s" stroke-opacity=".45" stroke-width="2"/>' % (cx - 26, ly - 26, NIGHT, PERI))
        g.append(icon(ic, cx, ly, PERI))
        g.append('<g class="on" opacity="0"><rect x="%.1f" y="%d" width="52" height="52" rx="15" fill="%s"/>%s</g>' % (cx - 26, ly - 26, col, icon(ic, cx, ly, NIGHT if col == AMBER else TEXT)))
        g.append(txt("%.1f" % cx, ly + 71, cmd, fs, AMBER if col == AMBER else "#B9C1FF", 700, anchor="middle", font=MONO, op=.55, cls="t"))
        for k, part in enumerate(wrap2(sub)):
            g.append(txt("%.1f" % cx, ly + 102 + k * 24, part, fs, TEXT, anchor="middle", op=.66))
        g.append("</g>")
        b.append("".join(g))
    b.append('<g class="walk">%s</g>' % scout(x0, ly - 34, .4, ticket=False))
    return frame(W, H, "The route, from setup to interview",
                 "Seven stops in order, each one a skill: setup, run-now, review-run, build-packs, apply-assist, reach-out and interview-prep. Scout walks from stop to stop. Indigo stops are done by the agent and amber stops by you.",
                 "".join(css), SCOUT_DEFS, "\n".join(b))


# ---------------------------------------------------------------- one pack

def pack():
    W, H, T = 1280, 456, 13
    cx, gy = 452, 262
    py = gy - 66
    css = [scout_css(), ".flow{animation:flow 1.6s linear infinite}@keyframes flow{to{stroke-dashoffset:-26}}", ".card,.pg{transform-box:fill-box;transform-origin:center}"]
    css.append(".go{animation:go %ds linear infinite}@keyframes go{0%%,3%%{transform:translateX(0) scale(1);opacity:0}5%%{opacity:1}12%%{transform:translateX(96px) scale(1);opacity:1}14%%,100%%{transform:translateX(118px) scale(.4);opacity:0}}" % T)
    pages = [("CV", -7, 0), ("Letter", 0, 1), ("Answers", 7, 2)]
    for label, rot, j in pages:
        a = 16 + j * 11
        css.append(".p%d{animation:p%d %ds cubic-bezier(.2,.7,.2,1) infinite}" % (j, j, T))
        css.append("@keyframes p%d{0%%,%s%%{transform:translate(-%dpx,40px) scale(.2) rotate(0deg);opacity:0}%s%%,93%%{transform:translate(0,0) scale(1) rotate(%sdeg);opacity:1}98%%,100%%{transform:translate(0,0) scale(1) rotate(%sdeg);opacity:0}}" % (j, a, 190 + j * 62, a + 8, rot, rot))
    css.append(".lens{animation:lens %ds ease-in-out infinite}@keyframes lens{0%%,50%%{transform:translate(-46px,-10px);opacity:0}53%%{opacity:1}60%%{transform:translate(46px,26px)}66%%{transform:translate(120px,-6px);opacity:1}69%%,100%%{transform:translate(120px,-6px);opacity:0}}" % T)
    for j in range(4):
        a = 68 + j * 5.5
        css.append(".q%d{animation:q%d %ds linear infinite}.x%d{animation:x%d %ds linear infinite}" % (j, j, T, j, j, T))
        css.append("@keyframes q%d{0%%,%s%%{opacity:.32}%s%%,93%%{opacity:1}98%%,100%%{opacity:.32}}" % (j, a, a + 2))
        css.append("@keyframes x%d{0%%,%s%%{stroke-dashoffset:1}%s%%,93%%{stroke-dashoffset:0}98%%,100%%{stroke-dashoffset:1}}" % (j, a, a + 2.5))
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}.go,.lens{opacity:0}.p0{transform:rotate(-7deg)}.p2{transform:rotate(7deg)}}")
    b = []
    # the posting
    b.append('<rect x="86" y="112" width="150" height="190" rx="12" fill="%s" stroke="%s" stroke-opacity=".6" stroke-width="1.5"/>' % (PANEL, PERI))
    b.append('<rect x="104" y="132" width="62" height="8" rx="4" fill="%s"/>' % TEXT)
    for i, w in enumerate((114, 96, 108, 74, 114, 88, 102, 60)):
        b.append('<rect x="104" y="%d" width="%d" height="5" rx="2.5" fill="%s" opacity=".5"/>' % (156 + i * 17, w, PERI))
    b.append(txt(161, 340, "Job posting", 19, TEXT, 700, anchor="middle"))
    b.append(txt(161, 366, "hidden text removed,", 18, TEXT, anchor="middle", op=.62))
    b.append(txt(161, 389, "then scored", 18, TEXT, anchor="middle", op=.62))
    # into Scout
    b.append('<line x1="244" y1="%s" x2="%s" y2="%s" stroke="%s" stroke-opacity=".4" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 11" class="flow"/>' % (py, cx - 60, py, PERI))
    b.append(role_card(252, py - 16, "card go", ' opacity="0"'))
    b.append(txt(cx, 340, "Draft", 19, TEXT, 700, anchor="middle"))
    for k, part in enumerate(("your tailored CV and cover letter,", "nothing invented")):
        b.append(txt(cx, 366 + k * 23, part, 18, TEXT, anchor="middle", op=.62))
    # the pages
    sxp = 742
    b.append('<line x1="%s" y1="%s" x2="%s" y2="%s" stroke="%s" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 11" class="flow"/>' % (cx + 60, py, sxp - 140, py, AMBER))
    for label, rot, j in pages:
        x = sxp - 58 + (j - 1) * 74   # 74 apart: each page label shows in full beside the next page
        g = ['<g class="pg p%d"><rect x="%s" y="118" width="116" height="152" rx="9" fill="%s" stroke="#C9CEEA" stroke-width="1"/>' % (j, x, TEXT)]
        g.append(txt(x + 12, 144, label, 18, "#3A459F", 700, ls=.3))
        for i, w in enumerate((88, 74, 84, 58, 88, 70, 80)):
            g.append('<rect x="%s" y="%d" width="%d" height="4" rx="2" fill="#9AA3C7" opacity=".7"/>' % (x + 14, 160 + i * 14, w))
        g.append("</g>")
        b.append("".join(g))
    b.append('<g class="lens" opacity="0"><circle cx="%s" cy="180" r="27" fill="%s" fill-opacity=".14" stroke="%s" stroke-width="4.5"/><path d="M%s 200 l20 20" stroke="%s" stroke-width="6" stroke-linecap="round"/></g>' % (sxp - 40, AMBER, AMBER, sxp - 21, AMBER))
    b.append(txt(sxp, 340, "Second reader", 19, TEXT, 700, anchor="middle"))
    b.append(txt(sxp, 366, "every claim traced back", 18, TEXT, anchor="middle", op=.62))
    b.append(txt(sxp, 389, "to your CV", 18, TEXT, anchor="middle", op=.62))
    # what you get
    for j, label in enumerate(("CV, one page", "Cover letter, 250 words", "Form answers, counted", "Apply link checked")):
        y = 132 + j * 52
        b.append('<g class="q%d"><circle cx="960" cy="%s" r="14" fill="%s"/>'
                 '<path class="x%d" d="M953.5 %s l4.6 4.6 l8.4 -9.4" pathLength="1" stroke-dasharray="1 1" stroke="%s" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>%s</g>'
                 % (j, y, AMBER, j, y, NIGHT, txt(988, y + 7, label, 20, TEXT, 600)))
    b.append(txt(960 - 14, 366, "Then you read it", 18, TEXT, op=.62))
    b.append(txt(960 - 14, 389, "and press submit.", 18, TEXT, op=.62))
    b.append(scout(cx, gy))
    return frame(W, H, "What goes into one application pack",
                 "A job posting is cleaned and scored, Scout drafts a CV, a cover letter and form answers from your master CV, a second reader checks every claim, and four ticks appear: CV one page, cover letter 250 words, form answers counted, apply link checked.",
                 "".join(css), SCOUT_DEFS, "\n".join(b))


# ---------------------------------------------------------------- one run

def run(rows):
    W, H, T = 1280, 438, 11
    top = rows[0][0]
    bx, bw, y0, pitch = 610, 610, 112, 64
    css = [".bar{transform-box:fill-box;transform-origin:left center}"]
    for i in range(len(rows)):
        a = 5 + i * 12
        css.append(".b%d{animation:b%d %ds cubic-bezier(.2,.7,.2,1) infinite}.n%d{animation:n%d %ds linear infinite}" % (i, i, T, i, i, T))
        css.append("@keyframes b%d{0%%,%d%%{transform:scaleX(0)}%d%%,94%%{transform:scaleX(1);opacity:1}99%%,100%%{transform:scaleX(1);opacity:0}}" % (i, a, a + 9))
        css.append("@keyframes n%d{0%%,%d%%{opacity:.28}%d%%,94%%{opacity:1}99%%,100%%{opacity:.28}}" % (i, a, a + 4))
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}}")
    b = [txt(56, 54, "ONE MORNING RUN", 18, PERI, 700, ls=2)]
    b.append(txt(W - 56, 54, "Bars are drawn to scale.", 18, PERI, anchor="end", font=MONO, op=.8))
    for i, (num, name, sub) in enumerate(rows):
        y = y0 + i * pitch
        last = i == len(rows) - 1
        col = AMBER if last else INDIGO
        w = max(bw * num / top, 6)
        g = ['<g class="n%d">' % i]
        g.append(txt(134, y + 8, str(num), 32, AMBER if last else TEXT, 700, anchor="end", font=MONO))
        g.append(txt(160, y, name, 19, TEXT, 700))
        g.append(txt(160, y + 25, sub, 18, TEXT, op=.62))
        g.append("</g>")
        g.append('<rect x="%d" y="%d" width="%d" height="14" rx="7" fill="%s" opacity=".1"/>' % (bx, y - 7, bw, PERI))
        g.append('<rect class="bar b%d" x="%d" y="%d" width="%.1f" height="14" rx="7" fill="%s"/>' % (i, bx, y - 7, w, col))
        b.append("".join(g))
    desc = "A funnel from one real run: " + ", ".join("%d %s" % (n, l.lower()) for n, l, _ in rows) + "."
    return frame(W, H, "One morning run in numbers", desc, "".join(css), "", "\n".join(b))


# ---------------------------------------------------------------- every application

def envelope_grid(n, gw=1100, gh=212, gap=.25):
    """Columns, rows and envelope width for n envelopes: the biggest envelope (10 by 7, gaps a quarter of its width)
    whose grid fits gw by gh. Few envelopes fill about 86% of the 1280 width; many shrink to fit the same box."""
    best = None
    for cols in range(1, max(n, 1) + 1):
        rows = -(-max(n, 1) // cols)
        ew = min(gw / (cols + (cols - 1) * gap), gh / (rows * .7 + (rows - 1) * gap))
        key = (round(ew, 1), -(rows * cols - n))
        if best is None or key > best[0]:
            best = (key, cols, rows, ew)
    _, cols, rows, ew = best
    return cols, rows, min(ew, 96)


# Where interviews light up. The first is the middle row, about 30% across (row 2, column 4 of the
# 11 x 3 grid). The rest are scattered by the golden-ratio spread the diagram used before: envelope
# int(((j * 0.618034) + 0.31) % 1 * n) for j = 0, 1, 2 ..., skipping one already lit, one beside a lit envelope in its
# row, and one that would make three in a line (across, down or diagonal). The same order on every build.
def interview_slots(n, cols, rows, count):
    """Envelope indexes (0-based, row by row) for count interviews, in the order they light up."""
    count = min(max(count, 0), n)
    if not count:
        return []
    rc = lambda i: divmod(i, cols)
    first = min(((rows - 1) // 2) * cols + int(.3 * (cols - 1) + .5), n - 1)   # half rounds up
    out = [first]

    def fits(i, strict):
        if i in out:
            return False
        if not strict:
            return True
        r, c = rc(i)
        lit = set(rc(x) for x in out)
        if (r, c - 1) in lit or (r, c + 1) in lit:
            return False
        for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):   # three in a line: this one at either end or in the middle
            for k in (-2, -1, 0):
                cells = [(r + (k + t) * dr, c + (k + t) * dc) for t in range(3)]
                if all(x == (r, c) or x in lit for x in cells):
                    return False
        return True

    for strict in (True, False):   # a crowded grid drops the spacing rules rather than repeat an envelope
        j = 0
        while len(out) < count and j < 50 * n:
            i = int(((j * 0.618034) + 0.31) % 1 * n)
            if fits(i, strict):
                out.append(i)
            j += 1
        if len(out) < count and not strict:
            out += [i for i in range(n) if i not in out][:count - len(out)]
    return out


def applications(tailored, interviews, tracked):
    """Every envelope is one tailored application. They drop in one after another; as the last one lands the
    applications figure rises, then roles tracked, then each interview turns amber with a pop and one ring, its figure
    with it."""
    W, T, gap = 1280, 11, .25
    n = max(tailored, 0)
    cols, rows, ew = envelope_grid(n)
    eh, g = ew * .7, ew * gap
    gw = cols * ew + (cols - 1) * g
    gx0, top = (W - gw) / 2, 40
    grid_bottom = top + rows * eh + (rows - 1) * g
    ny = grid_bottom + 32 + 43            # the figures' baseline (60 px numbers, cap height about 43)
    H = int(round(ny + 32 + 6 + 34))      # label, its descent, then the same padding as the top
    k = ew / 40
    lit = interview_slots(n, cols, rows, interviews)
    slots = max(n, 1)                     # one drop per envelope, one after another

    def at(i):
        return gx0 + (i % cols) * (ew + g), top + (i // cols) * (eh + g)

    # The timeline in seconds, worked out from the number of envelopes: they land one after another,
    # row by row, from 0.3 s, the last drop ending about 3.3 s whatever the count (the gap between drops shrinks as the
    # count grows); "tailored applications" rises as the last one settles, "roles tracked" 1 s later, then the amber
    # pops 1 s after that (0.15 s apart) with the interviews figure; everything holds, then fades out together.
    pc = lambda sec: sec * 100.0 / T
    drop, start, fill = .4, .3, 2.6
    css = [".e,.y,.r,.f{animation-duration:%ss;animation-iteration-count:infinite;animation-fill-mode:both}" % T,
           ".y,.r{transform-box:fill-box;transform-origin:center}"]
    hold, fade = 9.6, 10.4
    keep = "%.2f%%{opacity:1;transform:%s}%.2f%%,100%%{opacity:0;transform:%s}"
    for s in range(slots):
        a = start + (s * fill / (slots - 1) if slots > 1 else 0)
        css.append(".s%d{animation-name:s%d}@keyframes s%d{0%%,%.2f%%{opacity:0;transform:translateY(-%.0fpx);animation-timing-function:cubic-bezier(.2,.8,.3,1.25)}%.2f%%,%s}"
                   % (s, s, s, pc(a), ew * .35, pc(a + drop), keep % (pc(hold), "translateY(0)", pc(fade), "translateY(0)")))
    landed = start + (fill if slots > 1 else 0) + drop      # the last envelope's drop ends here
    f_at = (landed, landed + 1.0, landed + 2.0 + .1)       # applications, roles tracked, interviews (with the first pop)
    pops = [landed + 2.0 + j * .15 for j in range(len(lit))]
    for j, p in enumerate(pops):
        css.append(".y%d{animation-name:y%d}@keyframes y%d{0%%,%.2f%%{opacity:0;transform:scale(.7)}%.2f%%{opacity:1;transform:scale(1.25)}%.2f%%,%s}"
                   % (j, j, j, pc(p), pc(p + .2), pc(p + .4), keep % (pc(hold), "scale(1)", pc(fade), "scale(1)")))
        css.append(".r%d{animation-name:r%d;animation-timing-function:ease-out}@keyframes r%d{0%%,%.2f%%{opacity:0;transform:scale(1)}%.2f%%{opacity:.9;transform:scale(1.05)}%.2f%%,100%%{opacity:0;transform:scale(2.3)}}"
                   % (j, j, j, pc(p + .1), pc(p + .2), pc(p + 1.6)))
    for i, a in enumerate(f_at):
        css.append(".f%d{animation-name:f%d}@keyframes f%d{0%%,%.2f%%{opacity:0;transform:translateY(10px)}%.2f%%,%s}"
                   % (i, i, i, pc(a), pc(a + .4), keep % (pc(hold), "translateY(0)", pc(fade), "translateY(0)")))
    # no motion: the final state (every envelope, the interviews lit, all three figures)
    css.append("@media (prefers-reduced-motion: reduce){*{animation:none!important}}")

    defs = ('<g id="env"><rect width="40" height="28" rx="5" fill="%s" stroke="%s" stroke-opacity=".5" stroke-width="1"/>'
            '<path d="M3 5l17 11.5l17 -11.5" fill="none" stroke="%s" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></g>'
            '<g id="lit"><rect width="40" height="28" rx="5" fill="%s" stroke="#FFD08A" stroke-width="1"/>'
            '<path d="M3 5l17 11.5l17 -11.5" fill="none" stroke="%s" stroke-opacity=".85" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></g>'
            % (PANEL, PERI, PERI, AMBER, NIGHT))
    b = []
    for i in range(n):
        x, y = at(i)
        b.append('<g class="e s%d"><use href="#env" transform="translate(%.1f %.1f) scale(%.4f)"/></g>' % (int(i * slots / n), x, y, k))
    for j, i in enumerate(lit):
        x, y = at(i)
        b.append('<rect class="r r%d" x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="%.1f" fill="none" stroke="%s" stroke-width="3" opacity="0"/>'
                 % (j, x, y, ew, eh, 5 * k, AMBER))
        b.append('<g class="y y%d"><use href="#lit" transform="translate(%.1f %.1f) scale(%.4f)"/></g>' % (j, x, y, k))
    third = gw / 3
    figures = ((n, "tailored applications", TEXT), (tracked, "roles tracked", PERI), (interviews, "interview" if interviews == 1 else "interviews", AMBER))
    for i, (num, label, col) in enumerate(figures):
        x = "%.1f" % (gx0 + third * (i + .5))
        b.append('<g class="f f%d">%s%s</g>' % (i, txt(x, "%.0f" % ny, str(num), 60, col, 800, anchor="middle", ls=-1.5),
                                                txt(x, "%.0f" % (ny + 32), label, 20, TEXT, anchor="middle", op=.78)))
    desc = "%d envelopes, one for each tailored application sent. %d roles tracked. %s" % (
        n, tracked, "1 lights up in amber as an interview." if interviews == 1 else "%d light up in amber as interviews." % interviews)
    return frame(W, H, "Tailored applications, one envelope each", desc, "".join(css), defs, "\n".join(b),
                 glow_at=("1", "0"), border=True)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    made = (("hero", hero()), ("route", route()), ("pack", pack()), ("run", run(NUMBERS["run"])),
            ("applications", applications(**NUMBERS["applications"])), ("scout", scout_tile()), ("scout_flat", scout_tile(flat=True)))
    for name, s in made:
        with open(os.path.join(out, name + ".svg"), "w", encoding="utf-8") as f:
            f.write(s)
        print(name, len(s.encode("utf-8")), "bytes")
