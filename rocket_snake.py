#!/usr/bin/env python3
"""Rocket Snake v5: a retro side-scrolling rocket game built from the
user's GitHub contribution grid - NOT the snake game.

The rocket keeps flying horizontally (left to right, never stopping) and
steers up and down to hunt the asteroids, like the old retro shooters:
its flight path weaves between the columns that have asteroids, dipping
and climbing as it goes. When its nose is ~120px from a rock it fires a
bullet at it, and the rock bursts (white flash + fading ring) just before
the rocket flies through the cleared cell.

Each contribution day is a small grey asteroid (size by level 1-4); empty
days are faint dots. Month labels sit above the columns (centred on each
month's span, never colliding) and all 7 weekday labels sit on the left,
so any cell's month/day can be read off. Today's cell gets a dashed ring.
Monochrome - no colour. Regenerates daily via
.github/workflows/rocket-snake.yml. Stdlib only.

Usage: python3 rocket_snake.py [--user USERNAME] [--out rocket-snake.svg]
"""
import argparse
import bisect
import math
import random
import re
import sys
import urllib.request
from collections import defaultdict
from datetime import date

CELL = 16          # asteroid cell size (px)
GAP = 5            # gap between cells (px)
PITCH = CELL + GAP
MARGIN_LEFT = 42   # room for weekday labels
MARGIN_RIGHT = 12
MARGIN_TOP = 26    # room for month labels
ROCKET_SPEED = 90.0   # px per second, always flying right
BULLET_SPEED = 500.0  # px per second, nose to rock
FIRE_DIST = 120.0     # nose-to-asteroid path distance when firing
NOSE_OFFSET = 26.0    # rocket nose ahead of its centre (scale 0.7)
ROCKET_SCALE = 0.7
SINE_AMP = 7.0        # extra up-down weave on the flight path
SINE_PERIOD = 300.0

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) rocket-snake/5.0"}

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
          "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
RADIUS = {1: 5.0, 2: 6.5, 3: 8.0, 4: 9.0}
WEEKDAYS = {0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed",
            4: "Thu", 5: "Fri", 6: "Sat"}


def fetch_cells(user):
    url = f"https://github.com/users/{user}/contributions"
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as resp:
        html = resp.read().decode("utf-8", "replace")
    cells = {}
    for tag in re.findall(r"<td[^>]*data-date=\"[^\"]+\"[^>]*>", html, re.S):
        m_date = re.search(r'data-date="([^"]+)"', tag)
        m_id = re.search(r"contribution-day-component-(\d+)-(\d+)", tag)
        m_lv = re.search(r'data-level="(\d)"', tag)
        if not (m_date and m_id and m_lv):
            continue
        y, mo, d = map(int, m_date.group(1).split("-"))
        row, col = int(m_id.group(1)), int(m_id.group(2))
        cells[(col, row)] = (date(y, mo, d), int(m_lv.group(1)))
    if len(cells) < 300:
        raise SystemExit(f"parsed only {len(cells)} cells - page layout changed?")
    return cells


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _deduped(points):
    """points: list of (time, value). Drop duplicate times, keep first."""
    seen, vals, keys = set(), [], []
    for t, v in points:
        t = round(float(t), 4)
        if t in seen:
            continue
        seen.add(t)
        vals.append(v)
        keys.append(f"{t:.4f}")
    return ";".join(vals), ";".join(keys)


def vanish_anim(f, dur):
    """Asteroid stays visible until the bullet reaches it, then vanishes."""
    vf = clamp(f, 0.002, 0.997)
    vf2 = vf + 0.004
    if vf2 >= 1.0:
        values, keys = "1;1;0", f"0;{vf:.4f};1"
    else:
        values, keys = "1;1;0;0", f"0;{vf:.4f};{vf2:.4f};1"
    return (f'<animate attributeName="opacity" values="{values}" '
            f'keyTimes="{keys}" dur="{dur:.1f}s" repeatCount="indefinite"/>')


