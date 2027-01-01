// The deck: the panel that shares the screen with the scene, the same size on
// every screen (along the bottom in portrait, down the right in landscape).
// Under it, the navigation: a button for each of the mode's screens. While changing a routine: Routine, Capture, Library,
// Dancer. Watching one, the deck is lower and has none (body.watching; editors/routine-editor.js).
//
//   DM.Deck.register({ id, mode: 'make' | 'dancer' | 'library' | 'capture' | 'game', label, icon, accent, order?,
//                      bar?(barEl), render(bodyEl), flush?, enter?(), leave?() })
//     bar      fills the deck's top bar (the screen's main controls); without it
//              the bar shows the label
//     render   fills the deck's body (call DM.Deck.render() to redraw, render(true) to stay where it's scrolled to)
//     flush    the body has no padding and doesn't scroll (e.g. the timeline)
//     enter / leave  when the screen opens / closes (also on switching modes); again: its button tapped while it's open
//   DM.Deck.open(id), DM.Deck.isOpen(id), DM.Deck.render(), DM.Deck.renderBar()
//   DM.Deck.pick(mode, fn)  choose which screen a mode opens with (fn → id)
//
// Details open in the sheet, which slides in from the right over the deck,
// always the same size, while the screen slides left leaving a strip showing;
// ✕, tapping the strip or swiping right slides back:
//   DM.Sheet.open({ id, title, sub?, icon? | swatch?, render(bodyEl), onClose? })
//   DM.Sheet.close(), DM.Sheet.render(), DM.Sheet.isOpen(id?), DM.Sheet.setTitle(title, sub)
//   DM.Sheet.leave(then)   for everything a finger can press that would close it: with `unsaved()` in the sheet, it asks first
// Opening another sheet replaces the one showing; onClose runs when it is
// closed with ✕, or when the screen changes.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return;
  const $ = (id) => document.getElementById(id);
  const { el } = DM.UI;

  const barEl = $('deck-bar');
  const bodyEl = $('deck-body');
  const tabsEl = $('deck-tabs');

  const screens = [];
  const pickers = {};
  let current = null;
  const KEY = 'dancemonkey.deck.v1'; // sessionStorage: the last screen per mode
  let last = {};
  try {
    last = JSON.parse(sessionStorage.getItem(KEY) || '{}') || {};
  } catch (err) {
    last = {};
  }
  const remember = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(last));
    } catch (err) {
      /* private mode: fine */
    }
  };

  const ofMode = (mode) => screens.filter((s) => s.mode === mode).sort((a, b) => (a.order || 50) - (b.order || 50));

  // A place of its own (the dancer, the Library, Capture) has none: its back button goes to the dances.
  function buildTabs() {
    tabsEl.replaceChildren(
      ...(App.alone() ? [] : ofMode(App.state.mode)).map((s) => {
        const b = el('button', 'deck-tab' + (s === current ? ' on' : ''));
        b.type = 'button';
        b.dataset.screen = s.id;
        b.style.setProperty('--tab', s.accent || 'var(--accent)');
        b.append(DM.Icons.el(s.icon || 'sparkles', 22), el('span', null, s.label));
        b.addEventListener('click', () => Sheet.leave(() => open(s.id)));
        return b;
      })
    );
    document.body.classList.toggle('no-tabs', App.alone() || tabsEl.children.length < 2);
  }

  function setAccent(colour) {
    document.documentElement.style.setProperty('--accent', colour);
    // In the studio the floor ring is the dance's (game/stage-setup.js), not the screen's.
    if (App.state.mode === 'game') App.setAccent(colour);
  }

  function open(id) {
    const s = screens.find((x) => x.id === id);
    if (!s) return;
    Sheet.close();
    if (current !== s) {
      const before = current;
      current = s;
      if (before && before.leave) before.leave();
      document.body.dataset.screen = s.id;
      last[s.mode] = s.id;
      remember();
      setAccent(s.accent || '#ff5c8a');
      if (s.enter) s.enter();
    } else if (s.again) s.again();
    else if (DM.Cam && DM.Cam.isFree()) DM.Cam.dance(); // its button again: the usual view
    buildTabs();
    render();
  }

  function renderBar() {
    if (!current) return;
    barEl.replaceChildren();
    barEl.className = 'deck-bar';
    if (current.bar) current.bar(barEl);
    else barEl.append(titleBlock(current.label));
    if (!current.flush) barEl.append(DM.Undo.buttons()); // the Routine has them beside its name
  }

  // keep: stay where it was scrolled to.
  function render(keep = false) {
    if (!current) return;
    const top = keep === true ? bodyEl.scrollTop : 0;
    renderBar();
    bodyEl.replaceChildren();
    bodyEl.className = 'deck-body' + (current.flush ? ' flush' : '');
    current.render(bodyEl);
    bodyEl.scrollTop = top;
  }

  // A title (and a smaller line under it) for a bar.
  function titleBlock(title, sub) {
    const t = el('div', 'bar-title');
    t.append(el('h2', null, title));
    if (sub) t.append(el('p', null, sub));
    return t;
  }

  // The mode changed (or the page started): open that mode's screen.
  function modeChanged() {
    const mode = App.state.mode;
    const list = ofMode(mode);
    if (current && current.mode !== mode) {
      Sheet.close();
      const before = current;
      current = null;
      if (before.leave) before.leave();
    }
    const want = (pickers[mode] && pickers[mode]()) || last[mode];
    const target = list.find((x) => x.id === want) || list[0];
    buildTabs();
    if (target) open(target.id);
  }

  App.on((what) => {
    if (what === 'mode') modeChanged();
  });

  // ---- The sheet -------------------------------------------------------------------
  const sheetEl = $('sheet');
  const sheetBody = $('sheet-body');
  const sheetTitle = $('sheet-title');
  const sheetSub = $('sheet-sub');
  const sheetIcon = $('sheet-icon');
  const deckEl = $('deck');
  const peek = $('peek-back');
  let spec = null;
  let clearTimer = 0;

  const Sheet = {
    open(s) {
      // Details need the whole deck: leave the mini view first.
      if (view === 'mini') setView('deck');
      clearTimeout(clearTimer);
      if (!spec || spec.id !== s.id) sheetBody.replaceChildren(); // from its top, not where the last one was scrolled to
      spec = s;
      Sheet.setTitle(s.title, s.sub);
      aboutIt.replaceChildren(...(s.about ? [DM.UI.info(s.about)] : []));
      sheetIcon.replaceChildren();
      if (s.swatch) {
        const sw = el('span', 'swatch');
        sw.style.background = s.swatch;
        sheetIcon.append(sw);
      } else sheetIcon.append(DM.Icons.el(s.icon || 'sliders', 18));
      Sheet.render();
      sheetEl.classList.add('open');
      deckEl.classList.add('detail');
      sheetEl.setAttribute('aria-hidden', 'false');
    },
    render() {
      if (!spec) return;
      const top = sheetBody.scrollTop;
      sheetBody.replaceChildren();
      spec.render(sheetBody);
      sheetBody.scrollTop = top;
    },
    setTitle(title, sub) {
      sheetTitle.textContent = title || '';
      sheetSub.textContent = sub || '';
    },
    close() {
      if (!spec) return;
      const was = spec;
      spec = null;
      sheetEl.classList.remove('open');
      deckEl.classList.remove('detail');
      sheetEl.setAttribute('aria-hidden', 'true');
      // Empty it once it has faded, so nothing hidden can be tapped.
      clearTimer = setTimeout(() => sheetBody.replaceChildren(), 220);
      if (was.onClose) was.onClose();
    },
    async leave(then) {
      const was = spec;
      if (was && was.unsaved && was.unsaved() && !(await DM.Ask.sure('Leave without saving?', { text: 'What you changed here will be lost.', yes: 'Leave' }))) return;
      if (spec === was) then();
    },
    isOpen: (id) => !!spec && (id === undefined || spec.id === id),
    id: () => (spec ? spec.id : null),
  };
  $('sheet-close').addEventListener('click', () => Sheet.leave(Sheet.close));
  $('sheet-close').before(DM.Undo.buttons());
  const aboutIt = el('span', 'sheet-about');
  sheetEl.querySelector('.sheet-head .undo').before(aboutIt);
  peek.addEventListener('click', () => Sheet.leave(Sheet.close));
  // Swipe right on the sheet's header (or the strip) to slide back.
  (function swipeBack() {
    let x0 = null;
    let y0 = 0;
    let dx = 0;
    const startOn = (node) =>
      node.addEventListener('pointerdown', (e) => {
        if (!spec) return;
        x0 = e.clientX;
        y0 = e.clientY;
        dx = 0;
      });
    startOn(sheetEl.querySelector('.sheet-head'));
    startOn(peek);
    sheetBody.addEventListener('touchstart', (e) => {
      if (!spec || e.touches.length !== 1) return;
      if (e.target.closest('input, canvas, .slide, .tap-pad, .chips, .seg, .who-row')) return; // these slide sideways themselves
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      dx = 0;
    }, { passive: true });
    const moveTo = (x, y) => {
      if (x0 === null) return;
      dx = x - x0;
      // Only a clearly sideways swipe (sliders and scrolling stay as they are).
      if (Math.abs(y - y0) > Math.abs(dx) || dx < 12) return;
      sheetEl.classList.add('dragging');
      sheetEl.style.transform = `translateX(${dx}px)`;
    };
    const end = () => {
      if (x0 === null) return;
      x0 = null;
      sheetEl.classList.remove('dragging');
      sheetEl.style.transform = '';
      if (dx > 80) Sheet.leave(Sheet.close);
    };
    window.addEventListener('pointermove', (e) => e.pointerType !== 'touch' && moveTo(e.clientX, e.clientY));
    window.addEventListener('pointerup', (e) => e.pointerType !== 'touch' && end());
    window.addEventListener('touchmove', (e) => e.touches.length === 1 && moveTo(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  })();

  // Views, cycled by the button over the scene: 'deck' (normal) → 'mini' (the
  // Routine's bar and timeline in a low strip, no tabs) → 'full' (just the dancer) → 'deck'.
  const viewBtn = $('theatre-toggle');
  const VIEWS = () => (App.alone() || document.body.classList.contains('watching') ? ['deck', 'full'] : ['deck', 'mini', 'full']);
  let view = 'deck';
  function setView(next) {
    view = next;
    Sheet.close();
    document.body.classList.toggle('mini', view === 'mini');
    document.body.classList.toggle('theatre', view === 'full');
    if (viewBtn) {
      viewBtn.replaceChildren(DM.Icons.el(view === 'full' ? 'unfull' : 'full', 20));
      viewBtn.setAttribute('aria-label', view === 'full' ? 'Back to the controls' : 'More room for the dancer');
    }
    // The mini view is the Routine's.
    if (view === 'mini' && App.state.mode === 'make' && !DM.Deck.isOpen('routines')) DM.Deck.open('routines');
    App.emit('view');
  }
  if (viewBtn) viewBtn.addEventListener('click', () => Sheet.leave(() => setView(VIEWS()[(VIEWS().indexOf(view) + 1) % VIEWS().length])));
  // The games have no mini view, and the Dance layer has no deck at all.
  App.on((what) => what === 'mode' && (App.state.mode === 'dance' || (App.state.mode !== 'make' && view === 'mini')) && view !== 'deck' && setView('deck'));

  DM.Sheet = Sheet;
  DM.Deck = {
    register(s) {
      screens.push(s);
    },
    open,
    render,
    renderBar,
    titleBlock,
    pick(mode, fn) {
      pickers[mode] = fn;
    },
    isOpen: (id) => !!current && current.id === id,
    current: () => current,
    view: () => view,
    setView,
  };
})();
