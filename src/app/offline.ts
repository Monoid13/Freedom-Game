/** True once the browser holds a whole copy of this build, so that the page opens without a network. */
export const offlineReady = (): boolean => document.documentElement.dataset.offline === 'ready';

/** Register the offline worker and tell it which files this build consists of. Failure only means no offline play. */
export function goOffline(): void {
  // The game in one file has no manifest and nothing beside it to fetch, and in a sandbox even asking for the worker is refused.
  if (!import.meta.env.PROD || !document.querySelector('link[rel="manifest"]') || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  const { serviceWorker } = navigator;
  const parts = [...document.querySelectorAll<HTMLElement>('script[src], link[href]')].map((el) => (el as HTMLScriptElement).src || (el as HTMLLinkElement).href);
  const files = [...new Set([location.href.split(/[?#]/)[0]!, ...parts])];
  const ask = (): void => { if (!offlineReady()) void serviceWorker.ready.then((reg) => { reg.active?.postMessage({ files }); }); };
  serviceWorker.addEventListener('message', (e: MessageEvent<{ offline?: string }>) => { if (e.data?.offline) document.documentElement.dataset.offline = e.data.offline; });
  serviceWorker.startMessages();
  // Not after everything has loaded: whoever loses the network a moment later should have the game already.
  void serviceWorker.register('./sw.js').then(ask).catch(() => undefined);
  // A newer worker may keep its copies differently, and a copy that failed for want of a network is made when it is back.
  serviceWorker.addEventListener('controllerchange', () => { delete document.documentElement.dataset.offline; ask(); });
  window.addEventListener('online', ask);
}
