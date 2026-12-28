// The Library: everything collected, in the studio and as a place of its own (mode 'library', from the
// dance list). Moves (editors/move-picker.js), Clips (captured, or imported videos and mocap;
// editors/clips.js), Songs (editors/songs-editor.js) Lights (saved lights; editors/light-cards.js) and
// Cameras (saved cameras; editors/shot-cards.js).
// More kinds of things to collect (backdrops …) are more tabs here, never buttons of their own.
//   DM.Library.open('moves' | 'clips' | 'songs' | 'lights' | 'cameras'), DM.Library.isOpen(tab)
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return;
  const { el, button, seg } = DM.UI;
  let tab = 'clips';

  // One picker for videos and mocap. No filter: iPhone greys out .bvh files if there is one.
  const input = el('input');
  input.type = 'file';
  input.hidden = true;
  input.className = 'clip-input';
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (file) DM.CaptureEditor.importFile(file);
  });
  document.body.append(input);

  function show(id) {
    if (tab === 'songs' && id !== 'songs') DM.SongsPanel.leave();
    if (id !== 'moves') DM.MovePicker.stop();
    if (tab === 'lights' && id !== 'lights') noLights();
    if (id === 'lights' && tab !== 'lights') lampsView();
    if (tab === 'cameras' && id !== 'cameras') noCamera();
    tab = id;
    DM.Sheet.close();
    DM.Editors.render();
  }

  const showing = () => DM.Editors.isOpen('library') || (App.state.mode === 'library' && DM.Deck.isOpen('own-library'));
  DM.Library = {
    isOpen: (id) => showing() && (id === undefined || tab === id),
    open(id) {
      if (showing()) show(id);
      else {
        tab = id;
        DM.Editors.open('library');
      }
    },
  };

  // ---- Lights: tap one to see it on the stage. The player's own are changed right here, for every dance that uses them.
  // Inside a dance they are the dance's (editors/lighting-editor.js).
  const inDance = () => App.state.mode === 'make';
  // The camera moves back so the lamps are in view (they hang above and in front).
  const lampsView = () => inDance() && App.frame('rig');
  function noLights() {
    App.showLight(null);
    App.selectLight(null);
    if (inDance()) App.frame('dancer');
  }
  let light = null;
  const again = (id) => {
    if (id !== undefined) light = id;
    DM.Editors.render();
  };
  async function newLight() {
    const made = await DM.LightCards.save(DM.Lights.lighting(light));
    if (made) again(made.id);
  }
  function lights(body) {
    if (inDance()) {
      DM.LightingEditor.forDance(body);
      return;
    }
    if (!light || !DM.Lights.get(light)) light = DM.Lights.base();
    App.showLight(light);
    const l = DM.Lights.get(light);
    const menu = (id) => DM.LightCards.menu(id, { done: again });
    body.append(DM.LightCards.grid({ on: light, pick: again, hold: menu }));
    const used = DM.Lights.uses(light).length;
    const more = el('div', 'btn-row');
    more.append(button(l.name, 'btn', () => menu(light), 'more'));
    if (l.builtIn) more.append(button('Make it mine', 'btn', newLight, 'copy'));
    body.append(
      more,
      el('p', 'hint', l.builtIn ? 'Comes with the app. Make it yours to change it.' : used ? `Used in ${DM.LightCards.many(used)}. What you change here changes there too.` : 'No dance uses it yet.'),
      DM.UI.toggle('New dances start with this', DM.Lights.base() === light, (on) => DM.Lights.setBase(on ? light : DM.Lights.FIRST))
    );
    if (!l.builtIn) DM.LightingEditor.lamps(body);
  }

  // ---- Cameras: tap one to look through it; move the view by hand and save that.
  let shot = null;
  const noCamera = () => {
    DM.Cam.preview(null);
    App.frame('dancer');
  };
  const lookAgain = (id) => {
    shot = id;
    DM.Editors.render(true);
  };
  async function newShot() {
    const made = await DM.ShotCards.save();
    if (made) lookAgain(made.id);
  }
  function cameras(body) {
    const S = DM.Shots;
    if (!shot || !S.get(shot)) shot = 'front';
    const s = S.get(shot);
    DM.Cam.preview(shot);
    const menu = (id) => DM.ShotCards.menu(id, { done: lookAgain });
    body.append(
      button('Save the view I see now', 'btn primary wide cam-new', newShot, 'camera'),
      el('p', 'hint', 'Move the picture with your fingers: one to turn, two to zoom and slide.'),
      DM.ShotCards.grid({ on: shot, pick: lookAgain, hold: menu })
    );
    const more = el('div', 'btn-row');
    more.append(button(s.name, 'btn', () => menu(shot), 'more'));
    if (!s.builtIn) more.append(button('Change to this view', 'btn', () => {
      const v = DM.Cam.views();
      S.change(shot, { view: s.how === 'still' ? v.stage : v.dancer });
      lookAgain(shot);
    }, 'check'));
    body.append(more);
    if (!s.builtIn) body.append(DM.UI.chips('How it moves', S.HOW, s.how, (how) => {
      S.change(shot, { how });
      DM.Cam.preview(null);
      lookAgain(shot);
    }));
  }

  const screen = {
    label: 'Library',
    icon: 'folder',
    accent: '#34d399',
    bar(barEl) {
      const tabs = seg([['moves', 'Moves'], ['clips', 'Clips'], ['songs', 'Songs'], ['lights', 'Lights'], ['cameras', 'Cameras']], tab, show, 'What to show');
      tabs.classList.add('library-tabs');
      barEl.append(tabs);
      const [label, add] = { clips: ['Import a video or mocap', () => input.click()], songs: ['Add a song from Files', () => DM.SongsPanel.add()], lights: !inDance() && ['New lights', newLight] }[tab] || [];
      if (add) barEl.append(DM.UI.iconButton('plus', label, add, 'btn icon-only primary'));
    },
    render(body) {
      if (tab === 'moves') {
        body.append(DM.MovePicker.tiles(DM.MovePicker.playing(), (m) => {
          DM.MovePicker.play(m.id);
          const top = body.scrollTop;
          DM.Editors.render();
          body.scrollTop = top;
        }));
        return;
      }
      if (tab === 'lights') {
        lights(body);
        return;
      }
      if (tab === 'cameras') {
        cameras(body);
        return;
      }
      if (tab === 'songs') {
        DM.SongsPanel.render(body);
        return;
      }
      body.append(...DM.CaptureEditor.progress(), DM.Clips.node, el('p', 'hint', 'Import takes videos of someone dancing, which are tracked frame by frame, and mocap files (.bvh).'));
      DM.Clips.refresh();
    },
    leave() {
      DM.MovePicker.stop();
      DM.SongsPanel.leave();
      DM.CaptureEditor.quiet();
      if (tab === 'lights') noLights();
      if (tab === 'cameras') noCamera();
    },
  };
  DM.Editors.register({ ...screen, id: 'library', order: 15, enter: () => tab === 'lights' && lampsView(), again: () => (tab === 'lights' ? lampsView() : DM.Cam.isFree() && DM.Cam.dance()) });
  DM.Editors.register({ ...screen, id: 'own-library', mode: 'library', enter: () => (tab = 'moves') });
})();
