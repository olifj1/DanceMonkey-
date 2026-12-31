// The dev menu: tools for whoever looks after the app, never on the screens people dance and make things on.
// Opened by the Dev button on the start screen (play.html?mode=dance&dev=1): it needs the whole app, but looks as if
// it were on the start screen (html.dev covers the rest with the artwork), and closing it goes back there.
//   DM.Dev.add(icon, text, fn, first?)   put a tool in it
//   DM.Dev.open()
(function () {
  const DM = window.DM;
  if (!DM || !DM.Ask) return;
  const items = [];
  const size = (n) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(0)} MB`);

  const Dev = {
    add: (icon, text, fn, first = false) => (first ? items.unshift([icon, text, fn]) : items.push([icon, text, fn])),
    // After each tool the menu is there again; closing the menu leaves.
    async open() {
      document.documentElement.classList.add('ready'); // no more 'Opening…'
      for (;;) {
        let run = null;
        await DM.Ask.menu({ title: 'Dev menu', sub: DM.BackupUI ? DM.BackupUI.last() : '', items: [...items.map(([icon, text, fn]) => [icon, text, () => (run = fn)]), ['close', 'Close', () => {}]] });
        // A backup file chosen while the menu was up again.
        const busy = DM.BackupUI && DM.BackupUI.busy();
        if (run) await run();
        else if (busy) await busy;
        else break;
      }
      if (document.documentElement.classList.contains('dev')) location.replace('index.html');
    },
  };
  if (DM.BackupUI) {
    Dev.add('folder', 'Make a backup', DM.BackupUI.make);
    Dev.add('reset', 'Put a backup back', DM.BackupUI.choose);
  }
  Dev.add('gauge', 'Space used', async () => {
    const e = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    await DM.Ask.card({ title: 'Space used', text: e ? `${size(e.usage)} on this phone, with the app’s own files. Room for about ${size(e.quota - e.usage)} more.` : 'This phone doesn’t say.', no: 'Close' });
  });
  Dev.add('note', 'Sound log', async () => {
    const log = DM.Music.log().slice(-14);
    await DM.Ask.card({ title: 'Sound log', text: log.length ? log.join(' · ') : 'Nothing yet. Play something with a repeat first.', no: 'Close' });
  });
  Dev.add('refresh', 'Look for a new version', async () => {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg) await reg.update().catch(() => {});
    location.href = 'index.html';
  });
  DM.Dev = Dev;

  if (document.documentElement.classList.contains('dev')) window.addEventListener('DOMContentLoaded', () => setTimeout(Dev.open, 0));
})();
