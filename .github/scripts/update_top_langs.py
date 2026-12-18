#!/usr/bin/env python3
"""Generate a crimson-themed Top Languages SVG card including public forked repos."""

from __future__ import annotations

import html
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

USERNAME = os.environ.get("GITHUB_USERNAME", "kagefortysix")
TOKEN = os.environ.get("GITHUB_TOKEN", "")
OUT_PATH = Path(os.environ.get("OUT_PATH", "assets/top-langs.svg"))
MAX_LANGS = 6

# Official GitHub Linguist colors for common languages (fallback: crimson accent)
LANG_COLORS = {
    "Kotlin": "#A97BFF",
    "C++": "#F34B7D",
    "Rust": "#DEA584",
    "Python": "#3572A5",
    "C": "#555555",
    "TypeScript": "#3178C6",
    "JavaScript": "#F1E05A",
    "Go": "#00ADD8",
    "Java": "#B07219",
    "C#": "#178600",
    "HTML": "#E34C26",
    "CSS": "#563D7C",
    "Shell": "#89E051",
    "PowerShell": "#012456",
    "CMake": "#DA3434",
    "QML": "#44A51C",
    "GLSL": "#5686A5",
    "Dart": "#00B4AB",
    "Swift": "#F05138",
    "Ruby": "#701516",
    "PHP": "#4F5D95",
    "Lua": "#000080",
    "Vue": "#41B883",
    "Svelte": "#FF3E00",
    "Nix": "#7E7EFF",
    "Fluent": "#FF4D5A",
}


def api_get(url: str) -> object:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "kagefortysix-top-langs",
    }
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_language_totals(username: str) -> dict[str, int]:
    totals: dict[str, int] = {}
    page = 1
    while True:
        repos = api_get(
            f"https://api.github.com/users/{username}/repos?type=owner&per_page=100&page={page}"
        )
        if not repos:
            break
        for repo in repos:
            # Public repos only (includes both original repos and forks)
            if repo.get("private"):
                continue
            langs_url = repo.get("languages_url")
            if not langs_url:
                continue
            try:
                langs = api_get(langs_url)
            except urllib.error.HTTPError as exc:
                print(
                    f"Skipping {repo.get('name', 'unknown')} (HTTP {exc.code})",
                    file=sys.stderr,
                )
                continue
            for lang, size in langs.items():
                totals[lang] = totals.get(lang, 0) + int(size)
        if len(repos) < 100:
            break
        page += 1
    return totals


def render_svg(totals: dict[str, int]) -> str:
    sorted_langs = sorted(totals.items(), key=lambda item: item[1], reverse=True)
    top_langs = sorted_langs[:MAX_LANGS]
    top_total = sum(size for _, size in top_langs) or 1

    width = 320
    height = 165
    bar_x = 25
    bar_y = 50
    bar_w = width - 50
    bar_h = 8

    # Stacked progress bar segments
    bar_segments = []
    curr_x = 0.0
    for lang, size in top_langs:
        seg_w = (size / top_total) * bar_w
        color = LANG_COLORS.get(lang, "#FF4D5A")
        bar_segments.append(
            f'      <rect x="{curr_x:.2f}" y="0" width="{max(seg_w, 0.5):.2f}" height="{bar_h}" fill="{color}" />'
        )
        curr_x += seg_w

    # 2-column legend (3 rows x 2 columns)
    legend_items = []
    col_x = [25, 175]
    start_y = 84
    row_gap = 24
    for idx, (lang, size) in enumerate(top_langs):
        col = idx % 2
        row = idx // 2
        x = col_x[col]
        y = start_y + row * row_gap
        pct = (size / top_total) * 100.0
        color = LANG_COLORS.get(lang, "#FF4D5A")
        safe_lang = html.escape(lang)
        legend_items.append(
            f'  <g transform="translate({x}, {y})">\n'
            f'    <circle cx="5" cy="-4" r="5" fill="{color}" />\n'
            f'    <text x="16" y="0" class="lang-name">{safe_lang} {pct:.1f}%</text>\n'
            f'  </g>'
        )

    bar_svg = "\n".join(bar_segments)
    legend_svg = "\n".join(legend_items)

    return f'''<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Most Used Languages (including forks)">
  <style>
    .header {{
      font: 600 17px 'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif;
      fill: #ff4d5a;
    }}
    .sub {{
      font: 400 10.5px 'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif;
      fill: #9e8c90;
    }}
    .lang-name {{
      font: 400 12px 'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif;
      fill: #f1e8e9;
    }}
  </style>
  <defs>
    <clipPath id="bar-clip">
      <rect x="0" y="0" width="{bar_w}" height="{bar_h}" rx="4" />
    </clipPath>
  </defs>

  <rect width="{width}" height="{height}" rx="4.5" fill="#141013" />

  <text x="25" y="33" class="header">Most Used Languages</text>
  <text x="{width - 25}" y="33" text-anchor="end" class="sub">incl. forks</text>

  <g transform="translate({bar_x}, {bar_y})" clip-path="url(#bar-clip)">
    <rect x="0" y="0" width="{bar_w}" height="{bar_h}" fill="#2a1d21" />
{bar_svg}
  </g>

{legend_svg}
</svg>
'''


def main() -> int:
    try:
        totals = fetch_language_totals(USERNAME)
    except urllib.error.URLError as exc:
        print(f"Failed to fetch GitHub languages: {exc}", file=sys.stderr)
        return 1

    if not totals:
        print("No language data found.", file=sys.stderr)
        return 1

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(render_svg(totals), encoding="utf-8")
    top_preview = ", ".join(
        f"{k}" for k, _ in sorted(totals.items(), key=lambda x: x[1], reverse=True)[:MAX_LANGS]
    )
    print(f"Generated {OUT_PATH} ({top_preview})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
