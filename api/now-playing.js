const FONT_B64 = require("./_font");

const DEFAULT_USER = process.env.LISTENBRAINZ_USERNAME || "kagefortysix";
const USER_AGENT = "kagefortysix-8bit-readme/1.0 (https://github.com/kagefortysix)";
const artCache = new Map();

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(str, maxChars) {
  const s = String(str || "").trim();
  let width = 0;
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) || 0;
    const w = code > 0x2e7f ? 1.7 : 1;
    if (width + w > maxChars) {
      return out.trimEnd() + "...";
    }
    out += ch;
    width += w;
  }
  return out;
}

function formatRelativeTime(unixSec) {
  if (!unixSec) return "";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(unixSec));
  if (diff < 60) return "JUST NOW";
  if (diff < 3600) return `${Math.floor(diff / 60)}M AGO`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}H AGO`;
  return `${Math.floor(diff / 86400)}D AGO`;
}

async function fetchJson(url, timeoutMs = 5000) {
  const resp = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  return resp.json();
}

async function fetchImageDataUri(url, timeoutMs = 3500) {
  if (!url) return null;
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const contentType = resp.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    return `data:${contentType};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function fetchCoverArt(meta) {
  const cacheKey = `${meta?.artist_name || ""}::${meta?.track_name || ""}`;
  if (artCache.has(cacheKey)) {
    return artCache.get(cacheKey);
  }

  let result = null;
  const deadline = Date.now() + 1300; // Strict 1.3s cover-art budget so GitHub Camo never times out
  const remaining = () => Math.max(250, deadline - Date.now());

  // 1. Direct Cover Art Archive thumbnail when MBID mapping is present (single fast fetch)
  const mapping = meta?.mbid_mapping;
  if (mapping?.caa_release_mbid && mapping?.caa_id) {
    const url = `https://archive.org/download/mbid-${mapping.caa_release_mbid}/mbid-${mapping.caa_release_mbid}-${mapping.caa_id}_thumb250.jpg`;
    result = await fetchImageDataUri(url, remaining());
  }

  // 2. Otherwise try fast iTunes Search fallback within remaining budget
  if (!result && Date.now() < deadline - 300) {
    const query = [meta?.artist_name, meta?.track_name].filter(Boolean).join(" ");
    if (query) {
      try {
        const data = await fetchJson(
          `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=1`,
          Math.min(750, remaining())
        );
        const artUrl = data?.results?.[0]?.artworkUrl100;
        if (artUrl && Date.now() < deadline - 150) {
          result = await fetchImageDataUri(artUrl, remaining());
        }
      } catch {
        // Ignore timeout/errors; 8-bit pixel note sprite renders instantly
      }
    }
  }

  if (result) {
    if (artCache.size > 50) artCache.clear();
    artCache.set(cacheKey, result);
  }
  return result;
}

function renderPixelNoteFallback() {
  return `
    <g transform="translate(18, 44)">
      <rect x="0" y="0" width="56" height="56" fill="#1e1317" />
      <rect x="26" y="10" width="16" height="4" fill="#ff4d5a" />
      <rect x="26" y="14" width="16" height="4" fill="#b82330" />
      <rect x="26" y="14" width="4" height="24" fill="#ff4d5a" />
      <rect x="38" y="14" width="4" height="20" fill="#ff4d5a" />
      <rect x="18" y="34" width="12" height="8" fill="#ff4d5a" />
      <rect x="20" y="36" width="4" height="4" fill="#ff9aa2" />
      <rect x="30" y="30" width="12" height="8" fill="#ff4d5a" />
      <rect x="32" y="32" width="4" height="4" fill="#ff9aa2" />
    </g>
  `;
}

