#!/usr/bin/env python3
"""Rocket Snake: build an animated SVG of a rocket blasting through the
user's GitHub contribution grid.

Each contribution day is a small asteroid; a rocket flies a serpentine path
through the whole grid and blasts each asteroid as it passes (white flash +
fading ring, monochrome - no colour). Empty days are faint dots. Regenerates
daily via .github/workflows/rocket-snake.yml. Stdlib only.

Usage: python3 rocket_snake.py [--user USERNAME] [--out rocket-snake.svg]
"""
import argparse
import math
import random
import re
import sys
import urllib.request
from datetime import date

CELL = 16          # asteroid cell size (px)
GAP = 5            # gap between cells (px)
PITCH = CELL + GAP
MARGIN_X = 12
MARGIN_TOP = 26    # room for month labels
MARGIN_BOTTOM = 12
ROCKET_SPEED = 170.0  # px per second along the path

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) rocket-snake/1.0"}

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
          "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
RADIUS = {1: 5.0, 2: 6.5, 3: 8.0, 4: 9.0}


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


def vanish_anim(f, dur):
    """Opacity animation: asteroid stays visible until the rocket reaches it,
    then vanishes and stays gone for the rest of the loop."""
    vf = clamp(f, 0.002, 0.997)
    vf2 = vf + 0.004
    if vf2 >= 1.0:
        values, keys = "1;1;0", f"0;{vf:.4f};1"
    else:
        values, keys = "1;1;0;0", f"0;{vf:.4f};{vf2:.4f};1"
    return (f'<animate attributeName="opacity" values="{values}" '
            f'keyTimes="{keys}" dur="{dur:.1f}s" repeatCount="indefinite"/>')


def flash_anim(f, dur, peak="0.9"):
    """Opacity animation: one flash per loop, centred on fraction f."""
    fa, fb = max(f - 0.006, 0.0), min(f + 0.012, 1.0)
    pts = [(0.0, "0"), (fa, "0"), (f, peak), (fb, "0"), (1.0, "0")]
    seen, vals, keys = set(), [], []
    for t, v in pts:
        t = round(t, 4)
        if t in seen:
            continue
        seen.add(t)
        vals.append(v)
        keys.append(f"{t:.4f}")
    return (f'<animate attributeName="opacity" values="{";".join(vals)}" '
            f'keyTimes="{";".join(keys)}" dur="{dur:.1f}s" '
            f'repeatCount="indefinite"/>')


def build(user, out_path):
    cells = fetch_cells(user)
    ncols = max(c for c, _ in cells) + 1
    width = MARGIN_X * 2 + ncols * PITCH
    height = MARGIN_TOP + 7 * PITCH + MARGIN_BOTTOM

    def cx(col):
        return MARGIN_X + col * PITCH + CELL / 2

    def cy(row):
        return MARGIN_TOP + row * PITCH + CELL / 2

    # Serpentine path through every existing cell, column by column.
    path_pts = []
    for col in range(ncols):
        rows = sorted(r for (c, r) in cells if c == col)
        if col % 2 == 1:
            rows = rows[::-1]
        path_pts += [(cx(col), cy(r)) for r in rows]
    path_d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in path_pts)

    # Cumulative distance along the path, per point.
    dists = [0.0]
    for (x0, y0), (x1, y1) in zip(path_pts, path_pts[1:]):
        dists.append(dists[-1] + math.hypot(x1 - x0, y1 - y0))
    total = dists[-1]
    dur = clamp(total / ROCKET_SPEED, 30.0, 90.0)

    # Blast fraction for each asteroid cell (keyed by its path index).
    blast = {}
    for i, (x, y) in enumerate(path_pts):
        col = round((x - MARGIN_X - CELL / 2) / PITCH)
        row = round((y - MARGIN_TOP - CELL / 2) / PITCH)
        if cells.get((col, row), (None, 0))[1] > 0:
            blast[(col, row)] = dists[i] / total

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

    # Month labels above the columns where the month changes.
    prev_month = None
    for col in range(ncols):
        col_days = [(r, cells[(col, r)][0]) for r in range(7)
                    if (col, r) in cells]
        if not col_days:
            continue
        first = min(d for _, d in col_days)
        if first.month != prev_month:
            prev_month = first.month
            p.append(f'<text x="{cx(col):.1f}" y="17" text-anchor="middle" '
                     f'font-family="Segoe UI, Helvetica, Arial, sans-serif" '
                     f'font-size="11" fill="#6b7280">'
                     f'{MONTHS[first.month - 1]}</text>')

    # Empty days: faint dots. Contribution days: asteroids + blast effects.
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
        # Blast flash + fading ring at the moment the rocket arrives.
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 5:.1f}" '
                 f'fill="#ffffff" opacity="0">{flash_anim(f, dur)}</circle>')
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 9:.1f}" '
                 f'fill="none" stroke="#e5e7eb" stroke-width="1.5" '
                 f'opacity="0">{flash_anim(f, dur, peak="0.7")}</circle>')

    # Rocket flying the serpentine path, firing as it goes.
    p.append(f'''<g><animateMotion dur="{dur:.1f}s" repeatCount="indefinite" rotate="auto" path="{path_d}"/>
<g transform="scale(0.8)">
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
          f"path {total:.0f}px, duration {dur:.1f}s")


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
