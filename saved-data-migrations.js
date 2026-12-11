// Upgrades saved data when a stored format changes.
// Each step maps an old shape to a new one and is safe to run again.
// Never require players to clear their data: add a step here instead.
(function () {
  const DM = (window.DM = window.DM || {});

  const STEPS = {
    // dancemonkey.avatar.v1 — { version, design, onlySaved?, parts: [...] }
    // (a missing design means 1; game/avatar-data.js moves older designs aside)
    'dancemonkey.avatar.v1': [
      (data) => {
        if (!data || typeof data !== 'object') return null;
        if (!Array.isArray(data.parts)) data.parts = [];
        if (!data.version) data.version = 1;
        return data;
      },
    ],
    'dancemonkey.avatar.previous.v1': [
      (data) => (data && Array.isArray(data.parts) ? data : null),
    ],
    // dancemonkey.lighting.v1 — { version, ambient, ambientColour, backdrop, lights: [...] }
    'dancemonkey.lighting.v1': [
      (data) => {
        if (!data || typeof data !== 'object') return null;
        if (!Array.isArray(data.lights)) data.lights = [];
        return data;
      },
    ],
    // dancemonkey.routines.v1 — { version, seeded, current, routines: [{ id, name, songId, blocks }] }
    'dancemonkey.routines.v1': [
      (data) => {
        if (!data || typeof data !== 'object') return null;
        if (!Array.isArray(data.routines)) data.routines = [];
        for (const r of data.routines) if (!Array.isArray(r.blocks)) r.blocks = [];
        if (!data.version) data.version = 1;
        return data;
      },
    ],
    // dancemonkey.play.v1 — { songId } (null = no music)
    'dancemonkey.play.v1': [
      (data) => (data && typeof data === 'object' ? data : null),
    ],
  };

  function upgrade(key, value) {
    const steps = STEPS[key];
    if (!steps) return value;
    return steps.reduce((v, step) => (v == null ? v : step(v)), value);
  }

  DM.Migrations = { upgrade };
})();
