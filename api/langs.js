const { escapeXml, fontCss, scanlinesDef, rpgFrame } = require("./_rpg");

const DEFAULT_USER = process.env.GITHUB_USERNAME || "kagefortysix";
const USER_AGENT = "kagefortysix-8bit-langs/1.0";
const MAX_LANGS = 6;

const FALLBACK_COLORS = {
  Kotlin: "#A97BFF",
  "C++": "#F34B7D",
  Rust: "#DEA584",
  Python: "#3572A5",
  C: "#7A7A86",
  TypeScript: "#3178C6",
  JavaScript: "#F1E05A",
  Go: "#00ADD8",
  Java: "#B07219",
  "C#": "#178600",
  HTML: "#E34C26",
  CSS: "#563D7C",
  Shell: "#89E051",
  CMake: "#DA3434",
};

async function fetchLangsGraphQL(username, token) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
          nodes {
            languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
              edges {
                size
                node { name color }
              }
            }
          }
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
  const nodes = data?.data?.user?.repositories?.nodes;
  if (!Array.isArray(nodes)) throw new Error("Repos not found");

  const totals = new Map();
  const colors = new Map();
  for (const repo of nodes) {
    const edges = repo?.languages?.edges || [];
    for (const edge of edges) {
      const name = edge?.node?.name;
      const size = Number(edge?.size || 0);
      if (!name || !size) continue;
      totals.set(name, (totals.get(name) || 0) + size);
      if (edge?.node?.color && !colors.has(name)) {
        colors.set(name, edge.node.color);
      }
    }
  }
  return { totals, colors };
}

async function fetchLangsREST(username) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
  };
  const reposResp = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100`,
    { headers, signal: AbortSignal.timeout(6000) }
  );
  if (!reposResp.ok) throw new Error(`REST HTTP ${reposResp.status}`);
  const repos = await reposResp.json();
  const publicRepos = Array.isArray(repos) ? repos.filter((r) => !r.private && r.languages_url) : [];

  const totals = new Map();
  const colors = new Map();
  await Promise.all(
    publicRepos.map(async (r) => {
      try {
        const lr = await fetch(r.languages_url, { headers, signal: AbortSignal.timeout(4500) });
        if (!lr.ok) return;
        const langs = await lr.json();
        for (const [name, size] of Object.entries(langs)) {
          totals.set(name, (totals.get(name) || 0) + Number(size || 0));
        }
      } catch {
        // Skip inaccessible/DMCA repos
      }
    })
  );
  return { totals, colors };
}

function renderSvg(totals, colors) {
  const w = 380;
  const h = 172;
  const barX = 18;
  const barY = 48;
  const barW = w - 36;
  const barH = 10;

  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_LANGS);
  const totalBytes = sorted.reduce((acc, [, s]) => acc + s, 0) || 1;

  let currX = 0;
  const barSegments = sorted
    .map(([lang, size]) => {
      const segW = (size / totalBytes) * barW;
      const color = FALLBACK_COLORS[lang] || colors.get(lang) || "#FF4D5A";
      const rect = `    <rect x="${currX.toFixed(2)}" y="0" width="${Math.max(segW, 1).toFixed(2)}" height="${barH}" fill="${color}" />`;
      currX += segW;
      return rect;
    })
    .join("\n");

  const colX = [18, 204];
  const legendItems = sorted
    .map(([lang, size], idx) => {
      const x = colX[idx % 2];
      const y = 86 + Math.floor(idx / 2) * 28;
      const pct = ((size / totalBytes) * 100).toFixed(1);
      const color = FALLBACK_COLORS[lang] || colors.get(lang) || "#FF4D5A";
      const label = escapeXml(`${lang} ${pct}%`);
      return `  <g transform="translate(${x}, ${y})">
    <rect x="0" y="-7" width="7" height="7" fill="${color}" />
    <text x="13" y="0" class="px lang">${label}</text>
  </g>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-label="Top Languages including forks">
  <style>${fontCss()}
    .hdr { font-size: 8.5px; fill: #ff4d5a; }
    .tag { font-size: 7px; fill: #9e8c90; }
    .lang { font-size: 7.5px; fill: #f1e8e9; }
  </style>${scanlinesDef()}
${rpgFrame(w, h, "#7a2332")}

  <rect x="18" y="15" width="7" height="7" fill="#ff4d5a" />
  <text x="31" y="22" class="px hdr">TOP LANGUAGES</text>
  <text x="${w - 18}" y="22" text-anchor="end" class="px tag">+FORKS</text>
  <rect x="18" y="32" width="${w - 36}" height="2" fill="#2e141a" />

  <rect x="${barX - 2}" y="${barY - 2}" width="${barW + 4}" height="${barH + 4}" fill="#2e141a" />
  <g transform="translate(${barX}, ${barY})">
${barSegments}
  </g>

${legendItems}
</svg>`;
}

module.exports = async function handler(req, res) {
  const user = (req.query && req.query.user ? String(req.query.user) : DEFAULT_USER)
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 39) || DEFAULT_USER;

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");

  try {
    const { totals, colors } = token
      ? await fetchLangsGraphQL(user, token)
      : await fetchLangsREST(user);
    if (totals.size === 0) throw new Error("Empty languages");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=86400");
    return res.status(200).send(renderSvg(totals, colors));
  } catch {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const fallback = new Map([["RETRYING", 1]]);
    return res.status(200).send(renderSvg(fallback, new Map()));
  }
};
