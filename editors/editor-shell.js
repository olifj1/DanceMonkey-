// The Make-mode dock: a tab per editor. Each editor registers with
// DM.Editors.register({ id, label, render(panelEl), enter?(), leave?(), soon? }).
(function () {
  const DM = window.DM;
  const editors = [];
  let current = null;

  // Read the last open tab now: opening the first tab below writes over it.
  let savedTab = null;
  try {
    savedTab = sessionStorage.getItem('dancemonkey.editor.tab');
  } catch (err) {
    /* private mode: fine */
  }

  const tabs = document.getElementById('dock-tabs');
  const panel = document.getElementById('dock-panel');

  function register(ed) {
    editors.push(ed);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dock-tab';
    b.textContent = ed.label;
    b.dataset.editor = ed.id;
    b.addEventListener('click', () => open(ed.id));
    tabs.appendChild(b);
    if (!current) open(ed.id);
  }

  function open(id) {
    const ed = editors.find((e) => e.id === id);
    if (!ed) return;
    // Let the editor being left tidy up (the Capture tab stops the camera).
    const changed = current !== ed;
    if (current && changed && current.leave) current.leave();
    current = ed;
    if (changed && ed.enter) ed.enter();
    try {
      sessionStorage.setItem('dancemonkey.editor.tab', id);
    } catch (err) {
      /* private mode: fine */
    }
    tabs.querySelectorAll('.dock-tab').forEach((b) => b.classList.toggle('on', b.dataset.editor === id));
    render();
  }

  function render() {
    if (!current) return;
    panel.replaceChildren();
    if (current.soon) {
      const card = document.createElement('div');
      card.className = 'soon';
      const h = document.createElement('h3');
      h.textContent = `${current.label} — coming soon`;
      const p = document.createElement('p');
      p.textContent = current.soon;
      card.append(h, p);
      panel.append(card);
      return;
    }
    current.render(panel);
  }

  DM.Editors = {
    register,
    open,
    render,
    isOpen: (id) => current && current.id === id,
    restore() {
      if (savedTab) open(savedTab);
    },
  };

  // Editors still to be built, so the plan is visible in the app.
  window.addEventListener('DOMContentLoaded', () => {
    register({ id: 'moves', label: 'Moves', soon: 'Turn takes into dance moves: trim them to the beat, clean them up, fix poses by hand and preview them slowed down or mirrored.' });
    register({ id: 'songs', label: 'Songs', soon: 'Add music, tap along to set the beat, and mark the verses and choruses.' });
    register({ id: 'routines', label: 'Routines', soon: 'Lay moves along a song on a beat timeline. The same timeline becomes the player\'s Create mode.' });
    register({ id: 'stage', label: 'Stage', soon: 'Choose and shape the stage, add props, and set up camera angles for Play.' });
    DM.Editors.restore();
  });
})();