function renderSvg({ title, artist, album, isPlaying, timeAgo, artDataUri, statusText }) {
  const w = 680;
  const h = 116;
  const safeTitle = escapeXml(truncate(title || "NO TRACKS YET", 38));
  const safeArtist = escapeXml(truncate(artist || DEFAULT_USER, 44));
  const safeAlbum = escapeXml(truncate(album || "LISTENBRAINZ", 52));
  const headerLabel = statusText
    ? escapeXml(statusText)
    : isPlaying
      ? "NOW PLAYING"
      : timeAgo
        ? `LAST PLAYED · ${escapeXml(timeAgo)}`
        : "LAST PLAYED";

  const dotClass = isPlaying ? "dot blink" : "dot-idle";
  const borderAccent = isPlaying ? "#ff4d5a" : "#7a2332";

  const artBlock = artDataUri
    ? `<image x="18" y="44" width="56" height="56" href="${artDataUri}" preserveAspectRatio="xMidYMid slice" style="image-rendering: pixelated;" />`
    : renderPixelNoteFallback();

  const eqBars = isPlaying
    ? `
      <g transform="translate(610, 52)">
        <rect class="eq b1" x="0"  y="0" width="7" height="40" fill="#ff4d5a" />
        <rect class="eq b2" x="11" y="0" width="7" height="40" fill="#ff4d5a" />
        <rect class="eq b3" x="22" y="0" width="7" height="40" fill="#ff4d5a" />
        <rect class="eq b4" x="33" y="0" width="7" height="40" fill="#ff4d5a" />
        <rect class="eq b5" x="44" y="0" width="7" height="40" fill="#ff4d5a" />
      </g>`
    : `
      <g transform="translate(610, 52)" opacity="0.45">
        <rect x="0"  y="30" width="7" height="10" fill="#7a2332" />
        <rect x="11" y="22" width="7" height="18" fill="#7a2332" />
        <rect x="22" y="26" width="7" height="14" fill="#7a2332" />
        <rect x="33" y="18" width="7" height="22" fill="#7a2332" />
        <rect x="44" y="28" width="7" height="12" fill="#7a2332" />
      </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-label="${headerLabel}: ${safeTitle} - ${safeArtist}">
  <style>
    @font-face {
      font-family: 'Press Start 2P';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${FONT_B64}) format('woff2');
    }
    .px {
      font-family: 'Press Start 2P', 'MS Gothic', 'Hiragino Kaku Gothic ProN', monospace;
      shape-rendering: crispEdges;
    }
    .hdr { font-size: 9px; fill: ${isPlaying ? "#ff4d5a" : "#c7aeb3"}; }
    .tag { font-size: 8px; fill: #9e8c90; }
    .title { font-size: 11.5px; fill: #f1e8e9; }
    .artist { font-size: 9.5px; fill: #ff4d5a; }
    .album { font-size: 8px; fill: #9e8c90; }
    .dot { fill: #ff4d5a; }
    .dot-idle { fill: #6e5a5f; }
    .blink { animation: blink 1s steps(2, start) infinite; }
    @keyframes blink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0.2; }
    }
    .eq {
      transform-box: fill-box;
      transform-origin: bottom;
    }
    .b1 { animation: eq1 0.75s steps(4, end) infinite alternate; }
    .b2 { animation: eq2 0.62s steps(4, end) infinite alternate; }
    .b3 { animation: eq3 0.85s steps(4, end) infinite alternate; }
    .b4 { animation: eq4 0.58s steps(4, end) infinite alternate; }
    .b5 { animation: eq5 0.70s steps(4, end) infinite alternate; }
    @keyframes eq1 { from { transform: scaleY(0.2); } to { transform: scaleY(0.85); } }
    @keyframes eq2 { from { transform: scaleY(0.35); } to { transform: scaleY(1.0); } }
    @keyframes eq3 { from { transform: scaleY(0.15); } to { transform: scaleY(0.75); } }
    @keyframes eq4 { from { transform: scaleY(0.4); } to { transform: scaleY(0.95); } }
    @keyframes eq5 { from { transform: scaleY(0.2); } to { transform: scaleY(0.65); } }
    @media (prefers-reduced-motion: reduce) {
      .blink, .eq { animation: none; }
    }
  </style>

  <defs>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.14" />
    </pattern>
  </defs>

  <!-- Stepped 8-bit pixel card background & double RPG frame -->
  <rect x="4" y="2" width="${w - 8}" height="${h - 4}" fill="#141013" />
  <rect x="2" y="4" width="${w - 4}" height="${h - 8}" fill="#141013" />

  <rect x="4" y="0" width="${w - 8}" height="2" fill="${borderAccent}" />
  <rect x="4" y="${h - 2}" width="${w - 8}" height="2" fill="${borderAccent}" />
  <rect x="0" y="4" width="2" height="${h - 8}" fill="${borderAccent}" />
  <rect x="${w - 2}" y="4" width="2" height="${h - 8}" fill="${borderAccent}" />
  <rect x="2" y="2" width="2" height="2" fill="${borderAccent}" />
  <rect x="${w - 4}" y="2" width="2" height="2" fill="${borderAccent}" />
  <rect x="2" y="${h - 4}" width="2" height="2" fill="${borderAccent}" />
  <rect x="${w - 4}" y="${h - 4}" width="2" height="2" fill="${borderAccent}" />

  <rect x="6" y="4" width="${w - 12}" height="2" fill="#2e141a" />
  <rect x="6" y="${h - 6}" width="${w - 12}" height="2" fill="#2e141a" />
  <rect x="4" y="6" width="2" height="${h - 12}" fill="#2e141a" />
  <rect x="${w - 6}" y="6" width="2" height="${h - 12}" fill="#2e141a" />

  <rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="url(#scanlines)" />

  <!-- Top HUD bar -->
  <rect x="18" y="15" width="7" height="7" class="${dotClass}" />
  <text x="31" y="22" class="px hdr">${headerLabel}</text>
  <text x="${w - 18}" y="22" text-anchor="end" class="px tag">LISTENBRAINZ</text>

  <!-- Pixel divider -->
  <rect x="18" y="32" width="${w - 36}" height="2" fill="#2e141a" />

  <!-- Album art with pixel border -->
  <rect x="16" y="42" width="60" height="60" fill="${borderAccent}" />
  ${artBlock}

  <!-- Track info -->
  <text x="92" y="62" class="px title">${safeTitle}</text>
  <text x="92" y="82" class="px artist">${safeArtist}</text>
  <text x="92" y="99" class="px album">${safeAlbum}</text>

  <!-- 8-bit stepped equalizer -->
  ${eqBars}
</svg>`;
}

