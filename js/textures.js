// Map textures: every kind of place gets its own shape, borrowed from the flag key.
//   parks / grass  → little triangles   (plant flag)
//   woods          → denser triangles   (plant flag)
//   water          → little circles     (environmental flag)
//   buildings      → cross-hatch        (human flag's X)
//   industrial     → diagonal hatching  (human flag)
//   residential    → notched blocks     (animal flag)
// Each texture is a small tile drawn here and repeated by the map.
// Change the colours, sizes and spacing in TEXTURES to restyle the whole map.
(function () {
  // count: shapes per tile · size: shape size in px · vary: how much sizes differ (0 = all the same)
  // layout: 'grid' = always in tidy rows (otherwise scattered, unless "Neat patterns" is on)
  // (big tiles, so the repeat can't be seen)
  const TEXTURES = {
    park:        { ground: '#dcebd2', ink: '#00a651', alpha: 0.7,  tile: 220, shape: 'triangles', count: 300, size: 4.2, vary: 0.8 },
    wood:        { ground: '#cfe4c6', ink: '#00843f', alpha: 0.8,  tile: 200, shape: 'triangles', count: 520, size: 4.2, vary: 0.7 },
    water:       { ground: '#d2ebf7', ink: '#00aeef', alpha: 0.7,  tile: 180, shape: 'circles',   count: 380, size: 1.9, vary: 0.9 },
    residential: { ground: '#eeebe4', ink: '#54c4c9', edge: '#2a5e60', alpha: 0.275, edgeAlpha: 0.4, edgeWidth: 0.35, tile: 200, shape: 'notches', count: 324, size: 1.8, vary: 0.4, layout: 'grid' },   // animal flag: always a neat, upright grid
    industrial:  { ground: '#e8e5df', ink: '#8c8b87', alpha: 0.55, tile: 7,  shape: 'hatch' },
    building:    { ground: '#f3efea', ink: '#ed1c24', alpha: 0.4,  tile: 6,  shape: 'crosshatch' }
  };
  const ROADS = { fill: '#fbfaf7', edge: '#a9a7a1', path: '#8c8b87', rail: '#6b6a66' };
  const PX = 2;   // drawn at 2× so the textures stay sharp on retina screens

  // Pseudo-random numbers that come out the same every time (so the map never flickers)
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

  // neat: shapes on a tidy staggered grid, all the same size and angle (the "Neat patterns" option)
  function draw(name, t, neat = false) {
    const n = t.tile * PX;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.fillStyle = t.ground;
    g.fillRect(0, 0, n, n);
    g.globalAlpha = t.alpha;
    g.fillStyle = g.strokeStyle = t.ink;
    g.lineWidth = PX;
    const r = rng(name.length * 977 + 13);
    const s = (t.size || 4) * PX;

    // Shapes can sit anywhere, even over the tile's edge: each one is also drawn on the
    // opposite side, so the repeat joins up and the pattern doesn't look like a grid.
    function wrapped(x, y, fn) {
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { g.save(); g.translate(x + dx, y + dy); fn(); g.restore(); }
    }
    // Where each shape goes: random but even ("blue noise"). Each new shape tries a few random
    // spots and takes the one furthest from the shapes already placed, so there are no clumps
    // or bare patches. Distances wrap round the tile so the repeat stays even too.
    function spread(count) {
      const pts = [];
      const dist2 = (a, b) => {
        let dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
        dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy);
        return dx * dx + dy * dy;
      };
      for (let i = 0; i < count; i++) {
        let best = null, bestD = -1;
        for (let c = 0; c < 12; c++) {
          const p = [r() * n, r() * n];
          let d = Infinity;
          for (const q of pts) { const e = dist2(p, q); if (e < d) d = e; }
          if (d > bestD) { bestD = d; best = p; }
        }
        pts.push(best);
      }
      return pts;
    }
    // Neat: a staggered grid (every other row shifted half a step), same size, same angle
    function grid(count) {
      let cols = Math.max(2, Math.round(Math.sqrt(count)));
      if (cols % 2) cols++;                      // even, so the stagger lines up where the tile repeats
      const sp = n / cols, pts = [];
      for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) pts.push([(i + 0.5 + (j % 2) * 0.5) * sp, (j + 0.5) * sp]);
      return pts;
    }
    const NEAT_K = { triangles: 0, circles: 0.5, notches: 0.5 };   // which way shapes face in neat mode
    const tidy = neat || t.layout === 'grid';   // some textures are always in a grid
    const each = fn => (tidy ? grid(t.count) : spread(t.count)).forEach(([x, y]) => {
      const k = tidy ? NEAT_K[t.shape] : r(), size = tidy ? s : s * (1 - t.vary / 2 + r() * t.vary);
      wrapped(x, y, () => fn(size, k));
    });

    if (t.shape === 'triangles') {
      // pennant triangles at all sorts of angles
      each((z, k) => {
        g.rotate(k * Math.PI * 2);
        g.beginPath(); g.moveTo(-z * 0.6, -z * 0.5); g.lineTo(z * 0.75, 0); g.lineTo(-z * 0.6, z * 0.5); g.closePath(); g.fill();
      });
    } else if (t.shape === 'circles') {
      // dots and a few rings
      each((z, k) => {
        g.beginPath(); g.arc(0, 0, z, 0, Math.PI * 2);
        if (k < 0.3) { g.lineWidth = PX * 0.8; g.stroke(); } else g.fill();
      });
    } else if (t.shape === 'notches') {
      // the animal flag: a 3:2 rectangle with three square notches cut out of its bottom edge,
      // with a thin dark outline like the real flag, nearly upright
      each((z, k) => {
        g.rotate((k - 0.5) * 0.5);
        const w = z * 2.2, h = w * 2 / 3, x = -w / 2, y = -h / 2, nh = h * 0.15;
        const cuts = [[0.18, 0.275], [0.45, 0.545], [0.72, 0.82]];
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h);
        for (let i = cuts.length - 1; i >= 0; i--) {          // along the bottom, right to left, dipping up at each notch
          const [a, b] = cuts[i];
          g.lineTo(x + w * b, y + h); g.lineTo(x + w * b, y + h - nh); g.lineTo(x + w * a, y + h - nh); g.lineTo(x + w * a, y + h);
        }
        g.lineTo(x, y + h); g.closePath();
        g.fill();
        g.save(); g.globalAlpha = t.edgeAlpha ?? Math.min(1, t.alpha + 0.25); g.strokeStyle = t.edge || '#2a5e60'; g.lineWidth = PX * (t.edgeWidth ?? 0.6); g.stroke(); g.restore();
      });
    } else if (t.shape === 'hatch' || t.shape === 'crosshatch') {
      g.beginPath();
      for (let k = -n; k <= n; k += n) { g.moveTo(k, n); g.lineTo(k + n, 0); }               // ╱
      if (t.shape === 'crosshatch') for (let k = -n; k <= n; k += n) { g.moveTo(k, 0); g.lineTo(k + n, n); }   // ╲
      g.stroke();
    }
    return g.getImageData(0, 0, n, n);
  }

  // Add the textures and the textured layers to the map, under everything else
  function install(map, before) {
    for (const [name, t] of Object.entries(TEXTURES)) {
      if (!map.hasImage('tex-' + name)) map.addImage('tex-' + name, draw(name, t), { pixelRatio: PX });
      if (!map.hasImage('tex-' + name + '-neat')) map.addImage('tex-' + name + '-neat', draw(name, t, true), { pixelRatio: PX });
    }
    const greens = ['park', 'garden', 'grass', 'pitch', 'playground', 'recreation_ground', 'village_green', 'meadow', 'scrub', 'cemetery'];
    const layers = [
      { id: 'tx-residential', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
        paint: { 'fill-pattern': 'tex-residential' } },
      { id: 'tx-industrial', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['industrial', 'commercial', 'retail', 'railway', 'garages']]],
        paint: { 'fill-pattern': 'tex-industrial' } },
      { id: 'tx-green', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'wetland']]],
        paint: { 'fill-pattern': 'tex-park' } },
      { id: 'tx-green-use', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', greens]],
        paint: { 'fill-pattern': 'tex-park' } },
      { id: 'tx-park', type: 'fill', source: 'omt', 'source-layer': 'park',
        paint: { 'fill-pattern': 'tex-park' } },
      { id: 'tx-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        paint: { 'fill-pattern': 'tex-wood' } },
      { id: 'tx-water', type: 'fill', source: 'omt', 'source-layer': 'water',
        paint: { 'fill-pattern': 'tex-water' } },
      { id: 'tx-waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
        paint: { 'line-color': TEXTURES.water.ink, 'line-opacity': 0.5,
                 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 18, 4] } },
      // roads: warm white with a darker edge, wider for bigger roads
      { id: 'tx-road-edge', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROADS.edge, 'line-width': roadWidth(1.6) } },
      { id: 'tx-road', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROADS.fill, 'line-width': roadWidth(1) } },
      // footpaths: dotted
      { id: 'tx-path', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': ROADS.path, 'line-width': 1.6, 'line-dasharray': [0.1, 2.2], 'line-opacity': 0.8 } },
      // railways: dashed
      { id: 'tx-rail', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': ROADS.rail, 'line-width': 1.4, 'line-dasharray': [4, 3] } }
    ];
    layers.forEach(l => map.addLayer(l, before));
  }

  // Road widths by type, growing as you zoom in (k: 1 = road, 1.6 = its edge)
  function roadWidth(k) {
    const w = (big, small) => ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], big, ['secondary', 'tertiary'], big * 0.75, small];
    return ['interpolate', ['exponential', 1.6], ['zoom'],
      13, ['*', k, w(2, 0.6)],
      16, ['*', k, w(8, 3.5)],
      19, ['*', k, w(30, 14)]];
  }

  // Switch every textured layer between scattered and neat shapes
  function setNeat(map, neat) {
    map.getStyle().layers.forEach(l => {
      const prop = l.type === 'fill' ? 'fill-pattern' : l.type === 'fill-extrusion' ? 'fill-extrusion-pattern' : null;
      if (!prop) return;
      const p = map.getPaintProperty(l.id, prop);
      if (typeof p !== 'string' || !p.startsWith('tex-')) return;
      const base = p.replace(/-neat$/, '');
      map.setPaintProperty(l.id, prop, neat ? base + '-neat' : base);
    });
  }

  window.MapTextures = { install, setNeat, TEXTURES, ROADS };
})();
