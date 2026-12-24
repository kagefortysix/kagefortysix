const { escapeXml, fontCss, scanlinesDef, rpgFrame } = require("./_rpg");

const DEFAULT_USER = process.env.GITHUB_USERNAME || "kagefortysix";
const USER_AGENT = "kagefortysix-8bit-commits/1.0";
const DEFAULT_LIMIT = 4;

// In-memory TTL cache & in-flight dedup so parallel row=0..3 hits share 1 GitHub API request
const memCache = new Map();
const inFlight = new Map();
const CACHE_TTL_MS = 90 * 1000;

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

async function fetchCommitsUncached(username, token, limit) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const lowerUser = username.toLowerCase();

  // Primary: Commit Search API (exclude profile repo with -repo:user/user)
  const q = `author:${username} -repo:${username}/${username}`;
  const searchUrl = `https://api.github.com/search/commits?q=${encodeURIComponent(
    q
  )}&sort=committer-date&order=desc&per_page=15`;

  try {
    const resp = await fetch(searchUrl, {
      headers,
      signal: AbortSignal.timeout(4500),
    });
    if (resp.ok) {
      const data = await resp.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const commits = [];
      for (const item of items) {
        if (item?.repository?.private) continue;
        const repoName = item?.repository?.name || "";
        if (!repoName || repoName.toLowerCase() === lowerUser) continue;
        const authorLogin = item?.author?.login || "";
        if (authorLogin.endsWith("[bot]")) continue;
        const rawMsg = (item?.commit?.message || "").split(/\r?\n/)[0].trim();
        if (!rawMsg) continue;
        commits.push({
          repo: repoName,
          message: rawMsg,
          date: item?.commit?.committer?.date || item?.commit?.author?.date || "",
          url: item?.html_url || `https://github.com/${item?.repository?.full_name || username}`,
        });
        if (commits.length >= limit) break;
      }
      if (commits.length > 0) return commits;
    }
  } catch {
    // Fall through to REST repos fallback
  }

  // Fallback: fetch most recently pushed public repos (excluding profile repo) & their latest commits
  const reposResp = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=pushed&per_page=8`,
    { headers, signal: AbortSignal.timeout(4500) }
  );
  if (!reposResp.ok) throw new Error(`Repos HTTP ${reposResp.status}`);
  const repos = await reposResp.json();
  const candidates = (Array.isArray(repos) ? repos : [])
    .filter((r) => !r.private && r.name && r.name.toLowerCase() !== lowerUser)
    .slice(0, 4);

  const collected = [];
  await Promise.all(
    candidates.map(async (r) => {
      try {
        const cr = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(r.full_name)}/commits?author=${encodeURIComponent(
            username
          )}&per_page=4`,
          { headers, signal: AbortSignal.timeout(4000) }
        );
        if (!cr.ok) return;
        const list = await cr.json();
        for (const item of Array.isArray(list) ? list : []) {
          const rawMsg = (item?.commit?.message || "").split(/\r?\n/)[0].trim();
          if (!rawMsg) continue;
          collected.push({
            repo: r.name,
            message: rawMsg,
            date: item?.commit?.committer?.date || item?.commit?.author?.date || "",
            url: item?.html_url || r.html_url,
          });
        }
      } catch {
        // Ignore individual repo errors
      }
    })
  );

  collected.sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0));
  return collected.slice(0, limit);
}

async function getRecentCommits(username, token, limit) {
  const key = username.toLowerCase();
  const cached = memCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.data.length >= limit) {
    return cached.data.slice(0, limit);
  }

  let promise = inFlight.get(key);
  if (!promise) {
    promise = fetchCommitsUncached(username, token, Math.max(limit, DEFAULT_LIMIT))
      .then((data) => {
        if (data.length > 0) {
          memCache.set(key, { ts: Date.now(), data });
        }
        return data;
      })
      .finally(() => {
        inFlight.delete(key);
      });
    inFlight.set(key, promise);
  }

  const data = await promise;
  return data.slice(0, limit);
}