def flash_anim(f, dur, peak="0.9"):
    """One flash per loop, centred on fraction f."""
    fa, fb = max(f - 0.006, 0.0), min(f + 0.012, 1.0)
    values, keys = _deduped([(0.0, "0"), (fa, "0"), (f, peak),
                             (fb, "0"), (1.0, "0")])
    return (f'<animate attributeName="opacity" values="{values}" '
            f'keyTimes="{keys}" dur="{dur:.1f}s" repeatCount="indefinite"/>')


def window_anim(f0, f1, dur):
    """Opacity 1 only while the bullet is flying, between f0 and f1."""
    # Ramp epsilon must stay smaller than the flight window itself,
    # otherwise the keyTimes go out of order (short corner-cut flights).
    e = max(0.0002, min(0.002, (f1 - f0) / 3.0))
    values, keys = _deduped([(0.0, "0"), (f0, "0"), (f0 + e, "1"),
                             (f1, "1"), (f1 + e, "0"), (1.0, "0")])
    return (f'<animate attributeName="opacity" values="{values}" '
            f'keyTimes="{keys}" dur="{dur:.1f}s" repeatCount="indefinite"/>')


def catmull_rom(p0, p1, p2, p3, n=12):
    """Sample a Catmull-Rom segment p1->p2 (t in (0, 1])."""
    pts = []
    for i in range(1, n + 1):
        t = i / n
        t2, t3 = t * t, t * t * t
        x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
                   (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
                   (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
        y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
                   (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
                   (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        pts.append((x, y))
    return pts


def build(user, out_path):
    cells = fetch_cells(user)
    ncols = max(c for c, _ in cells) + 1
    width = MARGIN_LEFT + ncols * PITCH + MARGIN_RIGHT
    height = MARGIN_TOP + 7 * PITCH + MARGIN_RIGHT

    def cx(col):
        return MARGIN_LEFT + col * PITCH + CELL / 2

    def cy(row):
        return MARGIN_TOP + row * PITCH + CELL / 2

    # Flight path: one control point per column. Columns with asteroids
    # pull the rocket to their height; empty columns interpolate, so the
    # rocket weaves up and down as it flies right. A gentle sine keeps it
    # moving even across long empty stretches.
    targets = {}
    for col in range(ncols):
        rows = [r for (c, r), (_, lv) in cells.items()
                if c == col and lv > 0]
        if rows:
            targets[col] = sum(cy(r) for r in rows) / len(rows)

    def target_y(col):
        if col in targets:
            return targets[col]
        prev = max([c for c in targets if c < col], default=None)
        nxt = min([c for c in targets if c > col], default=None)
        if prev is None:
            return targets[nxt]
        if nxt is None:
            return targets[prev]
        t = (col - prev) / (nxt - prev)
        return targets[prev] * (1 - t) + targets[nxt] * t

    ctrl = []
    for col in range(ncols):
        x = cx(col)
        y = target_y(col) + SINE_AMP * math.sin(2 * math.pi * x / SINE_PERIOD)
        ctrl.append((x, y))

    path_pts = [ctrl[0]]
    for i in range(len(ctrl) - 1):
        p0 = ctrl[i - 1] if i > 0 else ctrl[0]
        p1, p2 = ctrl[i], ctrl[i + 1]
        p3 = ctrl[i + 2] if i + 2 < len(ctrl) else ctrl[-1]
        path_pts += catmull_rom(p0, p1, p2, p3)
    path_d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in path_pts)

    dists = [0.0]
    for (x0, y0), (x1, y1) in zip(path_pts, path_pts[1:]):
        dists.append(dists[-1] + math.hypot(x1 - x0, y1 - y0))
    total = dists[-1]
    dur = total / ROCKET_SPEED
    xs = [x for x, _ in path_pts]

    def point_at(s):
        """Position + unit direction at arc length s along the path."""
        s = clamp(s, 0.0, total)
        i = 0
        while i < len(dists) - 2 and dists[i + 1] < s:
            i += 1
        (x0, y0), (x1, y1) = path_pts[i], path_pts[i + 1]
        seg = dists[i + 1] - dists[i] or 1.0
        t = (s - dists[i]) / seg
        dx, dy = x1 - x0, y1 - y0
        norm = math.hypot(dx, dy) or 1.0
        return (x0 + dx * t, y0 + dy * t, dx / norm, dy / norm)

    # One bullet per asteroid: fired when the nose is FIRE_DIST away
    # along the flight path, arriving just before the rocket flies past.
    bullets = []   # (nose_xy, rock_xy, f_fire, f_blast)
    blast = {}
    for (col, row), (_, level) in sorted(cells.items()):
        if level == 0:
            continue
        x, y = cx(col), cy(row)
        idx = bisect.bisect_left(xs, x)
        idx = clamp(idx, 0, len(dists) - 1)
        s_ast = dists[idx]
        t_fire = max(0.05, (s_ast - FIRE_DIST - NOSE_OFFSET) / ROCKET_SPEED)
        px, py, dx, dy = point_at(ROCKET_SPEED * t_fire)
        nose = (px + dx * NOSE_OFFSET, py + dy * NOSE_OFFSET)
        dist_b = math.hypot(x - nose[0], y - nose[1])
        t_blast = t_fire + dist_b / BULLET_SPEED
        f_blast = t_blast / dur
        blast[(col, row)] = f_blast
        bullets.append((nose, (x, y), t_fire / dur, f_blast))

    rnd = random.Random(7)
    p = []
    p.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" '
             f'height="{height}" viewBox="0 0 {width} {height}">')
    p.append(f'<rect width="{width}" height="{height}" rx="12" fill="#0d1117"/>')

    # Twinkling background stars.
    for _ in range(50):
        sx = round(rnd.uniform(6, width - 6), 1)
        sy = round(rnd.uniform(6, height - 6), 1)
        sr = round(rnd.uniform(0.7, 1.8), 1)
        sd = round(rnd.uniform(2.2, 4.5), 1)
        sb = round(rnd.uniform(0, 1.8), 1)
        p.append(f'<circle cx="{sx}" cy="{sy}" r="{sr}" fill="#ffffff">'
                 f'<animate attributeName="opacity" values="0.1;0.7;0.1" '
                 f'dur="{sd}s" begin="{sb}s" repeatCount="indefinite"/></circle>')

    # Month labels: centred on each month's column span, min 34px apart.
    by_month = defaultdict(list)
    for (col, _), (d, _) in cells.items():
        by_month[(d.year, d.month)].append(col)
    label_xs = []
    for (yr, mo) in sorted(by_month):
        cols = by_month[(yr, mo)]
        x = (cx(min(cols)) + cx(max(cols))) / 2
        if label_xs and x - label_xs[-1] < 34:
            continue
        label_xs.append(x)
        p.append(f'<text x="{x:.1f}" y="17" text-anchor="middle" '
                 f'font-family="Segoe UI, Helvetica, Arial, sans-serif" '
                 f'font-size="12" fill="#d1d5db">{MONTHS[mo - 1]}</text>')

    # Weekday labels on the left - every day, so any row can be read off.
    for row, name in WEEKDAYS.items():
        p.append(f'<text x="36" y="{cy(row) + 4:.1f}" text-anchor="end" '
                 f'font-family="Segoe UI, Helvetica, Arial, sans-serif" '
                 f'font-size="12" fill="#d1d5db">{name}</text>')

    # Cells: empty days are faint dots, contribution days are asteroids.
    for (col, row), (_, level) in sorted(cells.items()):
        x, y = cx(col), cy(row)
        if level == 0:
            p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.6" fill="#262626"/>')
            continue
        r = RADIUS[level]
        f = blast[(col, row)]
        p.append(f'<g opacity="1">{vanish_anim(f, dur)}'
                 f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#6b7280"/>'
                 f'<circle cx="{x - r * 0.3:.1f}" cy="{y - r * 0.25:.1f}" '
                 f'r="{r * 0.28:.1f}" fill="#4b5563"/>'
                 f'<circle cx="{x + r * 0.35:.1f}" cy="{y + r * 0.3:.1f}" '
                 f'r="{r * 0.2:.1f}" fill="#4b5563"/>'
                 f'<circle cx="{x + r * 0.1:.1f}" cy="{y - r * 0.5:.1f}" '
                 f'r="{r * 0.15:.1f}" fill="#9ca3af"/></g>')
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 5:.1f}" '
                 f'fill="#ffffff" opacity="0">{flash_anim(f, dur)}</circle>')
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 9:.1f}" '
                 f'fill="none" stroke="#e5e7eb" stroke-width="1.5" '
                 f'opacity="0">{flash_anim(f, dur, peak="0.7")}</circle>')

    # Dashed ring around today's cell (latest date in the data).
    today_cell = max(cells.items(), key=lambda kv: kv[1][0])[0]
    p.append(f'<circle cx="{cx(today_cell[0]):.1f}" '
             f'cy="{cy(today_cell[1]):.1f}" r="11.5" fill="none" '
             f'stroke="#ffffff" stroke-width="1" stroke-dasharray="3 3" '
             f'opacity="0.6"/>')

    # Bullets: nose to rock, one per asteroid.
    for (nx, ny), (rx, ry), f0, f1 in bullets:
        kp_vals, kp_keys = _deduped([(0.0, "0"), (f0, "0"), (f1, "1"),
                                     (1.0, "1")])
        p.append(f'<g opacity="0">{window_anim(f0, f1, dur)}'
                 f'<g><animateMotion dur="{dur:.1f}s" '
                 f'repeatCount="indefinite" rotate="auto" calcMode="linear" '
                 f'path="M {nx:.1f} {ny:.1f} L {rx:.1f} {ry:.1f}" '
                 f'keyPoints="{kp_vals}" keyTimes="{kp_keys}"/>'
                 f'<rect x="-9" y="-2" width="18" height="4" rx="2" '
                 f'fill="#ffffff"/><circle r="3" fill="#ffffff" '
                 f'opacity="0.85"/></g></g>')

    # Rocket flying right, steering up and down along the flight path.
    p.append(f'''<g><animateMotion dur="{dur:.1f}s" repeatCount="indefinite" rotate="auto" path="{path_d}"/>
<g transform="scale({ROCKET_SCALE})">
<path d="M -30 -4 L -52 0 L -30 4 Z" fill="#e5e7eb"><animate attributeName="opacity" values="0.4;1;0.4" dur="0.35s" repeatCount="indefinite"/></path>
<path d="M -28 -7 L 12 -14 L 38 0 L 12 14 L -28 7 Z" fill="#f3f4f6"/>
<path d="M -16 -7 L -30 -24 L -8 -9 Z" fill="#d1d5db"/>
<path d="M -16 7 L -30 24 L -8 9 Z" fill="#d1d5db"/>
<rect x="-32" y="-5" width="6" height="10" fill="#6b7280"/>
<ellipse cx="10" cy="-3" rx="8" ry="4" fill="#9ca3af"/>
</g></g>''')
    p.append('</svg>')

    with open(out_path, "w") as fh:
        fh.write("\n".join(p))
    n_asteroids = sum(1 for _, lv in cells.values() if lv > 0)
    print(f"wrote {out_path}: {ncols} weeks, {n_asteroids} asteroids, "
          f"{len(bullets)} bullets, path {total:.0f}px, loop {dur:.1f}s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default="RaghavSharma006")
    ap.add_argument("--out", default="rocket-snake.svg")
    args = ap.parse_args()
    try:
        build(args.user, args.out)
    except Exception as exc:  # noqa: BLE001 - CI should fail loudly
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
