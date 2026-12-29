// The app's IndexedDB database ('dancemonkey'), shared by takes, videos,
// songs and the dancer's pieces. Raise VERSION when adding a store, and only ever add stores here:
// existing ones and their records are left untouched by an upgrade.
//   1: takes, takeInfo   2: videos   3: songs   4: pieces   5: moves
(function () {
  const DM = (window.DM = window.DM || {});
  const NAME = 'dancemonkey';
  const VERSION = 5;
  const STORES = ['takes', 'takeInfo', 'videos', 'songs', 'pieces', 'moves'];

  let opening = null;
  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const r = indexedDB.open(NAME, VERSION);
        r.onupgradeneeded = () => {
          const d = r.result;
          for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
        };
        r.onsuccess = () => {
          const d = r.result;
          // Another tab opening a newer version: let it, and reopen next time.
          d.onversionchange = () => {
            d.close();
            opening = null;
          };
          resolve(d);
        };
        r.onerror = () => reject(r.error);
        r.onblocked = () => reject(new Error('Close the app in other tabs and try again.'));
      });
      opening.catch(() => (opening = null));
    }
    return opening;
  }

  // Run work(transaction) and resolve with its result once the transaction is done.
  function tx(stores, mode, work) {
    return open().then(
      (d) =>
        new Promise((resolve, reject) => {
          const t = d.transaction(stores, mode);
          let result;
          Promise.resolve(work(t)).then((v) => (result = v));
          t.oncomplete = () => resolve(result);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        })
    );
  }

  const req = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });

  DM.DB = { NAME, VERSION, open, tx, req };
})();
