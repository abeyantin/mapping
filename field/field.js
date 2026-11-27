// Mapping Ecologies field app.
// The self-builders' phone app: photograph a physical flag on site, let Melon suggest which
// flag it is, add what you saw. Time and GPS are recorded automatically and the site is worked
// out from the GPS. Saved flags appear on the Mapping Ecologies map (see js/field-store.js).
//
// Screens: My flags → Camera → Confirm → Saved
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const dateOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  // Same 7 flags and species as the map (js/app.js: KEY_FLAGS, CATEGORY)
  const FLAGS = [
    ['plant', 'plant.png', 'Plant'], ['insect', 'insect.png', 'Insect'], ['flying-insect', 'flying insect.png', 'Flying insect'],
    ['bird', 'bird.png', 'Bird'], ['animal', 'animal.png', 'Animal'], ['human', 'human .png', 'Human'],
    ['environmental', 'environmental .png', 'Environmental']
  ].map(([key, file, name]) => ({ key, name, src: '../flags/' + encodeURIComponent(file) }));
  const flagBy = k => FLAGS.find(f => f.key === k) || FLAGS[6];
  const SPECIES = {
    plant: [['birch', 'Silver birch'], ['willowherb', 'Rosebay willowherb'], ['knotweed', 'Japanese knotweed'], ['bramble', 'Bramble']],
    insect: [['ladybird', 'Ladybird']],
    'flying-insect': [['bumblebee', 'Buff-tailed bumblebee']],
    bird: [['robin', 'Robin'], ['heron', 'Grey heron']],
    animal: [['hedgehog', 'Hedgehog'], ['fox', 'Red fox'], ['frog', 'Common frog']],
    human: [['flytip', 'Fly-tipping'], ['compaction', 'Soil compaction']],
    environmental: [['water', 'Standing water'], ['leaves', 'Leaf litter'], ['rubble', 'Rubble']]
  };

  // ---------------------------------------------------------------- sites
  let SITES = [];
  const sitesReady = fetch('../data/sites.geojson', { cache: 'no-cache' }).then(r => r.json()).then(g => {
    SITES = g.features.map(f => ({ number: f.properties.number, name: f.properties.name, ring: f.geometry.coordinates[0] }))
      .sort((a, b) => a.number - b.number);
  }).catch(() => {});
  const siteBy = n => SITES.find(s => s.number === n) || null;
  function inside([x, y], ring) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  const siteAt = p => (p && SITES.find(s => inside(p, s.ring))) || null;
  // PROTOTYPE: when you're not standing on a site (e.g. showing this at uni), picking a site puts
  // the flag at a random spot inside it so it still appears on the map.
  function pointIn(site) {
    const xs = site.ring.map(p => p[0]), ys = site.ring.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i < 500; i++) {
      const p = [x0 + Math.random() * (x1 - x0), y0 + Math.random() * (y1 - y0)];
      if (inside(p, site.ring)) return p.map(v => +v.toFixed(6));
    }
    return [+((x0 + x1) / 2).toFixed(6), +((y0 + y1) / 2).toFixed(6)];
  }

  // ---------------------------------------------------------------- screens
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('is-active', s.id === id));
    if (id !== 's-camera') stopCamera();
  }

  // ---------------------------------------------------------------- 1. My flags
  async function renderList() {
    const list = await FieldStore.all();
    $('list-title').textContent = list.length ? `My flags (${list.length})` : 'My flags';
    if (!list.length) {
      $('list').innerHTML = '<p class="empty">No flags recorded yet.<br><br>Plant a flag on site, then photograph it here. ' +
        'Melon will read the flag and place it on the Mapping Ecologies map.</p>';
      return;
    }
    $('list').innerHTML = list.map(o => {
      const f = flagBy(o.flag), site = siteBy(o.site);
      return `<article class="card">
        <img class="thumb" src="${o.photo}" alt="">
        <div class="info">
          <p class="title"><img src="${f.src}" alt="">${esc(o.speciesName || f.name)}</p>
          <p class="meta">${site ? esc(site.name) : 'Site ' + o.site}</p>
          <p class="meta">${o.date} · ${o.time}</p>
          ${o.text && !o.autoText ? `<p class="text">${esc(o.text)}</p>` : ''}
          <p class="status">On the map ✓</p>
        </div>
        <button type="button" class="del" data-id="${esc(o.id)}" aria-label="Delete">&times;</button>
      </article>`;
    }).join('');
  }
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('.del');
    if (!b || !confirm('Delete this flag? It will also disappear from the map.')) return;
    await FieldStore.remove(b.dataset.id);
    renderList();
  });
  $('new-btn').addEventListener('click', openCamera);

  // ---------------------------------------------------------------- 2. Camera + GPS
  let stream = null, gps = null;
  function startGps() {
    gps = new Promise(resolve => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lngLat: [+p.coords.longitude.toFixed(6), +p.coords.latitude.toFixed(6)], accuracy: Math.round(p.coords.accuracy) }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
  }
  async function openCamera() {
    show('s-camera');
    startGps();
    $('cam-msg').hidden = true;
    $('shutter').disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      $('video').srcObject = stream;
      await $('video').play().catch(() => {});
      $('shutter').disabled = false;
    } catch (err) {
      $('cam-msg').hidden = false;
      $('cam-msg').textContent = 'The camera isn\'t available here. Use "Choose photo" to pick a photo of a flag instead.';
    }
  }
  function stopCamera() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    $('video').srcObject = null;
  }
  $('cam-cancel').addEventListener('click', () => show('s-list'));

  // Shrink the photo so it stays small enough to keep on the phone
  function toJpeg(source, w, h) {
    const max = 1200, k = Math.min(1, max / Math.max(w, h));
    const c = $('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.75);
  }
  $('shutter').addEventListener('click', () => {
    const v = $('video');
    if (!v.videoWidth) return;
    startConfirm(toJpeg(v, v.videoWidth, v.videoHeight), new Date());
  });
  $('file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      // a chosen photo keeps the time it was taken (as far as the browser can tell)
      startConfirm(toJpeg(img, img.naturalWidth, img.naturalHeight), new Date(file.lastModified || Date.now()));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });

  // ---------------------------------------------------------------- 3. Confirm
  let draft = null;
  async function startConfirm(photo, takenAt) {
    show('s-confirm');
    $('s-confirm').querySelector('.scroll').scrollTop = 0;
    draft = { photo, takenAt, flag: null, species: null, site: null, lngLat: null, accuracy: null, placed: 'gps' };
    $('photo').src = photo;
    $('notes').value = '';
    $('save').disabled = true;
    renderFlags();
    renderSpecies();

    // Melon reads the photo
    // PROTOTYPE: no image recognition yet. Melon suggests the flag most often recorded at this
    // site (or Plant), and the self-builder confirms or corrects it.
    $('melon').classList.add('is-reading');
    $('melon-text').textContent = 'Melon is reading your photo…';
    $('f-when').textContent = `${dateOf(takenAt)} · ${timeOf(takenAt)}`;
    $('f-where').textContent = 'Finding your location…';
    $('f-site').textContent = '';
    renderSites();

    const [pos] = await Promise.all([gps, sitesReady, new Promise(r => setTimeout(r, 1400))]);
    if (draft.photo !== photo) return;   // retaken meanwhile
    if (pos) Object.assign(draft, pos);
    const here = siteAt(draft.lngLat);
    if (here && !draft.site) draft.site = here.number;
    renderWhere();
    renderSites();

    const history = await FieldStore.all();
    const counts = {};
    history.filter(o => !draft.site || o.site === draft.site).forEach(o => { counts[o.flag] = (counts[o.flag] || 0) + 1; });
    const guess = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || ['plant'])[0];
    $('melon').classList.remove('is-reading');
    if (!draft.flag) {
      draft.flag = guess;
      $('melon-text').textContent = `Melon thinks this is a ${flagBy(guess).name.toLowerCase()} flag. Tap another flag if it's wrong.`;
      renderFlags();
      renderSpecies();
    } else {
      $('melon-text').textContent = `Thanks, Melon has noted that this is a ${flagBy(draft.flag).name.toLowerCase()} flag.`;
    }
    updateSave();
  }

  function renderFlags() {
    $('flag-grid').innerHTML = FLAGS.map(f =>
      `<button type="button" class="flag-cell${draft.flag === f.key ? ' is-on' : ''}" data-flag="${f.key}">
        <img src="${f.src}" alt="">${f.name}</button>`).join('');
  }
  $('flag-grid').addEventListener('click', e => {
    const b = e.target.closest('[data-flag]');
    if (!b) return;
    const wasGuess = draft.flag && draft.flag !== b.dataset.flag && !$('melon').classList.contains('is-reading');
    draft.flag = b.dataset.flag;
    draft.species = null;
    if (wasGuess) $('melon-text').textContent = `Thanks, Melon will learn from this: it's a ${flagBy(draft.flag).name.toLowerCase()} flag.`;
    renderFlags();
    renderSpecies();
    updateSave();
  });

  function renderSpecies() {
    $('species-wrap').hidden = !draft.flag;
    if (!draft.flag) return;
    $('species').innerHTML = SPECIES[draft.flag].map(([k, name]) =>
      `<button type="button" data-sp="${k}" class="${draft.species === k ? 'is-on' : ''}">${name}</button>`).join('');
  }
  $('species').addEventListener('click', e => {
    const b = e.target.closest('[data-sp]');
    if (!b) return;
    draft.species = draft.species === b.dataset.sp ? null : b.dataset.sp;
    renderSpecies();
  });

  function renderWhere() {
    const site = siteBy(draft.site);
    $('f-where').textContent = draft.placed === 'chosen'
      ? 'Placed on the site you chose (no GPS fix on site)'
      : draft.lngLat ? `${draft.lngLat[1].toFixed(5)}, ${draft.lngLat[0].toFixed(5)}  (±${draft.accuracy} m)`
      : 'No GPS position. Allow location, or choose the site below.';
    $('f-site').className = site ? 'is-site' : 'is-off';
    $('f-site').textContent = site ? site.name : 'Not on a self-build site. Choose one below.';
  }
  function renderSites() {
    $('sites').innerHTML = SITES.map(s =>
      `<button type="button" data-site="${s.number}" class="${draft.site === s.number ? 'is-on' : ''}">${esc(s.name)}</button>`).join('');
  }
  $('sites').addEventListener('click', e => {
    const b = e.target.closest('[data-site]');
    if (!b) return;
    draft.site = +b.dataset.site;
    const here = siteAt(draft.lngLat);
    // GPS is inside the chosen site: keep it. Otherwise drop the flag somewhere on that site.
    if (!here || here.number !== draft.site) { draft.placed = 'chosen'; draft.chosenPoint = pointIn(siteBy(draft.site)); }
    else draft.placed = 'gps';
    renderWhere();
    renderSites();
    updateSave();
  });

  function updateSave() { $('save').disabled = !(draft.flag && draft.site); }

  $('retake').addEventListener('click', openCamera);

  $('save').addEventListener('click', async () => {
    if ($('save').disabled) return;
    $('save').disabled = true;
    const t = draft.takenAt, f = flagBy(draft.flag);
    const sp = draft.species && SPECIES[draft.flag].find(([k]) => k === draft.species);
    const notes = $('notes').value.trim();
    const obs = {
      id: 'field-' + t.getTime(),
      site: draft.site,
      flag: draft.flag,
      species: sp ? sp[0] : null,
      speciesName: sp ? sp[1] : null,
      date: dateOf(t),
      time: timeOf(t),
      lngLat: draft.placed === 'chosen' ? draft.chosenPoint : draft.lngLat,
      accuracy: draft.placed === 'chosen' ? null : draft.accuracy,
      text: notes || `${sp ? sp[1] : f.name} flag photographed on site.`,
      autoText: !notes,
      photo: draft.photo,
      created: Date.now(),
      source: 'field-app'
    };
    try {
      await FieldStore.add(obs);
    } catch (err) {
      alert('Could not save the flag: ' + err.message);
      $('save').disabled = false;
      return;
    }
    const site = siteBy(obs.site);
    $('saved-flag').innerHTML = `<img src="${f.src}" alt="${f.name} flag">`;
    $('saved-text').textContent = `${sp ? sp[1] : f.name} · ${site.name} · ${obs.date} ${obs.time}`;
    $('saved-map').href = '../index.html#site-' + obs.site;
    show('s-saved');
  });

  $('saved-done').addEventListener('click', () => { renderList(); show('s-list'); });

  sitesReady.then(renderList);
})();
