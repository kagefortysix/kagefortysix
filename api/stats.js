const { escapeXml, fontCss, scanlinesDef, rpgFrame } = require("./_rpg");

const DEFAULT_USER = process.env.GITHUB_USERNAME || "kagefortysix";
const USER_AGENT = "kagefortysix-8bit-stats/1.0";

async function fetchStatsGraphQL(username, token) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
          totalCount
          nodes { stargazerCount }
        }
        pullRequests { totalCount }
        contributionsCollection {
          totalCommitContributions
          restrictedContributionsCount
        }
      }
    }
  `;
  const resp = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({ query, variables: { login: username } }),
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) throw new Error(`GraphQL HTTP ${resp.status}`);
  const data = await resp.json();
  const user = data?.data?.user;
  if (!user) throw new Error("User not found");

  const repos = user.repositories;
  const stars = (repos.nodes || []).reduce((acc, n) => acc + (n.stargazerCount || 0), 0);
  const cc = user.contributionsCollection || {};
  const commits =
    Number(cc.totalCommitContributions || 0) + Number(cc.restrictedContributionsCount || 0);

  return {
    stars,
    commits,
    prs: Number(user.pullRequests?.totalCount || 0),
    repos: Number(repos.totalCount || 0),
  };
}

async function fetchStatsREST(username) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
  };
  const [userResp, reposResp, prsResp] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    }),
    fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100`,
      { headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `https://api.github.com/search/issues?q=author:${encodeURIComponent(username)}+type:pr&per_page=1`,
      { headers, signal: AbortSignal.timeout(6000) }
    ),
  ]);

  if (!userResp.ok || !reposResp.ok) throw new Error(`REST HTTP ${userResp.status}`);
  const user = await userResp.json();
  const repos = await reposResp.json();
  const prsData = prsResp.ok ? await prsResp.json() : { total_count: 0 };

  const stars = Array.isArray(repos)
    ? repos.reduce((acc, r) => acc + (r.private ? 0 : Number(r.stargazers_count || 0)), 0)
    : 0;

  // Estimate recent commits from public search API (optional, best-effort without token)
  let commits = 0;
  try {
    const oneYearAgo = new Date(Date.now() - 365 * 86400 * 1000).toISOString().slice(0, 10);
    const cResp = await fetch(
      `https://api.github.com/search/commits?q=author:${encodeURIComponent(username)}+committer-date:>=${oneYearAgo}&per_page=1`,
      { headers, signal: AbortSignal.timeout(5000) }
    );
    if (cResp.ok) {
      const cData = await cResp.json();
      commits = Number(cData.total_count || 0);
    }
  } catch {
    commits = 0;
  }

  return {
    stars,
    commits,
    prs: Number(prsData.total_count || 0),
    repos: Number(user.public_repos || 0),
  };
}

function renderSvg(stats, username) {
  const w = 680;
  const h = 108;

  const iconStar =
    '<rect x="4" y="0" width="2" height="2" fill="#ff4d5a"/>' +
    '<rect x="3" y="2" width="4" height="2" fill="#ff4d5a"/>' +
    '<rect x="0" y="4" width="10" height="2" fill="#ff4d5a"/>' +
    '<rect x="2" y="6" width="6" height="2" fill="#ff4d5a"/>' +
    '<rect x="1" y="8" width="3" height="2" fill="#ff4d5a"/>' +
    '<rect x="6" y="8" width="3" height="2" fill="#ff4d5a"/>';
  const iconCommit =
    '<rect x="0" y="4" width="10" height="2" fill="#ff4d5a"/>' +
    '<rect x="3" y="2" width="4" height="6" fill="#ff4d5a"/>' +
    '<rect x="4" y="4" width="2" height="2" fill="#141013"/>';
  const iconPr =
    '<rect x="1" y="0" width="3" height="3" fill="#ff4d5a"/>' +
    '<rect x="2" y="3" width="1" height="4" fill="#ff4d5a"/>' +
    '<rect x="1" y="7" width="3" height="3" fill="#ff4d5a"/>' +
    '<rect x="6" y="0" width="3" height="3" fill="#ff4d5a"/>' +
    '<rect x="7" y="3" width="1" height="4" fill="#ff4d5a"/>' +
    '<rect x="4" y="5" width="3" height="2" fill="#ff4d5a"/>';
  const iconRepo =
    '<rect x="1" y="1" width="8" height="8" fill="#ff4d5a"/>' +
    '<rect x="3" y="3" width="4" height="4" fill="#141013"/>' +
    '<rect x="3" y="9" width="2" height="1" fill="#ff4d5a"/>';

  const cols = [
    [iconStar, "STARS", stats.stars],
    [iconCommit, "COMMITS (1Y)", stats.commits],
    [iconPr, "PULL REQS", stats.prs],
    [iconRepo, "PUBLIC REPOS", stats.repos],
  ];

  const colW = (w - 36) / 4;
  const colsSvg = cols
    .map(([icon, label, val], idx) => {
      const cx = 18 + colW * idx + colW / 2;
      const div =
        idx > 0
          ? `  <rect x="${Math.round(18 + colW * idx)}" y="44" width="2" height="48" fill="#2e141a" />\n`
          : "";
      return `${div}  <g transform="translate(${Math.round(cx - 5)}, 46)">${icon}</g>
  <text x="${Math.round(cx)}" y="77" text-anchor="middle" class="px val">${escapeXml(val)}</text>
  <text x="${Math.round(cx)}" y="93" text-anchor="middle" class="px lbl">${label}</text>`;
    })
    .join("\n");

  const tag = username === "kagefortysix" ? "KAGE46" : escapeXml(username.toUpperCase().slice(0, 12));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-label="GitHub Stats for ${escapeXml(username)}">
  <style>${fontCss()}
    .hdr { font-size: 9px; fill: #ff4d5a; }
    .tag { font-size: 8px; fill: #9e8c90; }
    .lbl { font-size: 7.5px; fill: #9e8c90; }
    .val { font-size: 14px; fill: #f1e8e9; }
  </style>${scanlinesDef()}
${rpgFrame(w, h, "#7a2332")}

  <rect x="18" y="15" width="7" height="7" fill="#ff4d5a" />
  <text x="31" y="22" class="px hdr">GITHUB STATS</text>
  <text x="${w - 18}" y="22" text-anchor="end" class="px tag">${tag}</text>
  <rect x="18" y="32" width="${w - 36}" height="2" fill="#2e141a" />

${colsSvg}
</svg>`;
}

module.exports = async function handler(req, res) {
  const user = (req.query && req.query.user ? String(req.query.user) : DEFAULT_USER)
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 39) || DEFAULT_USER;

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");

  try {
    const stats = token
      ? await fetchStatsGraphQL(user, token)
      : await fetchStatsREST(user);
    res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=120, stale-while-revalidate=86400");
    return res.status(200).send(renderSvg(stats, user));
  } catch {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).send(
      renderSvg({ stars: "--", commits: "--", prs: "--", repos: "--" }, user)
    );
  }
};
