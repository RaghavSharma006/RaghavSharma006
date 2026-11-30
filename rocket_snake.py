#!/usr/bin/env python3
"""Rocket Snake v9: a retro side-scrolling rocket game built from the
user's GitHub contribution grid - NOT the snake game.

The rocket keeps flying horizontally (left to right, never stopping) and
steers up and down to hunt the asteroids, like the old retro shooters.
It ALWAYS faces right and ONLY kills asteroids in front of it - never
below or above. Movement is axis-aligned, like the classics: when it
goes horizontal it ONLY goes horizontal, when it goes vertical it ONLY
goes vertical - never diagonal. Turns are rounded so the flight is
smooth, never jaggy.

Detection: the rocket spots the next column's asteroids from up to
250px away (about 12 columns, ~2 seconds of flight) and starts moving
up or down toward them right away - it does not wait until it is on top
of them. It lines up early, cruises in at the asteroid's row, and only
then fires forward from close range (~60px).

Game feel: the loop is seamless - the rocket fades out as it leaves
the right edge and fades back in on the left, so there is no teleport
pop. Each burst throws out three sparks, a live score counter and a
progress bar track the kills in a HUD strip along the bottom, "ALL
CLEAR" flashes when the last rock bursts, and shooting stars streak
across the sky. Monochrome, as ever.

How a column is cleared: the rocket flies right to a firing position
about 60px short of the column, then strafes up and down at that spot
- still facing right - firing forward at each asteroid in the column as
it lines up with it. Each rock bursts (white flash + fading ring) just
before the rocket flies through the cleared column. Bullets only ever
travel forward, horizontally.

Each contribution day is a small grey asteroid (size by level 1-4); empty
days are faint dots. Month labels sit above the columns (centred on each
month's span, never colliding) and all 7 weekday labels sit on the left,
so any cell's month/day can be read off. Today's cell gets a dashed ring.
Monochrome - no colour. Regenerates daily via
.github/workflows/rocket-snake.yml. Stdlib only.

Usage: python3 rocket_snake.py [--user USERNAME] [--out rocket-snake.svg]
"""
import argparse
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
ROCKET_SPEED = 110.0  # px per second, always flying right
BULLET_SPEED = 400.0  # px per second, nose to rock
FIRE_DIST = 60.0      # nose-to-asteroid distance when firing (close!)
NOSE_OFFSET = 26.0    # rocket nose ahead of its centre (scale 0.7)
ROCKET_SCALE = 0.7
CORNER_R = 8.0        # rounded-corner radius for smooth turns
DETECT_DIST = 250.0   # how far ahead the rocket spots the next column
                      # and starts moving up/down toward it (px)

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) rocket-snake/8.0"}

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
    # otherwise the keyTimes go out of order (very short flights).
    e = max(0.0002, min(0.002, (f1 - f0) / 3.0))
    values, keys = _deduped([(0.0, "0"), (f0, "0"), (f0 + e, "1"),
                             (f1, "1"), (f1 + e, "0"), (1.0, "0")])
    return (f'<animate attributeName="opacity" values="{values}" '
            f'keyTimes="{keys}" dur="{dur:.1f}s" repeatCount="indefinite"/>')


def rounded_path(pts, radius=CORNER_R):
    """Axis-aligned polyline -> (svg path d with rounded corners,
    dense polyline sampling the smoothed path for arc-length timing)."""
    clean = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 0.01:
            clean.append(p)
    pts = clean
    d = f"M {pts[0][0]:.1f} {pts[0][1]:.1f}"
    dense = [pts[0]]
    for i in range(1, len(pts) - 1):
        p_prev, p_cur, p_nxt = pts[i - 1], pts[i], pts[i + 1]
        v1 = (p_cur[0] - p_prev[0], p_cur[1] - p_prev[1])
        l1 = math.hypot(*v1) or 1.0
        u1 = (v1[0] / l1, v1[1] / l1)
        v2 = (p_nxt[0] - p_cur[0], p_nxt[1] - p_cur[1])
        l2 = math.hypot(*v2) or 1.0
        u2 = (v2[0] / l2, v2[1] / l2)
        r = min(radius, l1 / 2, l2 / 2)
        a = (p_cur[0] - u1[0] * r, p_cur[1] - u1[1] * r)
        b = (p_cur[0] + u2[0] * r, p_cur[1] + u2[1] * r)
        d += (f" L {a[0]:.1f} {a[1]:.1f} Q {p_cur[0]:.1f} {p_cur[1]:.1f} "
              f"{b[0]:.1f} {b[1]:.1f}")
        dense.append(a)
        for j in range(1, 9):
            t = j / 8
            x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * p_cur[0] + t * t * b[0]
            y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * p_cur[1] + t * t * b[1]
            dense.append((x, y))
    d += f" L {pts[-1][0]:.1f} {pts[-1][1]:.1f}"
    dense.append(pts[-1])
    return d, dense


