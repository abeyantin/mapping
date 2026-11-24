// Maryhill Living Network: main page.
//
// Two views on one map:
//  - Overview: all self-build sites inside an oval; outside the oval is blurred and faded.
//  - Site view: one site with its observation flags, a timeline slider, the key and the
//    ecology model's weekly suggestions.
//
// Data: data/sites.geojson (site outlines), data/species.json (flag designs),
//       data/observations/site-N.json (flags placed by the self-builders).

(function () {
  const FLAG_LIFE_DAYS = 7;        // a flag stays on the map for one week, then fades away
  const PLAY_MS_PER_DAY = 140;     // timeline playback speed

  const css = getComputedStyle(document.documentElement);
  const ACCENT = css.getPropertyValue('--accent').trim() || '#2a6cff';
  const INK = css.getPropertyValue('--ink').trim() || '#161616';
  const UI = parseFloat(css.getPropertyValue('--ui')) || 1;   // size of buttons/boxes/text (set in style.css)
  // Each site's colour (by site number), picked at random; site 3 kept the original blue.
  // Used for the site's fill and outline, its "Site N" box, and the hover tint in the oval.
  const SITE_COLOURS = { 1: '#e83f6f', 2: '#e0a100', 3: '#2a6cff', 4: '#9b5de5', 5: '#e4572e', 6: '#8d6e4c', 7: '#17a398', 8: '#5c9e31' };
  const HOVER_TINT = 0.5;   // strength of the hover tint inside the oval (0 = none, 1 = solid colour)
  const siteColour = f => SITE_COLOURS[f.properties.number] || ACCENT;
  // Melon's three kinds of link, as arches between flags and in the Melon panel
  const LINK_COLOURS = { supportive: '#2f9e44', regulating: '#f08c00', harmful: '#e5322d' };
  const LINK_SIGNS = { supportive: '+', regulating: '~', harmful: '&minus;' };
  const SHOW_ARCHES = false;  // arches between linked flags (switched off; set to true to bring them back)
  const ARCH_HEIGHT = 0.9;   // arch height compared with the distance between the two flags
  const ARCH_MIN = 70;        // lowest an arch can be, in px above the flags

  // Flags: the 7 designs in the flags/ folder (category, file name, label). Used on the map and in the key.
  const KEY_FLAGS = [
    ['plant', 'plant.png', 'Plant'], ['insect', 'insect.png', 'Insect'], ['flying-insect', 'flying insect.png', 'Flying insect'],
    ['bird', 'bird.png', 'Bird'], ['animal', 'animal.png', 'Animal'], ['human', 'human .png', 'Human'],
    ['environmental', 'environmental .png', 'Environmental']
  ];
  const FLAG_FILE = Object.fromEntries(KEY_FLAGS.map(([c, f]) => [c, 'flags/' + encodeURIComponent(f)]));
  // Which flag each species / habitat note gets
  const CATEGORY = {
    birch: 'plant', willowherb: 'plant', knotweed: 'plant', bramble: 'plant',
    ladybird: 'insect', bumblebee: 'flying-insect',
    robin: 'bird', heron: 'bird',
    hedgehog: 'animal', fox: 'animal', frog: 'animal',
    flytip: 'human', compaction: 'human',
    water: 'environmental', leaves: 'environmental', rubble: 'environmental'
  };
  // Habitat notes and interactions take the flag of the first thing they mention
  const categoryOf = o => CATEGORY[o.species] || (o.links && CATEGORY[o.links[0]]) || 'environmental';
  // A flag on a pole: the image is the flag, the pole's foot is the flag's position on the map
  function keyFlagSvg(cat, size) {
    const w = 31, h = 44;
    return `<svg class="flag-svg" viewBox="0 0 ${w} ${h}" width="${(size * w / h).toFixed(1)}" height="${size}" aria-hidden="true">
      <image href="${FLAG_FILE[cat] || FLAG_FILE.environmental}" x="5" y="2" width="25" height="16.7" preserveAspectRatio="none"/>
      <rect x="5" y="2" width="25" height="16.7" fill="none" stroke="#1a1a1a" stroke-width="1"/>
      <line x1="4" y1="1" x2="4" y2="${h}" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }

  const $ = id => document.getElementById(id);
  const body = document.body;
  const wrap = $('map-wrap');
  const isPhone = () => window.matchMedia('(max-width: 719px)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- dates (whole days, UTC)
  const DAY = 86400000;
  const toDay = iso => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
  const fromDay = d => new Date(d * DAY);
  const fmt = (d, opts) => fromDay(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
  const fmtShort = d => fmt(d, { day: 'numeric', month: 'short' });

  // ---------------------------------------------------------------- map
  // Basemap: standard OpenStreetMap tiles, turned grey (same look as the original map).
  // 3D: buildings are raised from OpenFreeMap's building heights. Tweak BUILDING_3D to restyle.
  const PITCH_OVERVIEW = 40, PITCH_SITE = 50;   // camera tilt in degrees (0 = flat, 60 = max)
  const BUILDING_3D = { colour: '#e4e2dd', opacity: 0.92 };

  const style = {
    version: 8,
    sources: {
      osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19 },
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f4f2ee' } },
      { id: 'osm', type: 'raster', source: 'osm',
        paint: { 'raster-saturation': -1, 'raster-contrast': -0.1, 'raster-brightness-min': 0.06 } }
    ]
  };

  const map = new maplibregl.Map({
    container: 'map', style, center: [-4.297, 55.893], zoom: 15, pitch: PITCH_OVERVIEW, maxPitch: 60, renderWorldCopies: false,
    maxZoom: 19, attributionControl: false,
    preserveDrawingBuffer: true   // lets the page save a snapshot of the map for the next visit (see "intro")
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

  let sites = [];          // GeoJSON features
  let species = [];        // flag designs
  let speciesBy = {};
  let tags = [];           // "Site N" label markers
  let current = -1;        // index of the open site, -1 = overview
  const obsCache = {};

  function bboxOf(feature) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    feature.geometry.coordinates[0].forEach(([x, y]) => {
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    });
    return [[minX, minY], [maxX, maxY]];
  }
  function bboxAll(list) {
    const b = list.map(bboxOf);
    return [[Math.min(...b.map(x => x[0][0])), Math.min(...b.map(x => x[0][1]))],
            [Math.max(...b.map(x => x[1][0])), Math.max(...b.map(x => x[1][1]))]];
  }

  // Lock the map to Maryhill: the overview is the furthest out you can zoom, and you can't
  // pan beyond what the overview shows. Nothing outside it is loaded.
  // Start page: the map can be spun round and tilted a little (right-click drag, or Ctrl + drag;
  // two fingers on a phone) and nudged very slightly in any direction, but not zoomed. Inside a site it can move more.
  const OVERVIEW_PAN = 0.08;   // how far the start page can be nudged, compared with the oval's width (0 = not at all)
  const OVERVIEW_TILT = 15;    // how many degrees the start page can be tilted up or down (0 = fixed)
  const HANDLERS = ['dragPan', 'scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'];
  function setMovable(on) {
    HANDLERS.forEach(h => map[h] && (on ? map[h].enable() : map[h].disable()));
    if (on) { map.touchZoomRotate.disableRotation(); }
  }
  function setOverviewMovable(on) {
    HANDLERS.forEach(h => map[h] && map[h].disable());
    if (!on) return;
    map.dragPan.enable();
    map.dragRotate.enable();
    map.touchZoomRotate.enable();        // two-finger spin; zoom is held still by min/max zoom
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();             // two fingers up/down to tilt
  }

  let overviewLock = null;
  function lockToOverview() {
    if (current !== -1) return;
    freeCamera();
    map.setMinZoom(0);
    fitOverview(0);
    overviewLock = { zoom: map.getZoom() };
    holdOverview();
  }
  // Start page limits: one zoom level, one tilt, and only a small nudge from the middle
  function holdOverview() {
    map.setMinZoom(overviewLock.zoom);
    map.setMaxZoom(overviewLock.zoom);
    map.setMinPitch(PITCH_OVERVIEW - OVERVIEW_TILT);
    map.setMaxPitch(PITCH_OVERVIEW + OVERVIEW_TILT);
    panOval = panLimit(OVERVIEW_PAN, true);   // same distance up/down as left/right
  }
  // Lift the start page limits (before flying into a site or back out)
  function freeCamera() {
    panOval = null;
    map.setMaxBounds(null);
    map.setMaxZoom(19);
    map.setMinPitch(0);
    map.setMaxPitch(60);
    if (overviewLock) map.setMinZoom(overviewLock.zoom);
  }

  // Zoom-out block inside a site: you can zoom out SITE_ZOOM_OUT levels from the site's
  // starting view (0 = none, 0.35 = very slightly, 1 = twice as far out).
  const SITE_ZOOM_OUT = 0.35;
  // Clicking a site spins the map this many degrees, randomly left or right
  const SITE_SPIN = 30;
  // No panning away: the pan limit is an oval with the same shape as the black ring.
  // The middle of the ring can move anywhere inside that oval, centred on the site.
  // SITE_PAN = size of the pan oval compared with the ring (0.5 = half its size).
  const SITE_PAN = 0.5;
  let panOval = null;    // where the middle of the view may go: { c: centre (lng/lat), rx, ry: radii in degrees }
  function ringCentre() {
    const ring = $('oval-ring').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    return { x: ring.left - box.left + ring.width / 2, y: ring.top - box.top + ring.height / 2, rx: ring.width / 2, ry: ring.height / 2 };
  }
  // An oval the same shape as the ring, `scale` times its size, around the current view
  // (even = true: a circle on screen instead, so up/down goes as far as left/right)
  function panLimit(scale, even) {
    const o = ringCentre();
    const c = map.unproject([o.x, o.y]);
    const e = map.unproject([o.x + o.rx * scale, o.y]);
    const n = map.unproject([o.x, o.y - (even ? o.rx : o.ry) * scale]);
    return { c, rx: Math.abs(e.lng - c.lng) || 1e-9, ry: Math.abs(n.lat - c.lat) || 1e-9 };
  }
  function lockToSite(i) {
    map.once('moveend', () => {
      if (current !== i) return;
      map.setMaxBounds(null);
      map.setMinZoom(map.getZoom() - SITE_ZOOM_OUT);
      panOval = panLimit(SITE_PAN);
    });
  }
  map.on('move', () => {
    const siteOval = panOval;
    if (!siteOval) return;
    const o = ringCentre();
    const p = map.unproject([o.x, o.y]);
    const dx = (p.lng - siteOval.c.lng) / siteOval.rx, dy = (p.lat - siteOval.c.lat) / siteOval.ry;
    const d = Math.hypot(dx, dy);
    if (d <= 1) return;
    // pull the view back onto the edge of the pan oval
    const tLng = siteOval.c.lng + dx / d * siteOval.rx, tLat = siteOval.c.lat + dy / d * siteOval.ry;
    // Set the position directly (setCenter would cancel the drag in progress)
    const m = map.getCenter();
    map.transform.center = new maplibregl.LngLat(m.lng + (tLng - p.lng), m.lat + (tLat - p.lat));
    map.triggerRepaint();
  });

  // Fit all sites inside the oval (the largest rectangle that fits in an ellipse is ~0.7 of it)
  // Padding that fits a shape inside the oval ring (extraTop leaves room for labels)
  function ovalPadding(extraTop) {
    const ring = $('oval-ring').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    const cx = ring.left - box.left + ring.width / 2;
    const cy = ring.top - box.top + ring.height / 2;
    const hw = ring.width / 2 * 0.68, hh = ring.height / 2 * 0.64;
    return { left: cx - hw, right: box.width - cx - hw, top: cy - hh + extraTop, bottom: box.height - cy - hh };
  }

  function fitOverview(duration = 1200) {
    map.fitBounds(bboxAll(sites), {
      pitch: PITCH_OVERVIEW, bearing: 0, padding: ovalPadding(24), duration, maxZoom: 17
    });
  }

  // ---------------------------------------------------------------- site styling
  // The oval's cut-out follows the ring element (its size is set in CSS for each view)
  const veil = document.querySelector('.oval-veil');
  // Put the oval inside the map: above the map, flags and labels (so they're cut off at the
  // oval's edge) but below the zoom buttons
  map.getCanvasContainer().appendChild(veil);
  map.getCanvasContainer().appendChild($('oval-ring'));
  // Hover tint: when a site is hovered on the start page, everything inside the oval takes on
  // a tint of that site's colour (fades in/out, see .oval-tint in style.css).
  // It sits just above the map but under the "Site N" boxes.
  const tint = document.createElement('div');
  tint.className = 'oval-tint';
  map.getCanvas().after(tint);
  let hovered = -1;
  function hoverSite(i) {
    if (current !== -1 || body.classList.contains('is-intro')) i = -1;
    if (i === hovered) return;
    hovered = i;
    if (i === -1) { tint.style.opacity = 0; return; }
    tint.style.backgroundColor = sites[i].properties.colour;
    tint.style.opacity = HOVER_TINT;
  }
  function updateOvalMask() {
    const ring = $('oval-ring').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    const shape = `radial-gradient(${(ring.width / 2).toFixed(1)}px ${(ring.height / 2).toFixed(1)}px at ` +
      `${(ring.left - box.left + ring.width / 2).toFixed(1)}px ${(ring.top - box.top + ring.height / 2).toFixed(1)}px, `;
    const g = shape + 'transparent 99.4%, #000 100%)';
    veil.style.webkitMaskImage = g;
    veil.style.maskImage = g;
    if (loadBtn) { loadBtn.style.left = (ring.left - box.left + ring.width / 2) / UI + 'px'; loadBtn.style.top = (ring.top - box.top + ring.height / 2) / UI + 'px'; }   // / UI: the button is scaled
    const gi = shape + '#000 99.4%, transparent 100%)';   // inside the oval only
    tint.style.webkitMaskImage = gi; tint.style.maskImage = gi;
    if (fog) { fog.style.webkitMaskImage = gi; fog.style.maskImage = gi; }
  }

  // ---------------------------------------------------------------- intro (page load)
  // While loading: the whole map is blurred, with the blue oval border and no sites.
  //  - Outside the oval a saved snapshot of the map (from the last visit) shows straight away,
  //    so the surroundings never visibly reload. The live map loads hidden underneath and
  //    swaps in once every tile has arrived. (First visit: no snapshot yet.)
  //  - Inside the oval is blurred like the outside ("fog"), with a "Press to load map" button.
  // When the button is pressed:
  //  1. the fog inside the oval slowly clears,
  //  2. the blue sites fade in together,
  //  3. the "Site N" boxes appear one by one, in a random order each time,
  //  4. "Click on a self-build site to enter" pops in.
  // Times in milliseconds: tweak to change the pace.
  const INTRO = { pause: 300, fog: 2200, sitesEarly: 1350, sites: 1200, tags: 3000, tagGap: 240, promptShift: 0, maxWait: 6000 };   // sitesEarly: sites start fading in this long before the fog has finished; promptShift: prompt fade vs the first box (ms)   // fog must match .oval-fog's transition in style.css
  const SNAP_KEY = 'map-snapshot-v6';   // change the number whenever the start view changes
  const intro = !location.hash;
  let fog = null, loadBtn = null;
  function makeFog() {
    fog = document.createElement('div');
    fog.className = 'oval-fog';
    map.getCanvasContainer().insertBefore(fog, veil);
  }
  function makeLoadBtn() {
    loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'load-btn';
    loadBtn.textContent = 'Press to load map';
    wrap.appendChild(loadBtn);
  }
  if (intro) {
    body.classList.add('is-intro', 'map-hidden');
    makeFog();
    try {
      const snap = JSON.parse(localStorage.getItem(SNAP_KEY));
      if (snap && snap.size === wrap.clientWidth + 'x' + wrap.clientHeight) {
        const img = new Image();
        img.className = 'map-snap';
        img.alt = '';
        img.src = snap.img;
        map.getCanvasContainer().insertBefore(img, fog);
      }
    } catch (e) {}
    makeLoadBtn();
    updateOvalMask();
  }
  function saveSnapshot() {
    try {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(map.getCanvas(), 0, 0, w, h);
      localStorage.setItem(SNAP_KEY, JSON.stringify({ size: w + 'x' + h, img: c.toDataURL('image/jpeg', 0.75) }));
    } catch (e) {}
  }
  // mapReadyAlready: true when coming back to the load screen with "home" (the map is loaded)
  function playIntro(mapReadyAlready = false) {
    const later = (ms, fn) => setTimeout(fn, ms);
    let ready = mapReadyAlready, pressed = false;

    // map loaded: swap the snapshot for the live map (still blurred, so this is invisible)
    const mapReady = () => {
      if (ready) return; ready = true;
      saveSnapshot();                                   // the map with no sites on it, for next time
      body.classList.remove('map-hidden');
      const snap = document.querySelector('.map-snap');
      if (snap) { snap.style.opacity = 0; later(800, () => snap.remove()); }
      if (pressed) reveal();
    };
    if (!ready) {
      map.once('idle', mapReady);
      later(INTRO.maxWait, mapReady);                   // don't wait forever on a slow connection
    }

    loadBtn.addEventListener('click', () => {
      if (pressed) return; pressed = true;
      loadBtn.classList.add('is-gone');
      later(400, () => loadBtn.remove());
      if (ready) reveal();                              // otherwise it starts as soon as the map is ready
    });

    let revealed = false;
    function reveal() {
      if (revealed) return; revealed = true;
      map.setPaintProperty('sites-fill', 'fill-opacity-transition', { duration: INTRO.sites });
      fog.style.transition = '';                        // (back to the CSS fade time)
      later(INTRO.pause, () => { fog.style.opacity = 0; });    // 1. clear the fog inside the oval
      later(INTRO.pause + INTRO.fog - INTRO.sitesEarly, () => { // 2. sites fade in together
        if (current === -1) {
          map.setPaintProperty('sites-fill', 'fill-opacity', 0.85);
          map.setPaintProperty('sites-line', 'line-opacity', 1);
        }
        later(INTRO.tags - (INTRO.pause + INTRO.fog - INTRO.sitesEarly), () => {   // tags: when the boxes start, counted from the button press                      // 3. "Site N" boxes, random order
          const order = tags.map((t, i) => i).sort(() => Math.random() - 0.5);
          order.forEach((i, n) => later(n * INTRO.tagGap, () => tags[i].getElement().classList.add('tag-in')));
          // the prompt fades in quickly, together with the first box
          later(INTRO.promptShift, () => body.classList.add('prompt-show'));
          later(order.length * INTRO.tagGap + 300, () => {   // 4. the prompt pops in
            body.classList.remove('is-intro');
            if (current === -1) setOverviewMovable(true);   // now the map can be spun and nudged
            body.classList.add('prompt-pop');
            fog.remove();
            fog = null;
            map.setPaintProperty('sites-fill', 'fill-opacity-transition', { duration: 600 });
          });
        });
      });
    }
  }
  window.addEventListener('resize', updateOvalMask);

  // "home": go right back to the load screen (blurred oval + "Press to load map"), without reloading
  function backToLoadScreen() {
    if (body.classList.contains('is-intro')) return;   // already there
    if (current !== -1) { overviewCamera = null; leaveSite(); }   // fly back out, straightened up
    else { freeCamera(); fitOverview(); map.once('moveend', () => { if (current === -1) holdOverview(); }); }
    body.classList.add('is-intro');
    body.classList.remove('prompt-show', 'prompt-pop');
    setOverviewMovable(false);
    hoverSite(-1);
    map.setPaintProperty('sites-fill', 'fill-opacity-transition', { duration: 600 });
    map.setPaintProperty('sites-fill', 'fill-opacity', 0);
    map.setPaintProperty('sites-line', 'line-opacity', 0);
    tags.forEach(t => { const el = t.getElement(); el.classList.remove('tag-in'); el.classList.add('tag-wait'); });
    // blur fades back in over the oval, then the button appears
    makeFog();
    fog.style.transition = 'opacity .6s ease';
    fog.style.opacity = 0;
    makeLoadBtn();
    loadBtn.classList.add('is-gone');
    updateOvalMask();
    requestAnimationFrame(() => requestAnimationFrame(() => { fog.style.opacity = 1; loadBtn.classList.remove('is-gone'); }));
    playIntro(true);
  }



  function styleSites() {
    const id = current === -1 ? '' : sites[current].properties.id;
    if (current === -1) {
      map.setPaintProperty('sites-fill', 'fill-opacity', 0.85);
      map.setPaintProperty('sites-line', 'line-width', 2);
      if (map.getLayer('boundary')) map.setLayoutProperty('boundary', 'visibility', 'visible');
    } else {
      map.setPaintProperty('sites-fill', 'fill-opacity', ['case', ['==', ['get', 'id'], id], 0.08, 0.5]);
      map.setPaintProperty('sites-line', 'line-width', ['case', ['==', ['get', 'id'], id], 3.5, 1]);
      if (map.getLayer('boundary')) map.setLayoutProperty('boundary', 'visibility', 'none');
    }
  }

  // ---------------------------------------------------------------- enter / leave a site
  let overviewCamera = null;   // the start page view (incl. any spin/nudge) to return to
  async function enterSite(i, { updateHash = true } = {}) {
    stopPlay();
    clearFlags();
    if (current === -1 && map.loaded()) {
      const c = map.getCenter();
      overviewCamera = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
    }
    current = i;
    const f = sites[i], p = f.properties;
    body.classList.remove('is-overview');
    body.classList.add('is-site');
    hoverSite(-1);
    map.setPaintProperty('sites-line', 'line-opacity', 1);
    $('timeline').classList.add('is-collapsed');   // each site starts with just the bar chart
    drawArches([]);
    $('site-name').textContent = 'Site ' + p.number;
    $('site-place').textContent = p.name;
    styleSites();
    updateOvalMask();
    freeCamera();
    setMovable(true);
    // spin SITE_SPIN degrees left or right (picked at random) on the way in
    const spin = (Math.random() < 0.5 ? -1 : 1) * SITE_SPIN;
    map.fitBounds(bboxOf(f), { padding: ovalPadding(0), maxZoom: 19, duration: 1400, pitch: PITCH_SITE, bearing: map.getBearing() + spin });
    lockToSite(i);
    if (updateHash) history.replaceState(null, '', '#site-' + p.number);

    const data = obsCache[p.number] || (obsCache[p.number] = await fetch('data/observations/site-' + p.number + '.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null).catch(() => null));
    if (current !== i) return; // user moved on while loading
    setupTimeline(data);
  }

  function leaveSite() {
    if (current === -1) return;
    stopPlay();
    clearFlags();
    current = -1;
    body.classList.remove('is-site');
    body.classList.add('is-overview');
    styleSites();
    tags.forEach(t => t.getElement().classList.add('tag-in'));   // in case the intro was cut short
    drawArches([]);
    history.replaceState(null, '', location.pathname + location.search);
    updateOvalMask();
    freeCamera();
    setMovable(false);
    // spin back to exactly where the start page was (or the default view if there wasn't one)
    if (overviewCamera) map.easeTo({ ...overviewCamera, duration: 1200 });
    else fitOverview();
    map.once('moveend', () => { if (current === -1) { holdOverview(); if (!body.classList.contains('is-intro')) setOverviewMovable(true); } });
  }

  $('back-btn').addEventListener('click', leaveSite);
  // "Mapping Ecologies" and "Map" in the banner: already on this page, so don't reload.
  // Inside a site they act like "Back to the map"; on the start page they do nothing.
  // "home" (bottom left): back to the load screen
  document.querySelector('.home-btn').addEventListener('click', e => { e.preventDefault(); backToLoadScreen(); });
  document.querySelectorAll('.site-header a[href="index.html"]').forEach(a =>
    a.addEventListener('click', e => { e.preventDefault(); leaveSite(); }));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openFlag) return closeFlag();
    if (e.key === 'Escape' && current !== -1) leaveSite();
  });

  // ---------------------------------------------------------------- flags
  let flags = [];   // { o, day, marker, el }
  let obs = [];
  let startDay = 0, endDay = 0;

  function clearFlags() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    closeFlag();
    flags.forEach(f => f.marker.remove());
    flags = [];
    obs = [];
  }

  function timeAgo(age) {
    return age === 0 ? 'Today' : age === 1 ? 'Yesterday' : age + ' days ago';
  }

  function makeFlag(o) {
    const sp = speciesBy[o.species] || speciesBy.habitat;
    const el = document.createElement('div');
    el.className = 'flag';
    el.innerHTML =
      `<div class="bubble" role="dialog" aria-label="Observation">` +
        `<svg class="bubble-shape" aria-hidden="true"><path class="drop"/><path class="stem"/></svg>` +
        `<div class="bubble-content">` +
          `<p class="bubble-meta"><span class="bubble-when"></span> · ${esc(sp.name.replace(/ \(.*\)/, ''))}</p>` +
          `<p class="bubble-text">${esc(o.text)}</p>` +
          `<p class="bubble-source">Identified by Melon from a photo · ${esc(fmt(toDay(o.date), { day: 'numeric', month: 'short' }))}${o.time ? ' ' + esc(o.time) : ''}</p>` +
          `<button type="button" class="bubble-speaker" aria-label="Play recording">${SPEAKER}</button>` +
        `</div>` +
      `</div>` +
      `<button type="button" class="flag-pin" aria-label="${esc(sp.name)} observation, ${esc(o.date)}">` +
        keyFlagSvg(categoryOf(o), Math.round(34 * UI)) +
      `</button>`;
    el.querySelector('.bubble').addEventListener('click', e => e.stopPropagation());
    el.querySelector('.bubble-speaker').addEventListener('click', e => { e.stopPropagation(); play(o, el); });
    // Clicking the flag opens its observation; clicking again closes it
    el.querySelector('.flag-pin').addEventListener('click', e => {
      e.stopPropagation();
      if (openFlag === el) return closeFlag();
      closeFlag();
      openFlag = el;
      el.classList.add('is-open');
      shapeBubble(o, el);
    });
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-4, 0] }).setLngLat(o.lngLat);
    return { o, day: toDay(o.date), marker, el, shown: false };
  }

  const SPEAKER = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>' +
    '<path class="wave w1" d="M16 9.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path class="wave w2" d="M18.5 7a7 7 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  // Fit a random tear-drop around the observation text, with its stem on the top of the pole
  const POLE_TOP_X = 3; // px from the flag's left edge
  function shapeBubble(o, el) {
    const bubble = el.querySelector('.bubble');
    const content = el.querySelector('.bubble-content');
    const shape = Teardrop.make(o.id, content.offsetWidth, content.offsetHeight);
    const svg = el.querySelector('.bubble-shape');
    svg.setAttribute('width', shape.width.toFixed(1));
    svg.setAttribute('height', shape.height.toFixed(1));
    svg.setAttribute('viewBox', `0 0 ${shape.width.toFixed(1)} ${shape.height.toFixed(1)}`);
    svg.querySelector('.drop').setAttribute('d', shape.d);
    svg.querySelector('.stem').setAttribute('d', shape.stem);
    bubble.style.width = shape.width + 'px';
    bubble.style.height = shape.height + 'px';
    bubble.style.left = (POLE_TOP_X - shape.stemX) + 'px';
    content.style.left = shape.textX + 'px';
    content.style.top = shape.textY + 'px';
  }

  let openFlag = null;
  function closeFlag() {
    if (!openFlag) return;
    if (playingEl === openFlag) stopPlayback();
    openFlag.classList.remove('is-open');
    openFlag = null;
  }
  function stopPlayback() {
    if (playingAudio) { playingAudio.pause(); playingAudio = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (playingEl) playingEl.classList.remove('is-playing');
    playingEl = null;
  }

  // "Recording" playback. Uses an audio file if the observation has one (o.audio),
  // otherwise reads the transcript aloud with the browser's voice as a stand-in.
  let playingEl = null, playingAudio = null;
  function play(o, el) {
    const wasPlaying = playingEl === el;
    if (playingAudio) { playingAudio.pause(); playingAudio = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (playingEl) playingEl.classList.remove('is-playing');
    playingEl = null;
    if (wasPlaying) return;
    playingEl = el;
    el.classList.add('is-playing');
    const done = () => { if (playingEl === el) { el.classList.remove('is-playing'); playingEl = null; } };
    if (o.audio) {
      playingAudio = new Audio(o.audio);
      playingAudio.onended = done;
      playingAudio.play().catch(done);
    } else if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(o.text);
      u.lang = 'en-GB';
      const voice = speechSynthesis.getVoices().find(v => v.lang === 'en-GB');
      if (voice) u.voice = voice;
      u.onend = u.onerror = done;
      speechSynthesis.speak(u);
    } else {
      setTimeout(done, 2500);
    }
  }

  // ---------------------------------------------------------------- timeline
  const range = $('tl-range');
  // Timeline opens when clicked; clicking the bar chart again, or anywhere else, closes it
  const tlBox = $('timeline');
  const tlClose = () => { tlBox.classList.add('is-collapsed'); tlBox.title = 'Show the timeline'; };
  tlBox.addEventListener('click', e => {
    if (tlBox.classList.contains('is-collapsed')) { tlBox.classList.remove('is-collapsed'); tlBox.title = ''; }
    else if (e.target.closest('#tl-bars')) tlClose();
  });
  document.addEventListener('pointerdown', e => { if (!tlBox.contains(e.target)) tlClose(); });
  let lastWeek = -1;

  let weekly = [];   // Melon's summary of each week (see setupTimeline)
  let lastShowing = null;
  function setupTimeline(data) {
    if (!data) {
      $('suggest-body').innerHTML = '<p class="muted">No observations recorded for this site yet.</p>';
      $('tl-date').textContent = '–';
      $('tl-bars').innerHTML = '';
      return;
    }
    obs = data.observations;
    startDay = toDay(data.acquired);
    endDay = toDay(data.until);
    flags = obs.map(makeFlag);
    range.min = 0;
    range.max = endDay - startDay;
    range.value = range.max;

    // Bars behind the slider: how many flags were placed each week
    const weeks = Math.floor((endDay - startDay) / 7) + 1;
    const counts = new Array(weeks).fill(0);
    flags.forEach(f => { counts[Math.floor((f.day - startDay) / 7)]++; });
    const max = Math.max(1, ...counts);
    $('tl-bars').innerHTML = counts.map(c => `<span style="height:${Math.round(c / max * 100)}%"></span>`).join('');
    $('tl-bars').dataset.start = 'Acquired ' + fmt(startDay, { day: 'numeric', month: 'short', year: 'numeric' });
    // Melon's reading of every week, for the evidence summary
    weekly = counts.map((c, w) => {
      const ws = startDay + w * 7, we = ws + 6;
      const r = Ecology.analyse(obs.filter(o => { const d = toDay(o.date); return d >= ws && d <= we; }),
                                obs.filter(o => toDay(o.date) < ws));
      return { week: w, ws, we: Math.min(we, endDay), flags: r.total, species: r.species, kinds: r.kinds, health: r.health };
    });
    lastWeek = -1;
    lastShowing = null;
    render();
  }

  function render() {
    if (current === -1 || !flags.length) return;
    const today = startDay + Number(range.value);
    range.style.setProperty('--pct', (Number(range.value) / (Number(range.max) || 1) * 100) + '%');   // filled part of the slider line
    // In a busy week, bubbles of flags older than a day shrink to a small play icon
    // Flags: visible for a week after they were placed, fading as they age
    flags.forEach(f => {
      const age = today - f.day;
      const visible = age >= 0 && age < FLAG_LIFE_DAYS;
      if (visible !== f.shown) {
        if (visible) f.marker.addTo(map); else { if (openFlag === f.el) closeFlag(); f.marker.remove(); }
        f.shown = visible;
      }
      if (visible) {
        f.el.style.opacity = (1 - age / FLAG_LIFE_DAYS * 0.8).toFixed(2);
        f.el.style.zIndex = String(100 - age * 10);
        f.el.classList.toggle('is-old', age >= 3);
        f.el.querySelector('.bubble-when').textContent = timeAgo(age);
      }
    });

    // Arches: the links between the flags that are on the map right now
    const showing = flags.filter(f => f.shown).map(f => f.o.id).join(',');
    if (SHOW_ARCHES && showing !== lastShowing) {
      lastShowing = showing;
      drawArches(Ecology.analyse(flags.filter(f => f.shown).map(f => f.o), []).links);
    }

    const week = Math.floor((today - startDay) / 7);
    $('tl-date').textContent = fmt(today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    $('tl-bars').querySelectorAll('span').forEach((s, i) => s.classList.toggle('is-now', i === week));
    if (week !== lastWeek) { lastWeek = week; renderSuggestions(week); }
  }

  range.addEventListener('input', () => { stopPlay(); render(); });

  let playTimer = null;
  function stopPlay() {
    clearInterval(playTimer);
    playTimer = null;
    $('tl-play').innerHTML = '&#9654;';
    $('tl-play').setAttribute('aria-label', 'Play timeline');
  }
  $('tl-play').addEventListener('click', () => {
    if (playTimer) return stopPlay();
    if (Number(range.value) >= Number(range.max)) range.value = 0;
    $('tl-play').innerHTML = '&#10074;&#10074;';
    $('tl-play').setAttribute('aria-label', 'Pause timeline');
    playTimer = setInterval(() => {
      range.value = Number(range.value) + 1;
      render();
      if (Number(range.value) >= Number(range.max)) stopPlay();
    }, PLAY_MS_PER_DAY);
  });

  // ---------------------------------------------------------------- weekly suggestions
  const nameOf = k => (speciesBy[k] ? speciesBy[k].name.replace(/ \(.*\)/, '') : Ecology.HABITAT_NAMES[k] || k);
  const miniFlag = k => keyFlagSvg(CATEGORY[k] || 'environmental', 18);

  function renderSuggestions(week) {
    const ws = startDay + week * 7, we = ws + 6;
    const inWeek = obs.filter(o => { const d = toDay(o.date); return d >= ws && d <= we; });
    const before = obs.filter(o => toDay(o.date) < ws);
    const r = Ecology.analyse(inWeek, before);
    $('suggest-week').textContent = 'Week ' + (week + 1) + ' · ' + fmtShort(ws) + '–' + fmtShort(Math.min(we, endDay));

    const site = sites[current].properties.number;

    // Links, grouped by kind. Each one says why (this is how Melon teaches the self-builders).
    const KIND_NAMES = { supportive: 'Supportive', regulating: 'Regulating', harmful: 'Harmful' };
    const linkGroups = Ecology.KINDS.map(k => {
      const items = r.links.map((l, i) => ({ l, i })).filter(x => x.l.kind === k);
      if (!items.length) return '';
      return `<h5 class="link-kind" style="--k:${LINK_COLOURS[k]}">${KIND_NAMES[k]} <span>${items.length}</span></h5>
        <ul class="links">${items.map(({ l, i }) => `
        <li class="link" style="--k:${LINK_COLOURS[k]}" data-a="${l.a}" data-b="${l.b}" data-i="${i}" tabindex="0">
          <span class="link-sign" aria-label="${KIND_NAMES[k]} link">${LINK_SIGNS[k]}</span>
          <span><strong>${esc(nameOf(l.a))} &harr; ${esc(nameOf(l.b))}</strong>
          <span class="link-note">${esc(l.note)}</span>
          <span class="link-evidence">${esc(l.evidence)}</span></span>
        </li>`).join('')}</ul>`;
    }).join('');

    const firsts = r.firsts.length
      ? `<div class="firsts"><h4>New to this site</h4>${r.firsts.map(k => `<span class="chip">${miniFlag(k)}${esc(nameOf(k))}</span>`).join('')}</div>`
      : '';

    $('suggest-body').innerHTML = `
      <details class="melon-about"><summary>What is Melon?</summary>
        <p>Melon is Maryhill Living Network's own small AI. It is trained on Scottish species, ecology,
        local weather and news, and the self-build process, and it runs privately for the community with a
        tiny footprint compared with large AI models. It reads the photos of your flags, places them on the
        map, finds the links between them and suggests what to do next.</p>
      </details>
      ${firsts}
      <h4>Interventions</h4>
      <ol class="suggestions">${r.suggestions.map(s => `
        <li class="sg sg-${s.type === '+' ? 'pos' : 'neg'}" data-key="${site}-${week}-${esc(s.title)}">
          <strong>${esc(s.title)}</strong><p>${esc(s.text)}</p>
          <div class="sg-buttons">
            <button type="button" class="sg-btn" data-act="action" aria-pressed="false">Action</button>
            <button type="button" class="sg-btn" data-act="challenge" aria-expanded="false">Challenge</button>
          </div>
          <form class="sg-challenge" hidden>
            <label>Tell Melon why you won't do this
              <textarea rows="2" required></textarea></label>
            <button type="submit" class="sg-btn">Send to Melon</button>
          </form>
          <p class="sg-status" hidden></p>
        </li>`).join('') || '<li class="muted">Nothing to suggest this week.</li>'}
      </ol>
      ${linkGroups ? `<h4>Links Melon found this week</h4>${linkGroups}` : ''}
      <div class="evidence" id="evidence"></div>`;

    // Action: the self-builders carry out the intervention. Challenge: they tell Melon why not.
    // Remembered in this browser only (prototype); both count towards the evidence summary.
    $('suggest-body').querySelectorAll('.sg').forEach(li => {
      const key = 'sg:' + li.dataset.key;
      const status = li.querySelector('.sg-status');
      const act = li.querySelector('[data-act="action"]');
      const chal = li.querySelector('[data-act="challenge"]');
      const form = li.querySelector('.sg-challenge');
      const show = state => {
        act.setAttribute('aria-pressed', String(state === 'action'));
        act.textContent = state === 'action' ? 'Actioned ✓' : 'Action';
        chal.classList.toggle('is-on', state === 'challenge');
        chal.textContent = state === 'challenge' ? 'Challenged' : 'Challenge';
        status.hidden = !state;
        status.innerHTML = state === 'action' ? 'Logged as actioned. This counts towards the site’s evidence for the council.'
          : state === 'challenge' ? 'Challenge sent. <em>Melon: “Thanks for explaining. I’ll take that into account in next week’s suggestions.”</em>' : '';
      };
      let state = null;
      try { state = localStorage.getItem(key); } catch (e) {}
      show(state);
      const save = v => { state = v; try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key); } catch (e) {} show(v); renderEvidence(week); };
      act.addEventListener('click', () => { form.hidden = true; save(state === 'action' ? null : 'action'); });
      chal.addEventListener('click', () => {
        if (state === 'challenge') { save(null); return; }
        form.hidden = !form.hidden;
        chal.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) form.querySelector('textarea').focus();
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        try { localStorage.setItem(key + ':why', form.querySelector('textarea').value); } catch (e2) {}
        form.hidden = true;
        save('challenge');
      });
    });
    renderEvidence(week);

    // Hovering a link lights up the flags it is based on
    $('suggest-body').querySelectorAll('.link').forEach(li => {
      const on = v => flags.forEach(f => {
        if (!f.shown) return;
        const t = f.o.links ? f.o.links.concat(f.o.species) : [f.o.species];
        f.el.classList.toggle('is-lit', v && (t.includes(li.dataset.a) || t.includes(li.dataset.b)));
        f.el.classList.toggle('is-dim', v && !(t.includes(li.dataset.a) || t.includes(li.dataset.b)));
      });
      const arch = v => hoverArch(li.dataset.a + '|' + li.dataset.b, v);
      li.addEventListener('mouseenter', () => { on(true); arch(true); });
      li.addEventListener('mouseleave', () => { on(false); arch(false); });
      li.addEventListener('focus', () => { on(true); arch(true); });
      li.addEventListener('blur', () => { on(false); arch(false); });
    });
  }

  // ---------------------------------------------------------------- evidence for the council
  // How the site has changed since it was acquired, up to the week on the timeline.
  // This is what the self-builders show Glasgow City Council.
  function countDecisions(site, upToWeek) {
    let actioned = 0, challenged = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const m = k && k.match(/^sg:(\d+)-(\d+)-[^:]*$/);
        if (!m || Number(m[1]) !== site || Number(m[2]) > upToWeek) continue;
        const v = localStorage.getItem(k);
        if (v === 'action') actioned++; else if (v === 'challenge') challenged++;
      }
    } catch (e) {}
    return { actioned, challenged };
  }
  function renderEvidence(week) {
    const box = $('evidence');
    if (!box || !weekly.length) return;
    const site = sites[current].properties.number;
    const upTo = weekly.slice(0, week + 1);
    const allSpecies = new Set(upTo.flatMap(w => w.species));
    const sum = k => upTo.reduce((n, w) => n + w.kinds[k], 0);
    const flagsTotal = upTo.reduce((n, w) => n + w.flags, 0);
    const dec = countDecisions(site, week);
    const max = Math.max(1, ...upTo.map(w => w.species.length));
    box.innerHTML = `
      <h4>Evidence for the council</h4>
      <p>Since ${esc(fmt(startDay, { day: 'numeric', month: 'short', year: 'numeric' }))}:</p>
      <ul class="evidence-stats">
        <li><b>${allSpecies.size}</b> species recorded</li>
        <li><b>${flagsTotal}</b> flags mapped</li>
        <li><b style="color:${LINK_COLOURS.supportive}">${sum('supportive')}</b> supportive, <b style="color:${LINK_COLOURS.regulating}">${sum('regulating')}</b> regulating, <b style="color:${LINK_COLOURS.harmful}">${sum('harmful')}</b> harmful links</li>
        <li><b>${dec.actioned}</b> interventions actioned, <b>${dec.challenged}</b> challenged</li>
      </ul>
      <p class="evidence-label">Species each week</p>
      <div class="evidence-bars" aria-hidden="true">${upTo.map(w => `<span style="height:${Math.round(w.species.length / max * 100)}%"></span>`).join('')}</div>
      <button type="button" class="sg-btn" id="evidence-csv">Download evidence (CSV)</button>`;
    $('evidence-csv').addEventListener('click', () => {
      const rows = [['week', 'from', 'to', 'flags', 'species', 'species_list', 'supportive_links', 'regulating_links', 'harmful_links', 'health', 'actioned', 'challenged']];
      upTo.forEach(w => {
        const d = countDecisions(site, w.week), prev = w.week ? countDecisions(site, w.week - 1) : { actioned: 0, challenged: 0 };
        rows.push([w.week + 1, fromDay(w.ws).toISOString().slice(0, 10), fromDay(w.we).toISOString().slice(0, 10), w.flags,
          w.species.length, w.species.map(nameOf).join('; '), w.kinds.supportive, w.kinds.regulating, w.kinds.harmful, w.health,
          d.actioned - prev.actioned, d.challenged - prev.challenged]);
      });
      const csv = rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'site-' + site + '-biodiversity-evidence.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  // ---------------------------------------------------------------- link arches
  // Each link Melon finds is drawn as an arch from the top of one flag to the top of the other,
  // rising up above the map, coloured by kind. Redrawn whenever the map moves.
  const archSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  archSvg.setAttribute('class', 'arch-layer');
  archSvg.setAttribute('aria-hidden', 'true');
  map.getCanvas().after(archSvg);
  let arches = [];   // { from, to, kind, i }
  const FLAG_TOP = 30;   // px from a flag's foot to the top of its pole
  function drawArches(links) {
    if (!SHOW_ARCHES) links = [];
    arches = (links || []).map((l, i) => l.arch && { from: l.arch.from, to: l.arch.to, kind: l.kind, i: l.a + '|' + l.b }).filter(Boolean);
    archSvg.innerHTML = arches.map(a =>
      `<path class="arch-casing" data-i="${a.i}"/><path class="arch arch-${a.kind}" data-i="${a.i}" style="stroke:${LINK_COLOURS[a.kind]}"/>`).join('');
    placeArches();
  }
  function placeArches() {
    if (!arches.length) return;
    const h = FLAG_TOP * UI;
    arches.forEach(a => {
      let p = map.project(a.from), q = map.project(a.to);
      if (q.x < p.x) [p, q] = [q, p];                        // draw left to right
      const x1 = p.x + 3, y1 = p.y - h, x2 = q.x + 3, y2 = q.y - h;
      const d = Math.hypot(x2 - x1, y2 - y1);
      const rise = Math.max(ARCH_MIN * UI, d * ARCH_HEIGHT);       // how high the arch goes above the flags
      const spread = Math.max(ARCH_MIN * UI * 0.45, d * 0.25);     // keeps the arch round even when the flags are close
      const top = Math.min(y1, y2) - rise;
      const f = n => n.toFixed(1);
      const path = `M${f(x1)} ${f(y1)} C${f(x1 - spread)} ${f(top)} ${f(x2 + spread)} ${f(top)} ${f(x2)} ${f(y2)}`;
      archSvg.querySelectorAll(`[data-i="${a.i}"]`).forEach(el => el.setAttribute('d', path));
    });
  }
  map.on('render', placeArches);
  function hoverArch(i, on) {
    archSvg.querySelectorAll(`[data-i="${i}"]`).forEach(el => el.classList.toggle('is-hover', on));
  }

  function toggle(btn, box) {
    btn.addEventListener('click', () => {
      if (btn.dataset.dragged) { delete btn.dataset.dragged; return; }   // was a drag, not a click
      const open = !box.classList.contains('is-open');
      box.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
    });
  }
  toggle($('suggest-toggle'), $('suggest'));
  toggle($('key-toggle'), $('key'));

  // Drag the Melon panel around by its title bar. A short click still opens/closes it.
  // Its position is remembered in this browser.
  (function makeDraggable(box, handle) {
    const KEY = 'insights-pos';
    // x, y in screen pixels; the panel is scaled by UI, so its own CSS pixels are divided by UI
    const place = (x, y) => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      x = Math.min(Math.max(0, x), w - box.getBoundingClientRect().width);
      const top = document.querySelector('.site-header').getBoundingClientRect().bottom;   // stay below the banner
      y = Math.min(Math.max(top, y), h - handle.getBoundingClientRect().height);
      box.style.left = x / UI + 'px'; box.style.top = y / UI + 'px'; box.style.right = 'auto';
      return [x, y];
    };
    const at = () => { const r = box.getBoundingClientRect(), b = wrap.getBoundingClientRect(); return [r.left - b.left, r.top - b.top]; };
    try { const p = JSON.parse(localStorage.getItem(KEY)); if (p) requestAnimationFrame(() => place(p[0], p[1])); } catch (e) {}
    let start = null;
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const [x, y] = at();
      start = { px: e.clientX, py: e.clientY, x, y, moved: false };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', e => {
      if (!start) return;
      const dx = e.clientX - start.px, dy = e.clientY - start.py;
      if (!start.moved && Math.hypot(dx, dy) < 5) return;
      start.moved = true;
      box.classList.add('is-dragging');
      start.last = place(start.x + dx, start.y + dy);
    });
    const end = () => {
      if (!start) return;
      if (start.moved) {
        handle.dataset.dragged = '1';
        try { localStorage.setItem(KEY, JSON.stringify(start.last)); } catch (e) {}
      }
      box.classList.remove('is-dragging');
      start = null;
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => { if (box.style.left) place(...at()); });
  })($('suggest'), $('suggest-toggle'));
  if (isPhone()) { $('suggest').classList.remove('is-open'); $('suggest-toggle').setAttribute('aria-expanded', 'false'); }

  // ---------------------------------------------------------------- key
  function buildKey() {
    const flagRows = KEY_FLAGS.map(([cat, , label]) => `<li>${keyFlagSvg(cat, 26)}<span>${esc(label)}</span></li>`).join('');
    $('key-body').innerHTML = `
      <h4>Flags</h4><ul class="key-flags">${flagRows}</ul>`;
  }

  // ---------------------------------------------------------------- hash links (#site-3)
  function openFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    const i = sites.findIndex(f => 'site-' + f.properties.number === h || f.properties.id === h);
    if (i !== -1) enterSite(i, { updateHash: false });
    else if (!h) leaveSite();
  }
  window.addEventListener('hashchange', openFromHash);

  // ---------------------------------------------------------------- load
  map.on('load', async () => {
    const [siteData, speciesData, boundary] = await Promise.all([
      fetch('data/sites.geojson', { cache: 'no-cache' }).then(r => r.json()),
      fetch('data/species.json', { cache: 'no-cache' }).then(r => r.json()),
      fetch('data/maryhill-boundary.geojson', { cache: 'no-cache' }).then(r => r.json()).catch(() => null)
    ]);
    sites = siteData.features;
    sites.forEach(f => { f.properties.colour = siteColour(f); });
    species = speciesData;
    speciesBy = Object.fromEntries(species.map(s => [s.key, s]));
    Flags.install(species);
    buildKey();

    if (boundary) {
      map.addSource('boundary', { type: 'geojson', data: boundary });
      map.addLayer({ id: 'boundary', type: 'line', source: 'boundary',
        paint: { 'line-color': INK, 'line-width': 1.5, 'line-opacity': 0.5, 'line-dasharray': [2, 3] } });
    }
    map.addSource('sites', { type: 'geojson', data: siteData });
    map.addLayer({ id: 'sites-fill', type: 'fill', source: 'sites',
      paint: { 'fill-color': ['get', 'colour'], 'fill-opacity': intro ? 0 : 0.85,
               'fill-opacity-transition': { duration: intro ? INTRO.sites : 600 } } });
    map.addLayer({ id: 'sites-line', type: 'line', source: 'sites',
      paint: { 'line-color': ['get', 'colour'], 'line-width': 2, 'line-opacity': intro ? 0 : 1,
               'line-opacity-transition': { duration: intro ? INTRO.sites : 300 } } });

    map.addLayer({ id: 'buildings-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13,
      paint: {
        'fill-extrusion-color': BUILDING_3D.colour,
        'fill-extrusion-opacity': BUILDING_3D.opacity,
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0]
      } });

    // "Site N" boxes above each site
    tags = sites.map((f, i) => {
      const [[a], [c, d]] = bboxOf(f);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = intro ? 'site-tag tag-wait' : 'site-tag';
      el.textContent = 'Site ' + f.properties.number;
      el.style.setProperty('--c', f.properties.colour);
      el.addEventListener('mouseenter', () => hoverSite(i));
      el.addEventListener('mouseleave', () => hoverSite(-1));
      el.setAttribute('aria-label', 'Enter site ' + f.properties.number + ', ' + f.properties.name);
      el.addEventListener('click', e => { e.stopPropagation(); enterSite(i); });
      return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -5] }).setLngLat([(a + c) / 2, d]).addTo(map);
    });

    map.on('click', () => closeFlag());
    map.on('click', 'sites-fill', e => {
      if (body.classList.contains('is-intro')) return;   // sites not shown yet
      const id = e.features[0].properties.id;
      const i = sites.findIndex(f => f.properties.id === id);
      if (i !== current) enterSite(i);
    });
    map.on('mouseenter', 'sites-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'sites-fill', () => { map.getCanvas().style.cursor = ''; hoverSite(-1); });
    map.on('mousemove', 'sites-fill', e => hoverSite(sites.findIndex(f => f.properties.id === e.features[0].properties.id)));

    updateOvalMask();
    lockToOverview();
    setMovable(false);
    body.classList.add('is-ready');
    if (location.hash) openFromHash();
    else playIntro();
  });

  window.addEventListener('resize', lockToOverview);
})();
