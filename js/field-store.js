// Flags recorded with the field app (field/index.html).
// PROTOTYPE: they're kept in this browser (IndexedDB), so the map shows flags recorded on the
// same phone/computer. A shared database would replace this so everyone's flags meet on one map.
// Used by both the field app and the map (window.FieldStore).
(function () {
  const DB = 'mapping-ecologies', STORE = 'field-observations';
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  function run(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const out = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
    }));
  }
  const FieldStore = {
    all: () => run('readonly', s => s.getAll())
      .then(list => (list || []).sort((a, b) => b.created - a.created))
      .catch(() => []),
    forSite: n => FieldStore.all().then(list => list.filter(o => o.site === n)),
    add: o => run('readwrite', s => s.put(o)),
    remove: id => run('readwrite', s => s.delete(id)),
  };
  window.FieldStore = FieldStore;
})();
