// The answer: what one pastry costs, and what the whole batch costs.
// Phone and iPad upright: pinned to the bottom of the screen.
// iPad on its side: a panel on the right that is always in view.

import { useEffect, useRef } from 'react';
import { centsOrDollars, dollars } from '../../shared/format.ts';
import type { PastryResult } from '../../shared/model.ts';


/**
 * When the keyboard opens on a phone it covers the bottom of the screen.
 * This lifts the bar so it sits just above the keyboard, and scrolls the
 * box she is typing in so the bar never covers it.
 */
function useStayAboveKeyboard(bar: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = bar.current;
    if (!viewport || !element) return;

    const keepFieldInView = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLInputElement)) return;
      if (getComputedStyle(element).display === 'none') return;
      const field = active.closest('label') ?? active;
      const limit = element.getBoundingClientRect().top - 12;
      const bottom = field.getBoundingClientRect().bottom;
      if (bottom > limit) window.scrollBy({ top: bottom - limit });
    };

    const place = () => {
      const covered = Math.max(0, window.innerHeight - (viewport.offsetTop + viewport.height));
      const lift = viewport.scale > 1.01 ? 0 : Math.round(covered);
      element.style.transform = lift > 0 ? `translateY(${-lift}px)` : '';
      element.dataset.keyboard = lift > 100 ? 'open' : 'closed';
      // Give the page extra room at the end, so the last box can always scroll up above the keyboard.
      document.body.style.paddingBottom = lift > 0 ? `${lift}px` : '';
      keepFieldInView();
    };

    const onFocus = () => setTimeout(keepFieldInView, 50);
    viewport.addEventListener('resize', place);
    viewport.addEventListener('scroll', place);
    document.addEventListener('focusin', onFocus);
    place();
    return () => {
      viewport.removeEventListener('resize', place);
      viewport.removeEventListener('scroll', place);
      document.removeEventListener('focusin', onFocus);
      document.body.style.paddingBottom = '';
    };
  }, [bar]);
}

export function BottomBar({ result }: { result: PastryResult }) {
  const bar = useRef<HTMLDivElement>(null);
  useStayAboveKeyboard(bar);
  return (
    <div
      ref={bar}
      data-testid="result-bar"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] wide:hidden"
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-auto mx-auto flex min-h-[4.5rem] max-w-3xl items-center justify-between gap-3 rounded-3xl bg-ink px-5 py-3 text-white shadow-2xl"
      >
        <p className="whitespace-nowrap text-4xl font-bold leading-none" data-testid="bar-each">
          {centsOrDollars(result.each)} <span className="text-2xl font-semibold">each</span>
        </p>
        <p className="text-right text-lg leading-tight" data-testid="bar-batch">
          <span className="whitespace-nowrap">Whole batch:</span>{' '}
          <span className="whitespace-nowrap font-semibold">{dollars(result.total)}</span>
        </p>
      </div>
    </div>
  );
}

export function SidePanel({ result }: { result: PastryResult }) {
  return (
    <aside className="sticky top-6 hidden w-[21rem] shrink-0 self-start wide:block" data-testid="result-panel">
      <div role="status" aria-live="polite" aria-atomic="true" className="rounded-3xl bg-ink p-6 text-white shadow-xl">
        <p className="text-lg">1 pastry costs</p>
        <p className="mt-1 whitespace-nowrap text-6xl font-bold leading-none" data-testid="panel-each">
          {centsOrDollars(result.each)} <span className="text-3xl font-semibold">each</span>
        </p>
        <p className="mt-5 text-xl" data-testid="panel-batch">
          Whole batch: <span className="font-semibold">{dollars(result.total)}</span>
        </p>
        <p className="mt-1 text-lg">
          {result.batch}x batch, makes {result.count}
        </p>
        {result.price != null && result.keepEach != null && result.keepBatch != null && (
          <div className="mt-5 border-t border-white/40 pt-5">
            <p className="text-lg">{result.keepEach < 0 ? 'Money I lose, after ingredients' : 'Money I keep, after ingredients'}</p>
            <p className="mt-1 text-xl">
              <span className="font-semibold">{centsOrDollars(result.keepEach)}</span> from 1 pastry
            </p>
            <p className="text-xl">
              <span className="font-semibold">{dollars(result.keepBatch)}</span> from all {result.count}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
