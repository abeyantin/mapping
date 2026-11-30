// Organic tear-drop outlines for the observation bubbles.
// Each observation gets its own random shape (seeded by its id, so the same flag always
// gets the same drop): a slightly lumpy round head that pinches to a point, with a short stem.
//
// Tweak the numbers marked "try" to change the character of the shapes.

window.Teardrop = (function () {
  // Small seeded random number generator, so shapes are random but repeatable
  function rng(seedText) {
    let h = 1779033703 ^ seedText.length;
    for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    let a = h >>> 0;
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  const f = n => n.toFixed(1);

  // cw, ch: size of the text box the drop must hold.
  // Returns the outline path, stem path, overall size, where the stem ends and where the text goes.
  function make(seedText, cw, ch) {
    const r = rng(seedText);
    const between = (a, b) => a + (b - a) * r();

    const gap = between(36, 50) * Math.PI / 180;        // how wide the neck is
    const lean = between(-0.22, 0.22);                  // tip leans left/right
    const drop = between(1.35, 1.65);                   // how far the point hangs below
    const wob = between(0.04, 0.08);                    // lumpiness (try 0–0.12)
    // Head big enough that the text box's corners sit well inside it, even where the outline dips in
    // (1.41 = just touching an oval; higher = more room round the text)
    const room = 1 / (1 - 1.6 * wob);
    const rx = (cw / 2 * 1.5 + 12) * room;    // head width
    const ry = (ch / 2 * 1.5 + 14) * room;    // head height
    const ph1 = r() * 6.28, ph2 = r() * 6.28;

    // Head: points around the top, leaving a gap at the bottom for the neck
    const N = 10, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = Math.PI / 2 + gap + (2 * Math.PI - 2 * gap) * i / N;   // screen angle, 90° = down
      const k = 1 + wob * Math.sin(2 * t + ph1) + wob * 0.6 * Math.sin(3 * t + ph2);
      pts.push([rx * k * Math.cos(t), ry * k * Math.sin(t)]);
    }
    const tip = [lean * rx, ry * drop];
    const stemEnd = [tip[0] + between(-3, 3), tip[1] + between(10, 16)];

    // Smooth curve through the head points (Catmull-Rom), pinched to a point at the tip
    const all = [tip, ...pts, tip];
    const segs = [];
    for (let i = 0; i < all.length - 1; i++) {
      const p0 = all[Math.max(0, i - 1)], p1 = all[i], p2 = all[i + 1], p3 = all[Math.min(all.length - 1, i + 2)];
      let c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      let c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      // leaving / arriving at the tip: go almost straight up, so the sides pinch in like a drop
      if (i === 0) c1 = [tip[0] + (p2[0] - tip[0]) * 0.12, tip[1] - (tip[1] - p2[1]) * 0.6];
      if (i === all.length - 2) c2 = [tip[0] + (p1[0] - tip[0]) * 0.12, tip[1] - (tip[1] - p1[1]) * 0.6];
      segs.push([c1, c2, p2]);
    }

    // Shift everything so it sits inside a box starting at (pad, pad)
    const pad = 4;
    const xs = [stemEnd[0], ...segs.flat().map(p => p[0])];
    const ys = [-ry * 1.2, ...segs.flat().map(p => p[1])];
    const dx = pad - Math.min(...xs), dy = pad - Math.min(...ys);
    const P = p => f(p[0] + dx) + ' ' + f(p[1] + dy);

    const d = 'M' + P(tip) + segs.map(([a, b, c]) => ' C' + P(a) + ' ' + P(b) + ' ' + P(c)).join('') + ' Z';
    const mid = [(tip[0] + stemEnd[0]) / 2 + between(-1.5, 1.5), (tip[1] + stemEnd[1]) / 2];
    const stem = 'M' + P(tip) + ' Q' + P(mid) + ' ' + P(stemEnd);

    return {
      d, stem,
      width: Math.max(...xs) + dx + pad,
      height: stemEnd[1] + dy + 1,
      stemX: stemEnd[0] + dx,
      textX: dx - cw / 2,
      textY: dy - ch / 2                     // text centred in the head
    };
  }

  return { make };
})();