module.exports = async function handler(req, res) {
  const user = (req.query && req.query.user ? String(req.query.user) : DEFAULT_USER)
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .slice(0, 60) || DEFAULT_USER;

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  // Tell GitHub Camo & browsers not to cache stale songs, while Vercel Edge still caches 15s + SWR 24h for ~50ms speed!
  res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=15, stale-while-revalidate=86400");

  try {
    const encoded = encodeURIComponent(user);

    // Fetch playing-now AND latest listen in parallel so cold MISS finishes fast
    const [nowRes, recentRes] = await Promise.allSettled([
      fetchJson(`https://api.listenbrainz.org/1/user/${encoded}/playing-now`, 3500),
      fetchJson(`https://api.listenbrainz.org/1/user/${encoded}/listens?count=1`, 3500),
    ]);

    let isPlaying = false;
    let listen = null;

    if (nowRes.status === "fulfilled") {
      const nowListens = nowRes.value?.payload?.listens;
      if (Array.isArray(nowListens) && nowListens.length > 0 && nowListens[0]?.track_metadata) {
        isPlaying = true;
        listen = nowListens[0];
      }
    }

    if (!listen && recentRes.status === "fulfilled") {
      const recentListens = recentRes.value?.payload?.listens;
      if (Array.isArray(recentListens) && recentListens.length > 0) {
        listen = recentListens[0];
      }
    }

    if (!listen || !listen.track_metadata) {
      return res.status(200).send(
        renderSvg({
          title: "NOT PLAYING",
          artist: user,
          album: "CHILLING IN SILENCE",
          isPlaying: false,
          statusText: "OFFLINE",
        })
      );
    }

    const meta = listen.track_metadata;
    const title = meta.track_name || "UNKNOWN TRACK";
    const artist = meta.artist_name || "UNKNOWN ARTIST";
    const album = meta.release_name || "";
    const timeAgo = isPlaying ? "" : formatRelativeTime(listen.listened_at);
    const artDataUri = await fetchCoverArt(meta);

    return res.status(200).send(
      renderSvg({
        title,
        artist,
        album,
        isPlaying,
        timeAgo,
        artDataUri,
      })
    );
  } catch {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).send(
      renderSvg({
        title: "NOT PLAYING",
        artist: user,
        album: "CHILLING IN SILENCE",
        isPlaying: false,
        statusText: "OFFLINE",
      })
    );
  }
};
