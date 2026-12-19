#!/usr/bin/env python3
"""Generate matching 8-bit crimson SVG cards for GitHub Stats & Top Languages (incl. forks)."""

from __future__ import annotations

import html
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

USERNAME = os.environ.get("GITHUB_USERNAME", "kagefortysix")
TOKEN = os.environ.get("GITHUB_TOKEN", "")
ASSETS_DIR = Path(os.environ.get("ASSETS_DIR", "assets"))
FONT_JS_PATH = Path(os.environ.get("FONT_JS_PATH", "api/_font.js"))
MAX_LANGS = 6

# Official GitHub Linguist colors
LANG_COLORS = {
    "Kotlin": "#A97BFF",
    "C++": "#F34B7D",
    "Rust": "#DEA584",
    "Python": "#3572A5",
    "C": "#7A7A86",
    "TypeScript": "#3178C6",
    "JavaScript": "#F1E05A",
    "Go": "#00ADD8",
    "Java": "#B07219",
    "C#": "#178600",
    "HTML": "#E34C26",
    "CSS": "#563D7C",
    "Shell": "#89E051",
    "PowerShell": "#3B82F6",
    "CMake": "#DA3434",
    "QML": "#44A51C",
    "GLSL": "#5686A5",
    "Dart": "#00B4AB",
    "Swift": "#F05138",
    "Ruby": "#CC342D",
    "PHP": "#777BB4",
    "Lua": "#4E6BFF",
    "Vue": "#41B883",
    "Svelte": "#FF3E00",
    "Nix": "#7E7EFF",
    "Fluent": "#FF4D5A",
}


def load_font_b64() -> str:
    raw = FONT_JS_PATH.read_text(encoding="utf-8")
    m = re.search(r'"([A-Za-z0-9+/=]+)"', raw)
    if not m:
        raise RuntimeError(f"Could not extract base64 font from {FONT_JS_PATH}")
    return m.group(1)


def api_get(url: str) -> object:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "kagefortysix-8bit-cards",
    }
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def api_graphql(query: str, variables: dict[str, object]) -> dict:
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "kagefortysix-8bit-cards",
    }
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    body = json.dumps({"query": query, "variables": variables}).encode("utf-8")
    req = urllib.request.Request("https://api.github.com/graphql", data=body, headers=headers)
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


def fetch_user_stats(username: str) -> dict[str, int]:
    if TOKEN:
        query = """
        query($login: String!) {
          user(login: $login) {
            repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
              totalCount
              nodes { stargazerCount }
            }
            pullRequests { totalCount }
            issues { totalCount }
            contributionsCollection {
              totalCommitContributions
              restrictedContributionsCount
            }
          }
        }
        """
        data = api_graphql(query, {"login": username})
        user = data.get("data", {}).get("user")
        if user:
            repos = user["repositories"]
            stars = sum(n["stargazerCount"] for n in repos.get("nodes", []))
            cc = user["contributionsCollection"]
            commits = int(cc.get("totalCommitContributions", 0)) + int(
                cc.get("restrictedContributionsCount", 0)
            )
            return {
                "stars": stars,
                "commits": commits,
                "prs": int(user["pullRequests"]["totalCount"]),
                "repos": int(repos["totalCount"]),
            }

    # REST fallback if no token
    user = api_get(f"https://api.github.com/users/{username}")
    repos = api_get(f"https://api.github.com/users/{username}/repos?type=owner&per_page=100")
    stars = sum(int(r.get("stargazers_count", 0)) for r in repos if not r.get("private"))
    return {
        "stars": stars,
        "commits": 0,
        "prs": 0,
        "repos": int(user.get("public_repos", 0)),
    }


