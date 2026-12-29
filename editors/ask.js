// Asking something, in a small card over whatever is showing (never the browser's own pop-ups).
//   await DM.Ask.name({ title, value, yes })     the name typed (trimmed), or null
//   await DM.Ask.sure(title, { text, yes, danger })   true or false
//   DM.Ask.menu({ title, sub, items: [[icon, text, fn, danger?]] })   a few things to do with something
//   await DM.Ask.card({ title, body: node, yes, top })   true (yes) or false; your own fields (yes null: only Cancel)
// Call it straight from a tap, so iPhone brings up the keyboard.
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, button } = DM.UI;
  let close = null; // answers the card that's open

  function show(card, top) {
    if (close) close();
    const back = el('div', 'ask' + (top ? ' top' : ''));
    card.classList.add('ask-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    back.append(card);
    document.body.append(back);
    return new Promise((answer) => {
      close = (value = null) => {
        close = null;
        back.remove();
        answer(value);
      };
      // A tap beside the card is "no". Not the end of the hold that opened it: that began before it was there.
      let began = false;
      back.addEventListener('pointerdown', (e) => (began = e.target === back));
      back.addEventListener('click', (e) => e.target === back && began && close && close());
    });
  }
  const done = (value) => close && close(value);

  const Ask = {
    isOpen: () => !!close,
    card({ title, text, body, yes = 'OK', no = 'Cancel', danger = false, top = false }) {
      const f = el('form');
      f.append(el('h2', null, title));
      if (text) f.append(el('p', null, text));
      if (body) f.append(body);
      const r = el('div', 'ask-buttons');
      const ok = button(yes, 'btn lg ' + (danger ? 'danger' : 'primary'));
      ok.type = 'submit';
      r.append(button(no, 'btn lg', () => done(false)), ...(yes ? [ok] : []));
      f.append(r);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        done(true);
      });
      return show(f, top).then((v) => v === true);
    },
    sure: (title, { text, yes = 'Yes', danger = /^Delete/.test(yes) } = {}) => Ask.card({ title, text, yes, danger }),
    nameField(value) {
      const input = el('input', 'ask-name');
      Object.assign(input, { type: 'text', value, maxLength: 40, autocomplete: 'off', enterKeyHint: 'done' });
      input.setAttribute('aria-label', 'Name');
      // The old name selected, so typing replaces it (again a moment later for iPhone, unless typing has begun).
      input.addEventListener('focus', () => setTimeout(() => input.value === value && input.setSelectionRange(0, value.length), 0));
      return input;
    },
    async name({ title = 'Name', value = '', yes = 'Save' } = {}) {
      const input = Ask.nameField(value);
      const answer = Ask.card({ title, body: input, yes, top: true });
      input.focus();
      input.select();
      if (!(await answer)) return null;
      return input.value.trim() || null;
    },
    menu({ title, sub, items }) {
      const c = el('div', 'ask-menu');
      c.append(el('h2', null, title));
      if (sub) c.append(el('p', null, sub));
      for (const [icon, text, fn, danger] of items) {
        c.append(button(text, 'btn lg wide' + (danger ? ' danger' : ''), () => {
          done();
          fn();
        }, icon));
      }
      return show(c);
    },
  };
  DM.Ask = Ask;
})();
