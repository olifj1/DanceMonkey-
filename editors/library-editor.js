// The Library: everything collected, in the studio and as a place of its own (mode 'library', from the
// dance list). Moves (editors/move-picker.js), Clips (captured, or imported videos and mocap;
// editors/clips.js) and Songs (editors/songs-editor.js), each with one Add button.
//   DM.Library.open('moves' | 'clips' | 'songs'), DM.Library.isOpen(tab)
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
    tab = id;
    DM.Sheet.close();
    DM.Editors.render();
  }

  const showing = () => DM.Editors.isOpen('library') || (App.state.mode === 'library' && DM.Deck.isOpen('own-library'));
  DM.Library = {
    isOpen: (id) => showing() && tab === id,
    open(id) {
      if (showing()) show(id);
      else {
        tab = id;
        DM.Editors.open('library');
      }
    },
  };

  const screen = {
    label: 'Library',
    icon: 'folder',
    accent: '#34d399',
    bar(barEl) {
      const tabs = seg([['moves', 'Moves'], ['clips', 'Clips'], ['songs', 'Songs']], tab, show, 'What to show');
      tabs.classList.add('library-tabs');
      const add = button(tab === 'songs' ? 'Add' : 'Import', 'btn primary', () => (tab === 'songs' ? DM.SongsPanel.add() : input.click()), 'plus');
      add.setAttribute('aria-label', tab === 'songs' ? 'Add a song from Files' : 'Import a video or mocap');
      barEl.append(tabs);
      if (tab !== 'moves') barEl.append(add);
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
    },
  };
  DM.Editors.register({ ...screen, id: 'library', order: 15 });
  DM.Editors.register({ ...screen, id: 'own-library', mode: 'library', enter: () => (tab = 'moves') });
})();
