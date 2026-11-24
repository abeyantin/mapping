// Melon (prototype stand-in).
//
// In the project, Melon is Maryhill Living Network's own small, community-owned AI language
// model, trained on Scottish species, the natural sciences, local weather and news, the
// self-build process and local knowledge. For the prototype, a small hand-written knowledge
// base does the same job: it reads one week of flag observations, finds links between them
// (supportive, regulating or harmful) and suggests interventions for the self-builders.
//
// To change what it "knows", edit LINKS and RULES below.

window.Ecology = (function () {
  // Known relationships between species/habitats, in three kinds:
  //   supportive  one helps the other to thrive
  //   regulating  one keeps the other in check (predators, grazers, pest control): part of a
  //               healthy balance, not a problem in itself
  //   harmful     one damages the other or the habitat
  // The note is what Melon teaches the self-builders about the link.
  const LINKS = [
    { a: 'bumblebee', b: 'willowherb', kind: 'supportive', note: 'Rosebay willowherb is a major late-summer nectar source for bumblebees, and the bees pollinate it in return.' },
    { a: 'bumblebee', b: 'bramble',    kind: 'supportive', note: 'Bramble flowers feed bumblebees, and the thicket shelters their nests.' },
    { a: 'hedgehog',  b: 'bramble',    kind: 'supportive', note: 'Bramble thickets give hedgehogs safe cover to nest and hibernate.' },
    { a: 'robin',     b: 'bramble',    kind: 'supportive', note: 'Robins nest low in bramble and eat its berries in autumn, spreading the seeds.' },
    { a: 'frog',      b: 'water',      kind: 'supportive', note: 'Standing water gives frogs somewhere to breed.' },
    { a: 'hedgehog',  b: 'leaves',     kind: 'supportive', note: 'Leaf litter is where hedgehogs find beetles and build winter nests.' },
    { a: 'robin',     b: 'rubble',     kind: 'supportive', note: 'Invertebrates living under rubble are food for robins.' },
    { a: 'robin',     b: 'birch',      kind: 'supportive', note: 'Young birch gives robins song posts and caterpillars to feed their chicks.' },
    { a: 'robin',     b: 'leaves',     kind: 'supportive', note: 'Robins turn over leaf litter for worms and beetles, especially in winter.' },
    { a: 'birch',     b: 'leaves',     kind: 'supportive', note: 'Birch leaves rot down quickly, feeding the soil and the creatures living in it.' },
    { a: 'bramble',   b: 'birch',      kind: 'supportive', note: 'Bramble acts as a nurse plant: its thorns protect young birch from being trampled or browsed.' },
    { a: 'frog',      b: 'leaves',     kind: 'supportive', note: 'Frogs spend the winter tucked under damp leaf litter and logs.' },
    { a: 'ladybird',  b: 'leaves',     kind: 'supportive', note: 'Ladybirds overwinter in clusters in leaf litter and dead plant stems.' },
    { a: 'fox',       b: 'bramble',    kind: 'supportive', note: 'Foxes use bramble thickets as cover and eat the blackberries, spreading the seeds.' },
    { a: 'ladybird',  b: 'birch',      kind: 'regulating', note: 'Ladybirds eat the aphids on young birch, keeping them in check without any spraying.' },
    { a: 'fox',       b: 'hedgehog',   kind: 'regulating', note: 'Foxes hunt and disturb hedgehogs. Some predation is natural, but hedgehogs need cover to escape.' },
    { a: 'heron',     b: 'frog',       kind: 'regulating', note: 'Herons hunt frogs at open water edges, a sign there is enough prey to support a predator.' },
    { a: 'fox',       b: 'robin',      kind: 'regulating', note: 'Foxes take ground-feeding birds like robins now and then, part of a working food web.' },
    { a: 'robin',     b: 'ladybird',   kind: 'regulating', note: 'Robins eat small insects, ladybirds included, keeping numbers in balance.' },
    { a: 'knotweed',  b: 'willowherb', kind: 'harmful',    note: 'Japanese knotweed (invasive) shades out native plants like willowherb.' },
    { a: 'knotweed',  b: 'frog',       kind: 'harmful',    note: 'Dense knotweed dries and shades the damp ground frogs depend on.' },
    { a: 'knotweed',  b: 'birch',      kind: 'harmful',    note: 'Knotweed competes with young native trees for light.' },
    { a: 'flytip',    b: 'frog',       kind: 'harmful',    note: 'Oily run-off from dumped tyres can pollute the water frogs use.' },
    { a: 'compaction', b: 'birch',     kind: 'harmful',    note: 'Compacted soil stops young tree roots establishing.' },
    { a: 'knotweed',  b: 'water',      kind: 'harmful',    note: 'Knotweed spreads along wet ground and watercourses, as fragments wash downstream.' },
    { a: 'flytip',    b: 'hedgehog',   kind: 'harmful',    note: 'Hedgehogs get tangled in netting and trapped in dumped rubbish.' }
  ];
  const KINDS = ['harmful', 'regulating', 'supportive'];   // order they are listed in

  const NEAR_M = 40; // two flags this close count as "found together"

  const HABITAT_NAMES = { water: 'Standing water', compaction: 'Compacted soil', rubble: 'Rubble pile', flytip: 'Fly-tipping', leaves: 'Leaf litter' };

  // Suggestions. Each rule looks at the week (w) and returns a suggestion or nothing.
  // Rules are listed roughly in priority order; the first few that apply are shown.
  const RULES = [
    w => w.has('knotweed') && { type: '-', title: 'Deal with the knotweed now',
      text: `Japanese knotweed was flagged ${w.where('knotweed')}. Don't strim or dig it casually: tiny fragments regrow. Fence off the stand, then plan proper removal before it spreads further.` },
    w => w.has('flytip') && { type: '-', title: 'Clear the dumped tyres',
      text: `Fly-tipping was flagged ${w.where('flytip')}. Remove it and report it to the council before oil reaches the wet ground.` },
    w => w.has('fox') && w.has('hedgehog') && { type: '-', title: 'Give hedgehogs a safe refuge',
      text: `Both fox and hedgehog were recorded this week. Build a log-and-brash pile deep in the bramble ${w.has('bramble') ? w.where('bramble') : 'on the quietest edge'} so hedgehogs have cover the fox can't reach.` },
    w => w.has('frog') && w.has('water') && { type: '+', title: 'Turn the wet hollow into a pond',
      text: `Frogs and standing water are both ${w.where('water') ? 'flagged ' + w.where('water') : 'on site'}. Deepen it a little, give it one gently sloping edge, and let it fill with rainwater rather than tap water.` },
    w => w.has('bumblebee') && (w.has('willowherb') || w.has('bramble')) && { type: '+', title: 'Leave the flowers standing',
      text: `Bumblebees are feeding on ${w.has('willowherb') ? 'willowherb' : 'bramble'} ${w.where(w.has('willowherb') ? 'willowherb' : 'bramble')}. Keep construction traffic away from that patch and don't cut it back until the flowers are over.` },
    w => w.has('hedgehog') && { type: '+', title: 'Plan a hedgehog highway',
      text: `Hedgehogs are using the site ${w.where('hedgehog')}. Leave 13 × 13 cm gaps at the base of any new fence or wall so they can keep moving between gardens.` },
    w => w.has('compaction') && { type: '+', title: 'Loosen the compacted ground',
      text: `Compacted soil was flagged ${w.where('compaction')}. Sow deep-rooting natives like red clover and knapweed there to break it up, rather than bringing in machinery.` },
    w => w.has('rubble') && { type: '+', title: 'Reuse the rubble as habitat',
      text: `Instead of skipping the broken brick ${w.where('rubble')}, stack it in a sunny spot as a bug hotel. Robins and wrens will feed there.` },
    w => w.has('leaves') && { type: '+', title: 'Keep the leaf litter',
      text: `Leave the leaves piled ${w.where('leaves')} over winter. They shelter hibernating insects and hedgehogs.` },
    w => w.has('robin') && w.month >= 2 && w.month <= 5 && { type: '+', title: 'Put up a robin box',
      text: `A robin is holding territory ${w.where('robin')}. Fix an open-fronted nest box low down in thick cover nearby before nesting starts.` },
    w => w.has('ladybird') && { type: '+', title: 'No spraying',
      text: `Ladybirds are controlling aphids ${w.where('ladybird')}. Avoid any pesticides on site; they will do the job for free.` },
    w => w.has('birch') && { type: '+', title: 'Protect the young birch',
      text: `Self-seeded birch ${w.where('birch')} is the start of native woodland. Mark it so it isn't cleared during groundworks.` },
    w => w.has('heron') && { type: '+', title: 'Keep the canal edge open',
      text: 'A heron is hunting the canal edge. Keep a planted buffer between the build and the water so it is not disturbed.' },
    w => w.total < 3 && { type: '+', title: 'Take a slow walk',
      text: w.month >= 11 || w.month <= 2
        ? 'Quiet week. In winter, look for tracks in mud or frost, birds feeding, and what is sheltering under logs and stones.'
        : 'Only a few flags this week. Try one slow walk around the whole boundary at dusk, when more animals are active.' }
  ];

  const metres = (p, q) => {
    const dx = (p[0] - q[0]) * 111320 * Math.cos(p[1] * Math.PI / 180);
    const dy = (p[1] - q[1]) * 110540;
    return Math.hypot(dx, dy);
  };

  // Words like "at the north-east corner" are taken from what the builders actually said.
  const whereFromText = (t) => {
    const m = t.match(/\b((?:north|south)-(?:east|west) corner|(?:north|south|east|west) side|middle)\b/);
    return m ? 'at the ' + m[1] : '';
  };

  // obsWeek: observations in the week. obsBefore: everything before the week.
  function analyse(obsWeek, obsBefore) {
    // Tags present this week: species keys, habitat tags and species named in interactions
    const where = {}, points = {}, ids = {};
    obsWeek.forEach(o => {
      const tags = o.species === 'habitat' ? o.links : o.species === 'interaction' ? o.links : [o.species];
      tags.forEach(t => {
        (points[t] = points[t] || []).push(o.lngLat);
        (ids[t] = ids[t] || []).push(o.id);
        if (!where[t]) where[t] = whereFromText(o.text);
      });
    });
    const has = t => !!points[t];

    // Links: directly recorded interactions, or two linked things flagged close together
    const found = [];
    LINKS.forEach(L => {
      if (!has(L.a) || !has(L.b)) return;
      const direct = obsWeek.some(o => o.species === 'interaction' && o.links.includes(L.a) && o.links.includes(L.b));
      // the closest pair of flags (in different places) is where the arch is drawn
      let best = null, close = false;
      points[L.a].forEach((p, i) => points[L.b].forEach((q, j) => {
        const d = metres(p, q);
        if (d < NEAR_M) close = true;
        if (d > 0.5 && (!best || d < best.d)) best = { d, from: p, to: q, ids: [ids[L.a][i], ids[L.b][j]] };
      }));
      if (direct || close) found.push({ ...L, type: L.kind === 'harmful' ? '-' : '+',
        evidence: direct ? 'Observed directly' : 'Flagged within ' + NEAR_M + ' m', arch: best });
    });
    found.sort((x, y) => KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind));

    const month = obsWeek.length ? new Date(obsWeek[0].date).getMonth() + 1 : new Date().getMonth() + 1;
    const ctx = { has, where: t => where[t] || 'on site', total: obsWeek.length, month };
    const suggestions = [];
    for (const r of RULES) {
      const s = r(ctx);
      if (s) suggestions.push(s);
      if (suggestions.length === 3) break;
    }

    // Species seen for the first time on this site
    const seenBefore = new Set(obsBefore.map(o => o.species));
    const firsts = [...new Set(obsWeek.map(o => o.species))].filter(k => k !== 'interaction' && k !== 'habitat' && !seenBefore.has(k));

    const speciesCount = new Set(obsWeek.filter(o => o.species !== 'interaction' && o.species !== 'habitat').map(o => o.species)).size;
    const count = k => found.filter(l => l.kind === k).length;
    const kinds = { supportive: count('supportive'), regulating: count('regulating'), harmful: count('harmful') };
    // A simple 0–100 "health" reading: variety of species, supportive and regulating links
    // (a working food web) minus harmful ones
    const health = Math.max(0, Math.min(100, Math.round(speciesCount * 9 + kinds.supportive * 8 + kinds.regulating * 4 - kinds.harmful * 12 + 20)));

    const species = [...new Set(obsWeek.filter(o => o.species !== 'interaction' && o.species !== 'habitat').map(o => o.species))];
    return { total: obsWeek.length, speciesCount, species, links: found, kinds, suggestions, firsts, health };
  }

  return { analyse, HABITAT_NAMES, KINDS };
})();