def rpg_frame(w: int, h: int, border: str = "#ff4d5a") -> str:
    return f'''  <!-- Stepped 8-bit RPG pixel frame -->
  <rect x="4" y="2" width="{w - 8}" height="{h - 4}" fill="#141013" />
  <rect x="2" y="4" width="{w - 4}" height="{h - 8}" fill="#141013" />

  <rect x="4" y="0" width="{w - 8}" height="2" fill="{border}" />
  <rect x="4" y="{h - 2}" width="{w - 8}" height="2" fill="{border}" />
  <rect x="0" y="4" width="2" height="{h - 8}" fill="{border}" />
  <rect x="{w - 2}" y="4" width="2" height="{h - 8}" fill="{border}" />
  <rect x="2" y="2" width="2" height="2" fill="{border}" />
  <rect x="{w - 4}" y="2" width="2" height="2" fill="{border}" />
  <rect x="2" y="{h - 4}" width="2" height="2" fill="{border}" />
  <rect x="{w - 4}" y="{h - 4}" width="2" height="2" fill="{border}" />

  <rect x="6" y="4" width="{w - 12}" height="2" fill="#2e141a" />
  <rect x="6" y="{h - 6}" width="{w - 12}" height="2" fill="#2e141a" />
  <rect x="4" y="6" width="2" height="{h - 12}" fill="#2e141a" />
  <rect x="{w - 6}" y="6" width="2" height="{h - 12}" fill="#2e141a" />

  <rect x="6" y="6" width="{w - 12}" height="{h - 12}" fill="url(#scanlines)" />'''


