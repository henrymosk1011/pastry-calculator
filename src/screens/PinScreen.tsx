// The PIN screen. Asked once per device, then remembered for a year.

import { useCallback, useEffect, useState } from 'react';
import { login } from '../store.ts';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinScreen() {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Pastry Costs';
  }, []);

  const submit = useCallback(async (full: string) => {
    setBusy(true);
    setMessage(null);
    const result = await login(full);
    setBusy(false);
    if (result.ok) return;
    setPin('');
    if (result.reason === 'wrong') {
      const left = result.triesLeft;
      setMessage(
        left == null
          ? 'That PIN is not right. Please try again.'
          : `That PIN is not right. You have ${left} ${left === 1 ? 'try' : 'tries'} left.`,
      );
    } else if (result.reason === 'locked') {
      setMessage(`Too many wrong tries. Please wait ${result.minutes} ${result.minutes === 1 ? 'minute' : 'minutes'} and try again.`);
    } else if (result.reason === 'offline') {
      setMessage('No internet right now. Please try again when you are online.');
    } else if (result.reason === 'no-pin') {
      setMessage('The PIN has not been set up yet.');
    } else {
      setMessage('Something went wrong. Please try again.');
    }
  }, []);

  const press = useCallback(
    (digit: string) => {
      if (busy) return;
      setPin((current) => {
        if (current.length >= 6) return current;
        const next = current + digit;
        if (next.length === 6) void submit(next);
        return next;
      });
    },
    [busy, submit],
  );

  const erase = useCallback(() => setPin((current) => current.slice(0, -1)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      if (event.key === 'Backspace') erase();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, erase]);

  const keyClass =
    'min-h-[4.5rem] rounded-3xl border-2 border-edge bg-paper text-3xl font-semibold text-ink transition active:scale-[0.97] active:bg-sand';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 py-8">
      <h1 className="text-center text-3xl font-bold">Pastry Costs</h1>
      <p className="mt-2 text-center text-xl text-soft">Type your 6 digit PIN</p>

      <div className="mt-6 flex justify-center gap-3" role="img" aria-label={`${pin.length} of 6 digits typed`} data-testid="pin-dots">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`h-5 w-5 rounded-full border-2 ${i < pin.length ? 'border-accent bg-accent' : 'border-edge bg-paper'}`} />
        ))}
      </div>

      <p role="alert" className="mt-4 min-h-14 text-center text-lg font-semibold text-accent" data-testid="pin-message">
        {busy ? 'Checking' : (message ?? '')}
      </p>

      <div className="mt-2 grid grid-cols-3 gap-3">
        {KEYS.map((key) => (
          <button key={key} type="button" className={keyClass} onClick={() => press(key)} data-testid={`key-${key}`}>
            {key}
          </button>
        ))}
        <span />
        <button type="button" className={keyClass} onClick={() => press('0')} data-testid="key-0">
          0
        </button>
        <button type="button" className={`${keyClass} text-xl`} onClick={erase} data-testid="key-erase">
          Erase
        </button>
      </div>
    </main>
  );
}
