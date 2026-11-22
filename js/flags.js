// Flag graphics. Each species in data/species.json has a colour, an ink colour and a pattern.
// The same pattern + colour is used for the physical flag in the ground and the one on the map.
//
// pattern: 'solid' | 'hstripes' | 'vstripes' | 'dots' | 'spots' | 'chevron' | 'dashes' |
//          'crosshatch' | 'diagonal' | 'chequer' | 'tip' | 'split' | 'ring'

window.Flags = (function () {
  const W = 24, H = 20;          // flag cloth size (svg units)
  const OUTLINE = '#1a1a1a';

  function design(p) {
    const c = p.colour, k = p.ink;
    let s = `<rect width="${W}" height="${H}" fill="${c}"/>`;
    const add = (str) => { s += str; };
    switch (p.pattern) {
      case 'hstripes': for (let y = 2; y < H; y += 6) add(`<rect y="${y}" width="${W}" height="3" fill="${k}"/>`); break;
      case 'vstripes': for (let x = 2; x < W; x += 6) add(`<rect x="${x}" width="3" height="${H}" fill="${k}"/>`); break;
      case 'dots': for (let y = 3; y < H; y += 5) for (let x = 3 + (y % 2) * 2.5; x < W; x += 5) add(`<circle cx="${x}" cy="${y}" r="1.3" fill="${k}"/>`); break;
      case 'spots': [[5, 5], [13, 4], [20, 7], [8, 12], [16, 12], [21, 14], [3, 15]].forEach(([x, y]) => add(`<circle cx="${x}" cy="${y}" r="2.3" fill="${k}"/>`)); break;
      case 'chevron': for (let y = 1; y < H + 4; y += 6) add(`<polyline points="0,${y + 3} 6,${y} 12,${y + 3} 18,${y} 24,${y + 3}" fill="none" stroke="${k}" stroke-width="2"/>`); break;
      case 'dashes': [[2, 3, 6], [12, 4, 5], [5, 8, 7], [16, 9, 6], [1, 13, 5], [11, 14, 8]].forEach(([x, y, w]) => add(`<rect x="${x}" y="${y}" width="${w}" height="1.6" fill="${k}"/>`)); break;
      case 'crosshatch': for (let i = -H; i < W + H; i += 5) add(`<path d="M${i} 0 L${i + H} ${H} M${i + H} 0 L${i} ${H}" stroke="${k}" stroke-width="1.2"/>`); break;
      case 'diagonal': for (let i = -H; i < W + H; i += 6) add(`<path d="M${i} ${H} L${i + H} 0" stroke="${k}" stroke-width="2.4"/>`); break;
      case 'chequer': for (let y = 0; y < H; y += 6) for (let x = (y / 6) % 2 * 6; x < W; x += 12) add(`<rect x="${x}" y="${y}" width="6" height="6" fill="${k}"/>`); break;
      case 'tip': add(`<path d="M${W - 7} 0 H${W} V${H} H${W - 7} Z" fill="${k}"/>`); break;
      case 'split': add(`<path d="M0 0 L${W} ${H} H0 Z" fill="${k}"/>`); break;
      case 'ring': add(`<circle cx="${W / 2}" cy="${H / 2}" r="5" fill="none" stroke="${k}" stroke-width="2.4"/>`); break;
    }
    return s;
  }

  // Put one <pattern> per species into the page, so every flag can reference it.
  function install(species) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    svg.innerHTML = '<defs>' + species.map(p =>
      `<pattern id="flagpat-${p.key}" patternUnits="userSpaceOnUse" x="5" y="1" width="${W}" height="${H}">${design(p)}</pattern>`
    ).join('') + '</defs>';
    document.body.prepend(svg);
  }

  // A flag on a pole. The pole's foot is the bottom-left of the svg.
  function svg(key, size = 34) {
    const w = 31, h = 44;
    return `<svg class="flag-svg" viewBox="0 0 ${w} ${h}" width="${size * w / h}" height="${size}" aria-hidden="true">
      <path d="M5 2 Q12 0 18 2.5 T29 3 V19 Q24 21 18 19.5 T5 19 Z" fill="url(#flagpat-${key})" stroke="${OUTLINE}" stroke-width="1"/>
      <line x1="4" y1="1" x2="4" y2="${h}" stroke="${OUTLINE}" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }

  return { install, svg };
})();
