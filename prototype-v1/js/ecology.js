// Ecology model (prototype stand-in).
//
// In the real project this is Maryhill Living Network's small language model, trained on
// Scottish native species ecology. For the prototype, a small hand-written knowledge base
// does the same job: it reads one week of flag observations, finds positive and negative
// links between them, and writes suggestions for the self-builders.
//
// To change what it "knows", edit LINKS and RULES below.

window.Ecology = (function () {
  // Known relationships between species/habitats. type '+' helps biodiversity, '-' harms it.
  const LINKS = [
    { a: 'bumblebee', b: 'willowherb', type: '+', note: 'Rosebay willowherb is a major late-summer nectar source for bumblebees.' },
    { a: 'bumblebee', b: 'bramble',    type: '+', note: 'Bramble flowers feed bumblebees, and the thicket shelters their nests.' },
    { a: 'ladybird',  b: 'birch',      type: '+', note: 'Ladybirds keep aphids on young birch in check.' },
    { a: 'hedgehog',  b: 'bramble',    type: '+', note: 'Bramble thickets give hedgehogs safe cover to nest and hibernate.' },
    { a: 'robin',     b: 'bramble',    type: '+', note: 'Robins nest low in bramble and eat its berries in autumn.' },
    { a: 'frog',      b: 'water',      type: '+', note: 'Standing water gives frogs somewhere to breed.' },
    { a: 'hedgehog',  b: 'leaves',     type: '+', note: 'Leaf litter is where hedgehogs find beetles and build winter nests.' },
    { a: 'robin',     b: 'rubble',     type: '+', note: 'Invertebrates under rubble are food for robins.' },
    { a: 'knotweed',  b: 'willowherb', type: '-', note: 'Japanese knotweed shades out native plants like willowherb.' },
    { a: 'knotweed',  b: 'frog',       type: '-', note: 'Dense knotweed dries and shades the damp ground frogs depend on.' },
    { a: 'knotweed',  b: 'birch',      type: '-', note: 'Knotweed competes with young native trees for light.' },
    { a: 'fox',       b: 'hedgehog',   type: '-', note: 'Foxes can disturb or prey on hedgehogs.' },
    { a: 'heron',     b: 'frog',       type: '-', note: 'Herons hunt frogs at open water edges.' },
    { a: 'flytip',    b: 'frog',       type: '-', note: 'Oily run-off from dumped tyres can pollute the water frogs use.' },
    { a: 'compaction', b: 'birch',     type: '-', note: 'Compacted soil stops young tree roots establishing.' }
  ];

  const NEAR_M = 30; // two flags this close count as "found together"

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
    const where = {}, points = {};
    obsWeek.forEach(o => {
      const tags = o.species === 'habitat' ? o.links : o.species === 'interaction' ? o.links : [o.species];
      tags.forEach(t => {
        (points[t] = points[t] || []).push(o.lngLat);
        if (!where[t]) where[t] = whereFromText(o.text);
      });
    });
    const has = t => !!points[t];

    // Links: directly recorded interactions, or two linked things flagged close together
    const found = [];
    LINKS.forEach(L => {
      if (!has(L.a) || !has(L.b)) return;
      const direct = obsWeek.some(o => o.species === 'interaction' && o.links.includes(L.a) && o.links.includes(L.b));
      let close = false;
      if (!direct) points[L.a].forEach(p => points[L.b].forEach(q => { if (metres(p, q) < NEAR_M) close = true; }));
      if (direct || close) found.push({ ...L, evidence: direct ? 'Observed directly' : 'Flagged within ' + NEAR_M + ' m' });
    });
    found.sort((x, y) => (x.type === y.type ? 0 : x.type === '-' ? -1 : 1));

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
    const plus = found.filter(l => l.type === '+').length;
    const minus = found.length - plus;
    // A simple 0–100 "health" reading: variety of species plus the balance of links
    const health = Math.max(0, Math.min(100, Math.round(speciesCount * 9 + plus * 8 - minus * 12 + 20)));

    return { total: obsWeek.length, speciesCount, links: found, suggestions, firsts, health };
  }

  return { analyse, HABITAT_NAMES };
})();
