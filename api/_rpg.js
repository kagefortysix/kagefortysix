const FONT_B64 = require("./_font");

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fontCss() {
  return `
    @font-face {
      font-family: 'Press Start 2P';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${FONT_B64}) format('woff2');
    }
    .px {
      font-family: 'Press Start 2P', monospace;
      shape-rendering: crispEdges;
    }`;
}

function scanlinesDef() {
  return `
  <defs>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.14" />
    </pattern>
  </defs>`;
}

function rpgFrame(w, h, border = "#7a2332") {
  return `
  <rect x="4" y="2" width="${w - 8}" height="${h - 4}" fill="#141013" />
  <rect x="2" y="4" width="${w - 4}" height="${h - 8}" fill="#141013" />

  <rect x="4" y="0" width="${w - 8}" height="2" fill="${border}" />
  <rect x="4" y="${h - 2}" width="${w - 8}" height="2" fill="${border}" />
  <rect x="0" y="4" width="2" height="${h - 8}" fill="${border}" />
  <rect x="${w - 2}" y="4" width="2" height="${h - 8}" fill="${border}" />
  <rect x="2" y="2" width="2" height="2" fill="${border}" />
  <rect x="${w - 4}" y="2" width="2" height="2" fill="${border}" />
  <rect x="2" y="${h - 4}" width="2" height="2" fill="${border}" />
  <rect x="${w - 4}" y="${h - 4}" width="2" height="2" fill="${border}" />

  <rect x="6" y="4" width="${w - 12}" height="2" fill="#2e141a" />
  <rect x="6" y="${h - 6}" width="${w - 12}" height="2" fill="#2e141a" />
  <rect x="4" y="6" width="2" height="${h - 12}" fill="#2e141a" />
  <rect x="${w - 6}" y="6" width="2" height="${h - 12}" fill="#2e141a" />

  <rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="url(#scanlines)" />`;
}

module.exports = { escapeXml, fontCss, scanlinesDef, rpgFrame };