function wrapTwoLines(str, maxPerLine) {
  const s = String(str || "").replace(/\s+/g, " ").trim();
  if (s.length <= maxPerLine) return [s, ""];
  let cut = s.lastIndexOf(" ", maxPerLine);
  if (cut < Math.floor(maxPerLine * 0.5)) cut = maxPerLine;
  const line1 = s.slice(0, cut).trim();
  const rest = s.slice(cut).trim();
  const line2 = truncate(rest, maxPerLine);
  return [line1, line2];
}

function renderRowSvg(commit, username) {
  const w = 334;
  const h = 76;

  const safeRepo = commit ? escapeXml(truncate(commit.repo, 24)) : "NO COMMIT";
  const safeTime = commit ? escapeXml(formatRelativeTime(commit.date)) : "";
  const [raw1, raw2] = commit
    ? wrapTwoLines(commit.message, 34)
    : ["NO RECENT PUBLIC COMMITS", ""];
  const line1 = escapeXml(raw1);
  const line2 = escapeXml(raw2);

  const arrow =
    '<rect x="0" y="0" width="2" height="2" fill="#ff4d5a"/>' +
    '<rect x="2" y="2" width="2" height="2" fill="#ff4d5a"/>' +
    '<rect x="4" y="4" width="2" height="2" fill="#ff4d5a"/>' +
    '<rect x="2" y="6" width="2" height="2" fill="#ff4d5a"/>' +
    '<rect x="0" y="8" width="2" height="2" fill="#ff4d5a"/>';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-label="${safeRepo}: ${escapeXml(commit ? commit.message : "none")}">
  <style>${fontCss()}
    .repo { font-size: 7.5px; fill: #ff4d5a; }
    .ago { font-size: 6.5px; fill: #9e8c90; }
    .msg { font-size: 7.5px; fill: #f1e8e9; }
  </style>${scanlinesDef()}
${rpgFrame(w, h, "#7a2332")}

  <rect x="14" y="13" width="5" height="5" fill="#ff4d5a" />
  <text x="24" y="19" class="px repo">${safeRepo}</text>
  <text x="${w - 14}" y="19" text-anchor="end" class="px ago">${safeTime}</text>
  <rect x="14" y="27" width="${w - 28}" height="2" fill="#2e141a" />

  <text x="14" y="45" class="px msg">${line1}</text>
  ${line2 ? `<text x="14" y="61" class="px msg">${line2}</text>` : ""}
  <g transform="translate(${w - 20}, 53)">${arrow}</g>
</svg>`;
}

function renderCardSvg(commits, username) {
  const w = 460;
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
        const safeRepo = escapeXml(truncate(c.repo, 36));
        const safeTime = escapeXml(formatRelativeTime(c.date));
        const safeMsg = escapeXml(truncate(c.message, 54));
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

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

  // Click redirect mode: /api/commits?go=0..3 -> 302 to exact GitHub commit URL
  if (req.query && req.query.go !== undefined) {
    const idx = Math.min(3, Math.max(0, parseInt(String(req.query.go), 10) || 0));
    try {
      const commits = await getRecentCommits(user, token, idx + 1);
      const target = commits[idx]?.url || `https://github.com/${user}?tab=repositories`;
      res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
      res.setHeader("Location", target);
      return res.status(302).end();
    } catch {
      res.setHeader("Location", `https://github.com/${user}?tab=repositories`);
      return res.status(302).end();
    }
  }

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");

  // Single clickable row mode: /api/commits?row=0..3
  if (req.query && req.query.row !== undefined) {
    const idx = Math.min(3, Math.max(0, parseInt(String(req.query.row), 10) || 0));
    try {
      const commits = await getRecentCommits(user, token, idx + 1);
      res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=86400");
      return res.status(200).send(renderRowSvg(commits[idx] || null, user));
    } catch {
      res.setHeader("Cache-Control", "no-store, max-age=0");
      return res.status(200).send(renderRowSvg(null, user));
    }
  }

  // Full card mode: /api/commits
  const rawLimit = req.query && req.query.limit ? parseInt(String(req.query.limit), 10) : DEFAULT_LIMIT;
  const limit = Number.isFinite(rawLimit) ? Math.min(4, Math.max(1, rawLimit)) : DEFAULT_LIMIT;

  try {
    const commits = await getRecentCommits(user, token, limit);
    res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=86400");
    return res.status(200).send(renderCardSvg(commits, user));
  } catch {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).send(renderCardSvg([], user));
  }
};
