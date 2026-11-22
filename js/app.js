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
    maxZoom: 19, attributionControl: false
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
  // Start page: the map is fixed; only the sites can be clicked. Inside a site it can move.
  const HANDLERS = ['dragPan', 'scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'];
  function setMovable(on) {
    HANDLERS.forEach(h => map[h] && (on ? map[h].enable() : map[h].disable()));
    if (on) { map.touchZoomRotate.disableRotation(); }
  }

  let overviewLock = null;
  function lockToOverview() {
    if (current !== -1) return;
    map.setMaxBounds(null);
    map.setMinZoom(0);
    fitOverview(0);
    overviewLock = { bounds: map.getBounds(), zoom: map.getZoom() };
    map.setMaxBounds(overviewLock.bounds);
    map.setMinZoom(overviewLock.zoom);
  }

  // Zoom-out block inside a site: you can zoom out SITE_ZOOM_OUT levels from the site's
  // starting view (0 = none, 0.35 = very slightly, 1 = twice as far out).
  const SITE_ZOOM_OUT = 0.35;
  // No panning away: the pan limit is an oval with the same shape as the black ring.
  // The middle of the ring can move anywhere inside that oval, centred on the site.
  // SITE_PAN = size of the pan oval compared with the ring (0.5 = half its size).
  const SITE_PAN = 0.5;
  let siteOval = null;   // { c: centre (lng/lat), rx, ry: radii in degrees }
  function ringCentre() {
    const ring = $('oval-ring').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    return { x: ring.left - box.left + ring.width / 2, y: ring.top - box.top + ring.height / 2, rx: ring.width / 2, ry: ring.height / 2 };
  }
  function lockToSite(i) {
    map.once('moveend', () => {
      if (current !== i) return;
      map.setMaxBounds(null);
      map.setMinZoom(map.getZoom() - SITE_ZOOM_OUT);
      const o = ringCentre();
      const c = map.unproject([o.x, o.y]);
      const e = map.unproject([o.x + o.rx * SITE_PAN, o.y]);
      const n = map.unproject([o.x, o.y - o.ry * SITE_PAN]);
      siteOval = { c, rx: Math.abs(e.lng - c.lng), ry: Math.abs(n.lat - c.lat) };
    });
  }
  map.on('move', () => {
    if (current === -1 || !siteOval) return;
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
  function unlockSite() {
    siteOval = null;
    if (!overviewLock) return;
    map.setMinZoom(overviewLock.zoom);
    map.setMaxBounds(overviewLock.bounds);
  }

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
  function updateOvalMask() {
    const ring = $('oval-ring').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    const g = `radial-gradient(${(ring.width / 2).toFixed(1)}px ${(ring.height / 2).toFixed(1)}px at ` +
      `${(ring.left - box.left + ring.width / 2).toFixed(1)}px ${(ring.top - box.top + ring.height / 2).toFixed(1)}px, transparent 99.4%, #000 100%)`;
    veil.style.webkitMaskImage = g;
    veil.style.maskImage = g;
  }
  window.addEventListener('resize', updateOvalMask);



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
  async function enterSite(i, { updateHash = true } = {}) {
    stopPlay();
    clearFlags();
    current = i;
    const f = sites[i], p = f.properties;
    body.classList.remove('is-overview');
    body.classList.add('is-site');
    $('site-name').textContent = 'Site ' + p.number;
    $('site-place').textContent = p.name;
    styleSites();
    updateOvalMask();
    unlockSite();
    setMovable(true);
    map.fitBounds(bboxOf(f), { padding: ovalPadding(0), maxZoom: 19, duration: 1400, pitch: PITCH_SITE, bearing: 0 });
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
    history.replaceState(null, '', location.pathname + location.search);
    updateOvalMask();
    unlockSite();
    setMovable(false);
    fitOverview();
  }

  $('back-btn').addEventListener('click', leaveSite);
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
          `<button type="button" class="bubble-speaker" aria-label="Play recording">${SPEAKER}</button>` +
        `</div>` +
      `</div>` +
      `<button type="button" class="flag-pin" aria-label="${esc(sp.name)} observation, ${esc(o.date)}">` +
        Flags.svg(o.species === 'habitat' || speciesBy[o.species] ? o.species : 'habitat', 34) +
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
  let lastWeek = -1;

  function setupTimeline(data) {
    if (!data) {
      $('suggest-body').innerHTML = '<p class="muted">No observations recorded for this site yet.</p>';
      $('tl-date').textContent = '–';
      $('tl-week').textContent = '';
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
    lastWeek = -1;
    render();
  }

  function render() {
    if (current === -1 || !flags.length) return;
    const today = startDay + Number(range.value);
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

    const week = Math.floor((today - startDay) / 7);
    $('tl-date').textContent = fmt(today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    $('tl-week').textContent = 'Week ' + (week + 1) + ' of self-build';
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
  const miniFlag = k => speciesBy[k] ? Flags.svg(k, 18) : Flags.svg('habitat', 18);

  function renderSuggestions(week) {
    const ws = startDay + week * 7, we = ws + 6;
    const inWeek = obs.filter(o => { const d = toDay(o.date); return d >= ws && d <= we; });
    const before = obs.filter(o => toDay(o.date) < ws);
    const r = Ecology.analyse(inWeek, before);
    $('suggest-week').textContent = 'Week ' + (week + 1) + ' · ' + fmtShort(ws) + '–' + fmtShort(Math.min(we, endDay));

    const links = r.links.map(l => `
      <li class="link link-${l.type === '+' ? 'pos' : 'neg'}" data-a="${l.a}" data-b="${l.b}" tabindex="0">
        <span class="link-sign" aria-label="${l.type === '+' ? 'Positive' : 'Negative'} link">${l.type === '+' ? '+' : '&minus;'}</span>
        <span><strong>${esc(nameOf(l.a))} &harr; ${esc(nameOf(l.b))}</strong>
        <span class="link-note">${esc(l.note)}</span>
        <span class="link-evidence">${esc(l.evidence)}</span></span>
      </li>`).join('');

    const firsts = r.firsts.length
      ? `<div class="firsts"><h4>New to this site</h4>${r.firsts.map(k => `<span class="chip">${miniFlag(k)}${esc(nameOf(k))}</span>`).join('')}</div>`
      : '';

    $('suggest-body').innerHTML = `
      ${firsts}
      <h4>Suggestions</h4>
      <ol class="suggestions">${r.suggestions.map(s => `
        <li class="sg sg-${s.type === '+' ? 'pos' : 'neg'}" data-key="${sites[current].properties.number}-${week}-${esc(s.title)}">
          <strong>${esc(s.title)}</strong><p>${esc(s.text)}</p>
          <div class="sg-buttons">
            <button type="button" class="sg-btn" data-act="action" aria-pressed="false">Action</button>
            <button type="button" class="sg-btn" data-act="challenge" aria-expanded="false">Challenge</button>
          </div>
          <form class="sg-challenge" hidden>
            <label>Why do you disagree? The ecology model will reply next week.
              <textarea rows="2" required></textarea></label>
            <button type="submit" class="sg-btn">Send</button>
          </form>
          <p class="sg-status" hidden></p>
        </li>`).join('') || '<li class="muted">Nothing to suggest this week.</li>'}
      </ol>
      ${links ? `<h4>Links found this week</h4><ul class="links">${links}</ul>` : ''}`;

    // Action / Challenge buttons. Remembered in this browser only (prototype).
    $('suggest-body').querySelectorAll('.sg').forEach(li => {
      const key = 'sg:' + li.dataset.key;
      const status = li.querySelector('.sg-status');
      const act = li.querySelector('[data-act="action"]');
      const chal = li.querySelector('[data-act="challenge"]');
      const form = li.querySelector('.sg-challenge');
      const show = state => {
        act.setAttribute('aria-pressed', String(state === 'action'));
        act.textContent = state === 'action' ? 'Action ✓' : 'Action';
        chal.classList.toggle('is-on', state === 'challenge');
        status.hidden = !state;
        status.textContent = state === 'action' ? 'Added to this week’s actions.'
          : state === 'challenge' ? 'Challenge sent to the ecology model.' : '';
      };
      let state = null;
      try { state = localStorage.getItem(key); } catch (e) {}
      show(state);
      const save = v => { state = v; try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key); } catch (e) {} show(v); };
      act.addEventListener('click', () => { form.hidden = true; save(state === 'action' ? null : 'action'); });
      chal.addEventListener('click', () => {
        if (state === 'challenge') { save(null); return; }
        form.hidden = !form.hidden;
        chal.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) form.querySelector('textarea').focus();
      });
      form.addEventListener('submit', e => { e.preventDefault(); form.hidden = true; save('challenge'); });
    });

    // Hovering a link lights up the flags it is based on
    $('suggest-body').querySelectorAll('.link').forEach(li => {
      const on = v => flags.forEach(f => {
        if (!f.shown) return;
        const t = f.o.links ? f.o.links.concat(f.o.species) : [f.o.species];
        f.el.classList.toggle('is-lit', v && (t.includes(li.dataset.a) || t.includes(li.dataset.b)));
        f.el.classList.toggle('is-dim', v && !(t.includes(li.dataset.a) || t.includes(li.dataset.b)));
      });
      li.addEventListener('mouseenter', () => on(true));
      li.addEventListener('mouseleave', () => on(false));
      li.addEventListener('focus', () => on(true));
      li.addEventListener('blur', () => on(false));
    });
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

  // Drag the Intelligent Insights panel around by its title bar. A short click still opens/closes it.
  // Its position is remembered in this browser.
  (function makeDraggable(box, handle) {
    const KEY = 'insights-pos';
    const place = (x, y) => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      x = Math.min(Math.max(0, x), w - box.offsetWidth);
      y = Math.min(Math.max(0, y), h - handle.offsetHeight);
      box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.right = 'auto';
      return [x, y];
    };
    try { const p = JSON.parse(localStorage.getItem(KEY)); if (p) requestAnimationFrame(() => place(p[0], p[1])); } catch (e) {}
    let start = null;
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      start = { px: e.clientX, py: e.clientY, x: box.offsetLeft, y: box.offsetTop, moved: false };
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
    window.addEventListener('resize', () => { if (box.style.left) place(box.offsetLeft, box.offsetTop); });
  })($('suggest'), $('suggest-toggle'));
  if (isPhone()) { $('suggest').classList.remove('is-open'); $('suggest-toggle').setAttribute('aria-expanded', 'false'); }

  // ---------------------------------------------------------------- key
  function buildKey() {
    const flagRows = species.map(s =>
      `<li>${Flags.svg(s.key, 26)}<span>${esc(s.name)}${s.latin ? `<em>${esc(s.latin)}</em>` : ''}</span></li>`).join('');
    $('key-body').innerHTML = `
      <h4>Flags</h4><ul class="key-flags">${flagRows}</ul>
      <p class="key-note">Each flag lasts one week on the map, fading as it ages. Tap a speech bubble to hear the recording.</p>
      <h4>Map</h4><ul class="key-map" id="key-map">
        <li><span class="key-site"></span>Self-build site</li>
        <li><span class="key-building"></span>Building</li>
      </ul>`;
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
      paint: { 'fill-color': ACCENT, 'fill-opacity': 0.85, 'fill-opacity-transition': { duration: 600 } } });
    map.addLayer({ id: 'sites-line', type: 'line', source: 'sites',
      paint: { 'line-color': ACCENT, 'line-width': 2 } });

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
      el.className = 'site-tag';
      el.textContent = 'Site ' + f.properties.number;
      el.setAttribute('aria-label', 'Enter site ' + f.properties.number + ', ' + f.properties.name);
      el.addEventListener('click', e => { e.stopPropagation(); enterSite(i); });
      return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat([(a + c) / 2, d]).addTo(map);
    });

    map.on('click', () => closeFlag());
    map.on('click', 'sites-fill', e => {
      const id = e.features[0].properties.id;
      const i = sites.findIndex(f => f.properties.id === id);
      if (i !== current) enterSite(i);
    });
    map.on('mouseenter', 'sites-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'sites-fill', () => { map.getCanvas().style.cursor = ''; });

    updateOvalMask();
    lockToOverview();
    setMovable(false);
    body.classList.add('is-ready');
    if (location.hash) openFromHash();
  });

  window.addEventListener('resize', lockToOverview);
})();
