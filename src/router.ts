// A very small router. Real links, real back button, no library.

import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

window.addEventListener('popstate', notify);

function depth(): number {
  return (history.state as { depth?: number } | null)?.depth ?? 0;
}

export function go(path: string, options: { replace?: boolean } = {}) {
  if (options.replace) history.replaceState({ depth: depth() }, '', path);
  else history.pushState({ depth: depth() + 1 }, '', path);
  window.scrollTo(0, 0);
  notify();
}

/** Go back one screen. If she opened this screen directly, go to the fallback instead. */
export function goBack(fallback: string) {
  if (depth() > 0) history.back();
  else go(fallback, { replace: true });
}

export function usePath(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => location.pathname,
  );
}

export function query(name: string): string | null {
  return new URLSearchParams(location.search).get(name);
}
