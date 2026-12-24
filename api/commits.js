const { escapeXml, fontCss, scanlinesDef, rpgFrame } = require("./_rpg");

const DEFAULT_USER = process.env.GITHUB_USERNAME || "kagefortysix";
const USER_AGENT = "kagefortysix-8bit-commits/1.0";
const DEFAULT_LIMIT = 4;

function truncate(str, maxChars) {
  const s = String(str || "").replace(/\s+/g, " ").trim();
  if (s.length <= maxChars) return s;
  return s.slice(0, Math.max(0, maxChars - 3)).trimEnd() + "...";
}

function formatRelativeTime(isoDate) {
  if (!isoDate) return "";
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "";
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return "NOW";
  if (diff < 3600) return `${Math.floor(diff / 60)}M AGO`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}H AGO`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}D AGO`;
  return `${Math.floor(diff / 2592000)}MO AGO`;
}

async function fetchRecentCommits(username, token, limit) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // Primary: GitHub Commit Search API (returns public commits only with full messages + dates in 1 call)
  const searchUrl = `https://api.github.com/search/commits?q=author:${encodeURIComponent(
    username
  )}&sort=committer-date&order=desc&per_page=10`;

  const resp = await fetch(searchUrl, {
    headers,
    signal: AbortSignal.timeout(5000),
  });

  if (resp.ok) {
    const data = await resp.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const commits = [];
    for (const item of items) {
      if (item?.repository?.private) continue;
      const authorLogin = item?.author?.login || "";
      if (authorLogin.endsWith("[bot]")) continue;
      const rawMsg = (item?.commit?.message || "").split(/\r?\n/)[0].trim();
      if (!rawMsg) continue;
      commits.push({
        repo: item?.repository?.name || "repo",
        message: rawMsg,
        date: item?.commit?.committer?.date || item?.commit?.author?.date || "",
      });
      if (commits.length >= limit) break;
    }
    if (commits.length > 0) return commits;
  }

  // Fallback: Public Events API if search is temporarily unavailable
  const evResp = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=30`,
    { headers, signal: AbortSignal.timeout(4500) }
  );
  if (!evResp.ok) throw new Error(`Events HTTP ${evResp.status}`);
  const events = await evResp.json();
  const commits = [];
  for (const ev of Array.isArray(events) ? events : []) {
    if (ev?.type !== "PushEvent") continue;
    const repoName = String(ev?.repo?.name || "").replace(/^[^/]+\//, "");
    const list = ev?.payload?.commits;
    const msg =
      Array.isArray(list) && list.length > 0
        ? String(list[list.length - 1].message || "").split(/\r?\n/)[0]
        : `push ${String(ev?.payload?.head || "").slice(0, 7)}`;
    commits.push({
      repo: repoName || "repo",
      message: msg,
      date: ev?.created_at || "",
    });
    if (commits.length >= limit) break;
  }
  return commits;
}

function renderSvg(commits, username) {
  const w = 440;
  const h = 172;

  let bodySvg = "";
  if (!commits || commits.length === 0) {
    bodySvg = `  <text x="18" y="96" class="px msg">NO RECENT PUBLIC COMMITS</text>`;
  } else {
    bodySvg = commits
      .slice(0, 4)
      .map((c, idx) => {
        const yRepo = 52 + idx * 30;
        const yMsg = 65 + idx * 30;
        const safeRepo = escapeXml(truncate(c.repo, 34));
        const safeTime = escapeXml(formatRelativeTime(c.date));
        const safeMsg = escapeXml(truncate(c.message, 52));
        return `  <rect x="18" y="${yRepo - 5}" width="4" height="4" fill="#ff4d5a" />
  <text x="27" y="${yRepo}" class="px repo">${safeRepo}</text>
  <text x="${w - 18}" y="${yRepo}" text-anchor="end" class="px ago">${safeTime}</text>
  <text x="27" y="${yMsg}" class="px msg">${safeMsg}</text>`;
      })
      .join("\n");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-label="Last Commits for ${escapeXml(username)}">
  <style>${fontCss()}
    .hdr { font-size: 8.5px; fill: #ff4d5a; }
    .tag { font-size: 7px; fill: #9e8c90; }
    .repo { font-size: 6.5px; fill: #ff4d5a; }
    .ago { font-size: 6px; fill: #9e8c90; }
    .msg { font-size: 7px; fill: #f1e8e9; }
  </style>${scanlinesDef()}
${rpgFrame(w, h, "#7a2332")}

  <rect x="18" y="15" width="7" height="7" fill="#ff4d5a" />
  <text x="31" y="22" class="px hdr">LAST COMMITS</text>
  <text x="${w - 18}" y="22" text-anchor="end" class="px tag">RECENT</text>
  <rect x="18" y="32" width="${w - 36}" height="2" fill="#2e141a" />

${bodySvg}
</svg>`;
}

module.exports = async function handler(req, res) {
  const user = (req.query && req.query.user ? String(req.query.user) : DEFAULT_USER)
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 39) || DEFAULT_USER;

  const rawLimit = req.query && req.query.limit ? parseInt(String(req.query.limit), 10) : DEFAULT_LIMIT;
  const limit = Number.isFinite(rawLimit) ? Math.min(4, Math.max(1, rawLimit)) : DEFAULT_LIMIT;
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");

  try {
    const commits = await fetchRecentCommits(user, token, limit);
    res.setHeader("Cache-Control", "public, max-age=120, s-maxage=120, stale-while-revalidate=86400");
    return res.status(200).send(renderSvg(commits, user));
  } catch {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).send(renderSvg([], user));
  }
};
