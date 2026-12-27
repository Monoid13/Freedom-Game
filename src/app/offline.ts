/** Register the offline worker and tell it which files this build consists of. Failure only means no offline play. */
export function goOffline(): void {
  // The game in one file has no manifest and nothing beside it to fetch, and in a sandbox even asking for the worker is refused.
  if (!import.meta.env.PROD || !document.querySelector('link[rel="manifest"]') || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
      const parts = [...document.querySelectorAll<HTMLElement>('script[src], link[href]')].map((el) => (el as HTMLScriptElement).src || (el as HTMLLinkElement).href);
      reg.active?.postMessage({ files: [...new Set([location.href.split(/[?#]/)[0]!, ...parts])] });
    }).catch(() => undefined);
  });
}