def build(user, out_path):
    cells = fetch_cells(user)
    ncols = max(c for c, _ in cells) + 1
    width = MARGIN_LEFT + ncols * PITCH + MARGIN_RIGHT
    HUD_H = 18            # HUD strip along the bottom (score + bar)
    height = MARGIN_TOP + 7 * PITCH + MARGIN_RIGHT + HUD_H

    def cx(col):
        return MARGIN_LEFT + col * PITCH + CELL / 2

    def cy(row):
        return MARGIN_TOP + row * PITCH + CELL / 2

    # Flight plan, axis-aligned only. The rocket spots the next column's
    # asteroids DETECT_DIST ahead and starts moving up/down toward them
    # right away (as early as just after clearing the previous column),
    # then cruises in at the asteroid's row and fires forward from close
    # range. At the firing position it strafes through the column's
    # remaining asteroid rows, still facing right. Never diagonal, never
    # a vertical shot.
    asteroid_cols = sorted({c for (c, _), (_, lv) in cells.items()
                            if lv > 0})
    first_row = min(r for (c, r), (_, lv) in cells.items()
                    if c == asteroid_cols[0] and lv > 0)
    fx_first = cx(asteroid_cols[0]) - FIRE_DIST - NOSE_OFFSET
    pts = [(fx_first - 40, cy(first_row))]
    cur_y = cy(first_row)
    prev_x = fx_first - 40
    leads = []
    for col in asteroid_cols:
        fx = cx(col) - FIRE_DIST - NOSE_OFFSET
        rows = sorted(r for (c, r), (_, lv) in cells.items()
                      if c == col and lv > 0)
        lo, hi = rows[0], rows[-1]
        # Start moving up/down toward this column as early as the
        # detection range allows (or right after the previous column).
        x_move = max(prev_x + 10, cx(col) - DETECT_DIST)
        leads.append(cx(col) - x_move)
        if abs(cur_y - cy(lo)) <= abs(cur_y - cy(hi)):
            first, second = lo, hi
        else:
            first, second = hi, lo
        pts.append((x_move, cur_y))
        pts.append((x_move, cy(first)))
        cur_y = cy(first)
        pts.append((fx, cur_y))
        if cy(second) != cur_y:
            pts.append((fx, cy(second)))
            cur_y = cy(second)
        prev_x = fx
    pts.append((cx(ncols - 1) + 90, cur_y))

    path_d, path_pts = rounded_path(pts)
    dists = [0.0]
    for (x0, y0), (x1, y1) in zip(path_pts, path_pts[1:]):
        dists.append(dists[-1] + math.hypot(x1 - x0, y1 - y0))
    total = dists[-1]
    dur = total / ROCKET_SPEED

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

    def nearest_s(x, y):
        """Arc length of the closest point ON the path to (x, y).
        Projects onto every segment - a nearest-vertex search is wrong
        on long straight runs, where vertices are far apart."""
        best_s, best_d2 = 0.0, float("inf")
        for i in range(len(path_pts) - 1):
            (x0, y0), (x1, y1) = path_pts[i], path_pts[i + 1]
            dx, dy = x1 - x0, y1 - y0
            seg2 = dx * dx + dy * dy
            t = 0.0 if seg2 == 0 else clamp(((x - x0) * dx + (y - y0) * dy)
                                            / seg2, 0.0, 1.0)
            px, py = x0 + dx * t, y0 + dy * t
            d2 = (px - x) ** 2 + (py - y) ** 2
            if d2 < best_d2:
                best_d2 = d2
                best_s = dists[i] + math.sqrt(seg2) * t
        return best_s

    # One bullet per asteroid, always forward and horizontal: the rocket
    # fires when its centre reaches the firing position (fx, asteroid
    # row), so its nose - always pointing right - is FIRE_DIST short of
    # the rock. The bullet flies straight right, 60px, and the rock
    # bursts on impact.
    bullets = []   # (nose_xy, rock_xy, f_fire, f_blast)
    blast = {}
    for (col, row), (_, level) in sorted(cells.items()):
        if level == 0:
            continue
        x, y = cx(col), cy(row)
        fx = x - FIRE_DIST - NOSE_OFFSET
        s_fire = nearest_s(fx, y)
        t_fire = max(0.02, s_fire / ROCKET_SPEED)
        px, py, _, _ = point_at(ROCKET_SPEED * t_fire)
        # The bullet starts at the nose, on the asteroid's row, so the
        # shot is exactly horizontal: the rocket's centre can sit a few
        # px off the row where the flight path rounds a corner, and that
        # must never tilt the bullet up or down.
        nose = (px + NOSE_OFFSET, y)  # rocket always faces right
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

    # Shooting stars: two streaks across the sky, one early in the
    # loop and one halfway through. Drawn before the cells so the grid
    # passes over them.
    for (sx0, sy0, sx1, sy1, f0, f1) in [
            (60, 14, 340, 66, 0.12, 0.165),
            (740, 10, 1020, 70, 0.52, 0.565)]:
        vals, keys = _deduped([(0.0, "0"), (f0, "0"),
                                (f0 + 0.004, "0.9"), (f1 - 0.004, "0.9"),
                                (f1, "0"), (1.0, "0")])
        p.append(f'<g opacity="0"><animate attributeName="opacity" '
                 f'values="{vals}" keyTimes="{keys}" dur="{dur:.1f}s" '
                 f'repeatCount="indefinite"/><line x1="0" y1="0" x2="36" '
                 f'y2="11" stroke="#ffffff" stroke-width="1.5" '
                 f'stroke-linecap="round"><animateTransform '
                 f'attributeName="transform" type="translate" '
                 f'values="{sx0} {sy0};{sx0} {sy0};{sx1} {sy1};{sx1} {sy1}" '
                 f'keyTimes="0;{f0:.4f};{f1:.4f};1" dur="{dur:.1f}s" '
                 f'repeatCount="indefinite"/></line></g>')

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

    # Burst sparks: three per asteroid, flying out radially as the rock
    # bursts and fading fast, so the kill reads as an explosion, not a pop.
    for idx, ((col, row), f) in enumerate(sorted(blast.items())):
        x, y = cx(col), cy(row)
        base = (idx * 137.5) % 360
        for k in range(3):
            ang = math.radians(base + k * 120)
            ln = 12 + k * 3
            dx, dy = ln * math.cos(ang), ln * math.sin(ang)
            mv_vals, mv_keys = _deduped([(0.0, "0"), (f, "0"),
                                         (f + 0.02, "1"), (1.0, "1")])
            op_vals, op_keys = _deduped([(0.0, "0"), (f, "1"),
                                         (f + 0.02, "0"), (1.0, "0")])
            p.append(f'<g opacity="0"><animate attributeName="opacity" '
                     f'values="{op_vals}" keyTimes="{op_keys}" '
                     f'dur="{dur:.1f}s" repeatCount="indefinite"/>'
                     f'<g><animateMotion dur="{dur:.1f}s" '
                     f'repeatCount="indefinite" calcMode="linear" '
                     f'path="M {x:.1f} {y:.1f} L {x + dx:.1f} {y + dy:.1f}" '
                     f'keyPoints="{mv_vals}" keyTimes="{mv_keys}"/>'
                     f'<circle r="1.7" fill="#e5e7eb"/></g></g>')

    # Bullets: always a straight horizontal shot to the right.
    for (nx, ny), (rx, ry), f0, f1 in bullets:
        kp_vals, kp_keys = _deduped([(0.0, "0"), (f0, "0"), (f1, "1"),
                                     (1.0, "1")])
        p.append(f'<g opacity="0">{window_anim(f0, f1, dur)}'
                 f'<g><animateMotion dur="{dur:.1f}s" '
                 f'repeatCount="indefinite" calcMode="linear" '
                 f'path="M {nx:.1f} {ny:.1f} L {rx:.1f} {ry:.1f}" '
                 f'keyPoints="{kp_vals}" keyTimes="{kp_keys}"/>'
                 f'<rect x="-9" y="-2" width="18" height="4" rx="2" '
                 f'fill="#ffffff"/><circle r="3" fill="#ffffff" '
                 f'opacity="0.85"/></g></g>')

    # Rocket: always facing right (no rotate), flying the flight plan.
    # Seamless loop: it fades out as it leaves the right edge and fades
    # back in on the left, so the restart has no teleport pop.
    f_in = clamp(50.0 / total, 0.002, 0.2)
    f_out = clamp((total - 80.0) / total, 0.8, 0.998)
    fade_vals, fade_keys = _deduped([(0.0, "0"), (f_in, "1"),
                                     (f_out, "1"), (1.0, "0")])
    p.append(f'''<g><animate attributeName="opacity" values="{fade_vals}" keyTimes="{fade_keys}" dur="{dur:.1f}s" repeatCount="indefinite"/><animateMotion dur="{dur:.1f}s" repeatCount="indefinite" path="{path_d}"/>
<g transform="scale({ROCKET_SCALE})">
<path d="M -30 -4 L -52 0 L -30 4 Z" fill="#e5e7eb"><animate attributeName="opacity" values="0.4;1;0.4" dur="0.35s" repeatCount="indefinite"/></path>
<path d="M -28 -7 L 12 -14 L 38 0 L 12 14 L -28 7 Z" fill="#f3f4f6"/>
<path d="M -16 -7 L -30 -24 L -8 -9 Z" fill="#d1d5db"/>
<path d="M -16 7 L -30 24 L -8 9 Z" fill="#d1d5db"/>
<rect x="-32" y="-5" width="6" height="10" fill="#6b7280"/>
<ellipse cx="10" cy="-3" rx="8" ry="4" fill="#9ca3af"/>
</g></g>''')
    # HUD strip: live score counter, progress bar that fills at each
    # kill, and an ALL CLEAR flash when the last rock bursts.
    blast_fs = sorted(blast.values())
    n_ast = len(blast_fs)
    for n in range(n_ast + 1):
        if n == 0:
            pts_w = [(0.0, "1"), (blast_fs[0], "0"), (1.0, "0")]
        else:
            f_start = blast_fs[n - 1]
            f_end = blast_fs[n] if n < n_ast else 1.0
            pts_w = [(0.0, "0"), (f_start, "1"), (f_end, "0"), (1.0, "0")]
        s_vals, s_keys = _deduped(pts_w)
        p.append(f'<text x="8" y="{MARGIN_TOP + 7 * PITCH + MARGIN_RIGHT + 13}" '
                 f'text-anchor="start" font-family="Segoe UI, Helvetica, Arial, sans-serif" '
                 f'font-size="11" fill="#d1d5db" opacity="0">'
                 f'<animate attributeName="opacity" values="{s_vals}" '
                 f'keyTimes="{s_keys}" dur="{dur:.1f}s" '
                 f'repeatCount="indefinite"/>SCORE: {n}/{n_ast}</text>')
    bar_x = 110
    bar_y = MARGIN_TOP + 7 * PITCH + MARGIN_RIGHT + 7
    bar_w = width - 8 - bar_x
    p.append(f'<rect x="{bar_x}" y="{bar_y}" width="{bar_w}" height="5" rx="2.5" fill="#262626"/>')
    b_vals, b_keys = _deduped([(0.0, "0")] +
                              [(f, f"{bar_w * (k + 1) / n_ast:.1f}")
                               for k, f in enumerate(blast_fs)] +
                              [(1.0, f"{bar_w}")])
    p.append(f'<rect x="{bar_x}" y="{bar_y}" width="0" height="5" rx="2.5" fill="#e5e7eb">'
             f'<animate attributeName="width" values="{b_vals}" '
             f'keyTimes="{b_keys}" dur="{dur:.1f}s" repeatCount="indefinite"/></rect>')
    f_last = blast_fs[-1]
    f_show = min(f_last, 0.985)
    ac_vals, ac_keys = _deduped([(0.0, "0"), (f_show, "1"),
                                 (0.995, "1"), (1.0, "0")])
    p.append(f'<text x="{width / 2:.1f}" y="100" text-anchor="middle" '
             f'font-family="Segoe UI, Helvetica, Arial, sans-serif" '
             f'font-size="22" font-weight="bold" letter-spacing="3" '
             f'fill="#ffffff" opacity="0"><animate attributeName="opacity" '
             f'values="{ac_vals}" keyTimes="{ac_keys}" dur="{dur:.1f}s" '
             f'repeatCount="indefinite"/>ALL CLEAR</text>')
    p.append('</svg>')

    with open(out_path, "w") as fh:
        fh.write("\n".join(p))
    n_asteroids = sum(1 for _, lv in cells.values() if lv > 0)
    print(f"wrote {out_path}: {ncols} weeks, {n_asteroids} asteroids, "
          f"{len(bullets)} bullets, path {total:.0f}px, loop {dur:.1f}s, "
          f"detection lead {min(leads):.0f}-{max(leads):.0f}px, "
          f"HUD score+bar, {3 * n_asteroids} sparks, 2 shooting stars")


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
