// The dev menu: tools for whoever looks after the app, never on the screens people dance and make things on.
// Opened by the Dev button on the start screen (play.html?mode=dance&dev=1).
//   DM.Dev.add(icon, text, fn, first?)   put a tool in it
//   DM.Dev.open()
(function () {
  const DM = window.DM;
  if (!DM || !DM.Ask) return;
  const items = [];
  const size = (n) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(0)} MB`);

  const Dev = {
    add: (icon, text, fn, first = false) => (first ? items.unshift([icon, text, fn]) : items.push([icon, text, fn])),
    open: () => DM.Ask.menu({ title: 'Dev menu', sub: DM.BackupUI ? DM.BackupUI.last() : '', items }),
  };
  if (DM.BackupUI) {
    Dev.add('folder', 'Make a backup', DM.BackupUI.make);
    Dev.add('reset', 'Put a backup back', DM.BackupUI.choose);
  }
  Dev.add('gauge', 'Space used', async () => {
    const e = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    DM.Ask.card({ title: 'Space used', text: e ? `${size(e.usage)} on this phone, with the app’s own files. Room for about ${size(e.quota - e.usage)} more.` : 'This phone doesn’t say.', no: 'Close' });
  });
  Dev.add('refresh', 'Look for a new version', async () => {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg) await reg.update().catch(() => {});
    location.href = 'index.html';
  });
  DM.Dev = Dev;

  const url = new URL(location.href);
  if (url.searchParams.has('dev')) {
    url.searchParams.delete('dev');
    history.replaceState(null, '', url);
    window.addEventListener('DOMContentLoaded', () => setTimeout(Dev.open, 0));
  }
})();
