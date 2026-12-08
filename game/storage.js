// Saved data. Every key the app stores must be listed in
// storage-catalogue.json and docs/EXPORT_COVERAGE.md.
// Reads go through the migrations, so older saved shapes are upgraded.
(function () {
  const DM = (window.DM = window.DM || {});

  function read(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return null;
      const value = JSON.parse(raw);
      return DM.Migrations ? DM.Migrations.upgrade(key, value) : value;
    } catch (err) {
      console.warn('Could not read saved data', key, err);
      return null;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('Could not save', key, err);
      return false;
    }
  }

  function remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (err) {
      /* storage blocked: nothing to remove */
    }
  }

  // Save at most once per `wait` ms while something (a slider) changes fast.
  function debounced(key, wait = 400) {
    let timer = 0;
    let latest = null;
    const flush = () => {
      if (timer) clearTimeout(timer);
      timer = 0;
      if (latest !== null) write(key, latest());
      latest = null;
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.hidden && flush());
    return {
      save(getValue) {
        latest = getValue;
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, wait);
      },
      flush,
    };
  }

  DM.Storage = { read, write, remove, debounced };
})();
