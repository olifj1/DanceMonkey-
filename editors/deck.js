// The deck: the panel that shares the screen with the scene, the same size on
// every screen (along the bottom in portrait, down the right in landscape).
//
//   DM.Deck.register({ id, mode: 'play' | 'make' | 'game', label, icon, accent,
//                      bar?(barEl), render(bodyEl), flush?, enter?(), leave?() })
//     bar      fills the deck's top bar (the screen's main controls); without it
//              the bar shows the label
//     render   fills the deck's body (call DM.Deck.render() to redraw)
//     flush    the body has no padding and doesn't scroll (e.g. the timeline)
//     enter / leave  when the screen opens / closes (also on switching modes)
//   DM.Deck.open(id), DM.Deck.isOpen(id), DM.Deck.render(), DM.Deck.renderBar()
//   DM.Deck.pick(mode, fn)  choose which screen a mode opens with (fn → id)
//
// Details open in the sheet, which covers the deck (not the scene) and is
// always the same size:
//   DM.Sheet.open({ id, title, sub?, icon? | swatch?, render(bodyEl), onClose? })
//   DM.Sheet.close(), DM.Sheet.render(), DM.Sheet.isOpen(id?), DM.Sheet.setTitle(title, sub)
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

  const ofMode = (mode) => screens.filter((s) => s.mode === mode);

  function buildTabs() {
    const list = ofMode(App.state.mode);
    tabsEl.replaceChildren(
      ...list.map((s) => {
        const b = el('button', 'deck-tab' + (s === current ? ' on' : ''));
        b.type = 'button';
        b.dataset.screen = s.id;
        b.append(DM.Icons.el(s.icon || 'sparkles', 22), el('span', null, s.label));
        b.addEventListener('click', () => open(s.id));
        return b;
      })
    );
  }

  function setAccent(colour) {
    document.documentElement.style.setProperty('--accent', colour);
    if (App.setAccent) App.setAccent(colour);
  }

  function open(id) {
    const s = screens.find((x) => x.id === id);
    if (!s) return;
    Sheet.close();
    if (current !== s) {
      const before = current;
      current = s;
      if (before && before.leave) before.leave();
      last[s.mode] = s.id;
      remember();
      setAccent(s.accent || '#ff5c8a');
      if (s.enter) s.enter();
    }
    tabsEl.querySelectorAll('.deck-tab').forEach((b) => b.classList.toggle('on', b.dataset.screen === id));
    render();
  }

  function renderBar() {
    if (!current) return;
    barEl.replaceChildren();
    if (current.bar) current.bar(barEl);
    else barEl.append(titleBlock(current.label));
  }

  function render() {
    if (!current) return;
    renderBar();
    bodyEl.replaceChildren();
    bodyEl.className = 'deck-body' + (current.flush ? ' flush' : '');
    bodyEl.scrollTop = 0;
    current.render(bodyEl);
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
  let spec = null;
  let clearTimer = 0;

  const Sheet = {
    open(s) {
      clearTimeout(clearTimer);
      spec = s;
      Sheet.setTitle(s.title, s.sub);
      sheetIcon.replaceChildren();
      if (s.swatch) {
        const sw = el('span', 'swatch');
        sw.style.background = s.swatch;
        sheetIcon.append(sw);
      } else sheetIcon.append(DM.Icons.el(s.icon || 'sliders', 18));
      Sheet.render();
      sheetEl.classList.add('open');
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
      sheetEl.setAttribute('aria-hidden', 'true');
      // Empty it once it has faded, so nothing hidden can be tapped.
      clearTimer = setTimeout(() => sheetBody.replaceChildren(), 220);
      if (was.onClose) was.onClose();
    },
    isOpen: (id) => !!spec && (id === undefined || spec.id === id),
    id: () => (spec ? spec.id : null),
  };
  $('sheet-close').addEventListener('click', () => Sheet.close());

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
  };
})();