def render_top_langs_svg(totals: dict[str, int], font_b64: str) -> str:
    sorted_langs = sorted(totals.items(), key=lambda item: item[1], reverse=True)
    top_langs = sorted_langs[:MAX_LANGS]
    top_total = sum(size for _, size in top_langs) or 1

    w, h = 380, 172
    bar_x, bar_y, bar_w, bar_h = 18, 48, w - 36, 10

    bar_segments = []
    curr_x = 0.0
    for lang, size in top_langs:
        seg_w = (size / top_total) * bar_w
        color = LANG_COLORS.get(lang, "#FF4D5A")
        bar_segments.append(
            f'    <rect x="{curr_x:.2f}" y="0" width="{max(seg_w, 1.0):.2f}" height="{bar_h}" fill="{color}" />'
        )
        curr_x += seg_w

    legend_items = []
    col_x = [18, 204]
    start_y = 86
    row_gap = 28
    for idx, (lang, size) in enumerate(top_langs):
        col = idx % 2
        row = idx // 2
        x = col_x[col]
        y = start_y + row * row_gap
        pct = (size / top_total) * 100.0
        color = LANG_COLORS.get(lang, "#FF4D5A")
        label = html.escape(f"{lang} {pct:.1f}%")
        legend_items.append(
            f'  <g transform="translate({x}, {y})">\n'
            f'    <rect x="0" y="-7" width="7" height="7" fill="{color}" />\n'
            f'    <text x="13" y="0" class="px lang">{label}</text>\n'
            f'  </g>'
        )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none" role="img" aria-label="Top Languages including forks">
  <style>
    @font-face {{
      font-family: 'Press Start 2P';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,{font_b64}) format('woff2');
    }}
    .px {{
      font-family: 'Press Start 2P', monospace;
      shape-rendering: crispEdges;
    }}
    .hdr {{ font-size: 8.5px; fill: #ff4d5a; }}
    .tag {{ font-size: 7px; fill: #9e8c90; }}
    .lang {{ font-size: 7.5px; fill: #f1e8e9; }}
  </style>
  <defs>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.14" />
    </pattern>
  </defs>

{rpg_frame(w, h, "#7a2332")}

  <!-- Header HUD -->
  <rect x="18" y="15" width="7" height="7" fill="#ff4d5a" />
  <text x="31" y="22" class="px hdr">TOP LANGUAGES</text>
  <text x="{w - 18}" y="22" text-anchor="end" class="px tag">+FORKS</text>
  <rect x="18" y="32" width="{w - 36}" height="2" fill="#2e141a" />

  <!-- Crisp 8-bit stacked progress bar -->
  <rect x="{bar_x - 2}" y="{bar_y - 2}" width="{bar_w + 4}" height="{bar_h + 4}" fill="#2e141a" />
  <g transform="translate({bar_x}, {bar_y})">
{chr(10).join(bar_segments)}
  </g>

  <!-- 2-column 8-bit legend -->
{chr(10).join(legend_items)}
</svg>
'''


def render_github_stats_svg(stats: dict[str, int], font_b64: str) -> str:
    w, h = 360, 172

    # Tiny handcrafted 8-bit crimson pixel icons (10x10)
    icon_star = (
        '<rect x="4" y="0" width="2" height="2" fill="#ff4d5a"/>'
        '<rect x="3" y="2" width="4" height="2" fill="#ff4d5a"/>'
        '<rect x="0" y="4" width="10" height="2" fill="#ff4d5a"/>'
        '<rect x="2" y="6" width="6" height="2" fill="#ff4d5a"/>'
        '<rect x="1" y="8" width="3" height="2" fill="#ff4d5a"/>'
        '<rect x="6" y="8" width="3" height="2" fill="#ff4d5a"/>'
    )
    icon_commit = (
        '<rect x="0" y="4" width="10" height="2" fill="#ff4d5a"/>'
        '<rect x="3" y="2" width="4" height="6" fill="#ff4d5a"/>'
        '<rect x="4" y="4" width="2" height="2" fill="#141013"/>'
    )
    icon_pr = (
        '<rect x="1" y="0" width="3" height="3" fill="#ff4d5a"/>'
        '<rect x="2" y="3" width="1" height="4" fill="#ff4d5a"/>'
        '<rect x="1" y="7" width="3" height="3" fill="#ff4d5a"/>'
        '<rect x="6" y="0" width="3" height="3" fill="#ff4d5a"/>'
        '<rect x="7" y="3" width="1" height="4" fill="#ff4d5a"/>'
        '<rect x="4" y="5" width="3" height="2" fill="#ff4d5a"/>'
    )
    icon_repo = (
        '<rect x="1" y="1" width="8" height="8" fill="#ff4d5a"/>'
        '<rect x="3" y="3" width="4" height="4" fill="#141013"/>'
        '<rect x="3" y="9" width="2" height="1" fill="#ff4d5a"/>'
    )

    rows = [
        (icon_star, "TOTAL STARS", stats["stars"]),
        (icon_commit, "COMMITS (1Y)", stats["commits"]),
        (icon_pr, "TOTAL PRS", stats["prs"]),
        (icon_repo, "PUBLIC REPOS", stats["repos"]),
    ]

    row_svg = []
    start_y = 60
    row_gap = 29
    for idx, (icon, label, value) in enumerate(rows):
        y = start_y + idx * row_gap
        row_svg.append(
            f'  <g transform="translate(18, {y - 9})">{icon}</g>\n'
            f'  <text x="36" y="{y}" class="px lbl">{label}</text>\n'
            f'  <text x="{w - 18}" y="{y}" text-anchor="end" class="px val">{value}</text>'
        )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none" role="img" aria-label="GitHub Stats for {html.escape(USERNAME)}">
  <style>
    @font-face {{
      font-family: 'Press Start 2P';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,{font_b64}) format('woff2');
    }}
    .px {{
      font-family: 'Press Start 2P', monospace;
      shape-rendering: crispEdges;
    }}
    .hdr {{ font-size: 8.5px; fill: #ff4d5a; }}
    .tag {{ font-size: 7px; fill: #9e8c90; }}
    .lbl {{ font-size: 8px; fill: #c7aeb3; }}
    .val {{ font-size: 9px; fill: #f1e8e9; }}
  </style>
  <defs>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.14" />
    </pattern>
  </defs>

{rpg_frame(w, h, "#7a2332")}

  <!-- Header HUD -->
  <rect x="18" y="15" width="7" height="7" fill="#ff4d5a" />
  <text x="31" y="22" class="px hdr">GITHUB STATS</text>
  <text x="{w - 18}" y="22" text-anchor="end" class="px tag">KAGE46</text>
  <rect x="18" y="32" width="{w - 36}" height="2" fill="#2e141a" />

  <!-- Stat rows -->
{chr(10).join(row_svg)}
</svg>
'''


def main() -> int:
    font_b64 = load_font_b64()
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    try:
        totals = fetch_language_totals(USERNAME)
        stats = fetch_user_stats(USERNAME)
    except urllib.error.URLError as exc:
        print(f"Failed to fetch GitHub data: {exc}", file=sys.stderr)
        return 1

    if not totals:
        print("No language data found.", file=sys.stderr)
        return 1

    langs_path = ASSETS_DIR / "top-langs.svg"
    stats_path = ASSETS_DIR / "github-stats.svg"

    langs_path.write_text(render_top_langs_svg(totals, font_b64), encoding="utf-8")
    stats_path.write_text(render_github_stats_svg(stats, font_b64), encoding="utf-8")

    top_preview = ", ".join(
        k for k, _ in sorted(totals.items(), key=lambda x: x[1], reverse=True)[:MAX_LANGS]
    )
    print(f"Generated {stats_path} ({stats})")
    print(f"Generated {langs_path} ({top_preview})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
