// Registers the service worker so the app works offline from the Home Screen.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline support is off:', err));
  });
}
