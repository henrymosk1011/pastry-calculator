// Number fields, plus and minus buttons, the chunky slider, and photo buttons.

import { useRef, useState, type ReactNode } from 'react';
import { plainNumber, readNumber } from '../../shared/format.ts';
import { nextStop } from '../../shared/model.ts';
import { addPhoto } from '../photos.ts';
import { buttonClass, CameraIcon, MinusIcon, PlusIcon } from './ui.tsx';

interface NumberFieldProps {
  /** Words for a screen reader, such as "Butter amount". */
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** Shown inside the box, before or after the number. */
  before?: string;
  after?: string;
  places?: number;
  /** Lowest number that counts. Smaller numbers are ignored while typing. */
  min?: number;
  /** When true, clearing the box sends null. */
  canBeEmpty?: boolean;
  placeholder?: string;
  className?: string;
  /** Show two places when she is not typing, like 0.50. For prices. */
  money?: boolean;
  id?: string;
  testId?: string;
}

/**
 * A box to type an exact number. The number keypad opens on a phone.
 * Whatever she types is used exactly as typed.
 */
export function NumberField({
  label,
  value,
  onChange,
  before,
  after,
  places = 2,
  min = 0,
  canBeEmpty = false,
  placeholder,
  className = '',
  money = false,
  id,
  testId,
}: NumberFieldProps) {
  const show = (v: number | null) => (v == null ? '' : money ? v.toFixed(2) : plainNumber(v, places));
  // What she is typing right now, and the last number that typing sent out.
  const [typed, setTyped] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(value);
  const sameAsSent = value == null || sent == null ? value === sent : Math.abs(value - sent) < 1e-6;
  // Leave her typing alone. Only rewrite the box when the number changed some other way,
  // such as the plus button or a change of batch size.
  const text = typed != null && sameAsSent ? typed : show(value);
  const beside = Boolean(before || after);

  return (
    <label
      className={`flex min-h-14 items-center justify-center ${beside ? 'gap-1.5 px-2' : 'px-3'} rounded-2xl border-2 border-edge bg-paper text-xl font-semibold focus-within:border-accent focus-within:outline-3 focus-within:outline-accent ${className}`}
    >
      <span className="sr-only">{label}</span>
      {before && (
        <span className="shrink-0 text-soft" aria-hidden="true">
          {before}
        </span>
      )}
      <input
        id={id}
        data-testid={testId}
        type="text"
        size={1}
        inputMode={places === 0 ? 'numeric' : 'decimal'}
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={placeholder}
        value={text}
        // With a unit or a dollar sign beside it, the box is only as wide as the number,
        // so the two sit together in the middle on one line: "200 g".
        style={beside ? { width: `${Math.max(text.length, placeholder?.length ?? 0, 1) + 0.4}ch` } : undefined}
        className={`min-w-0 bg-transparent py-2 text-center text-xl font-semibold text-ink outline-none placeholder:font-normal placeholder:text-soft ${
          beside ? 'max-w-full shrink' : 'flex-1'
        }`}
        onFocus={(event) => {
          setTyped(show(value));
          setSent(value);
          const input = event.currentTarget;
          // Select what is there, so typing replaces it.
          setTimeout(() => input.select(), 0);
        }}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onChange={(event) => {
          const now = event.target.value;
          setTyped(now);
          const number = readNumber(now);
          if (number == null) {
            if (canBeEmpty && now.trim() === '') {
              setSent(null);
              onChange(null);
            } else {
              setSent(value);
            }
            return;
          }
          if (number < min) {
            setSent(value);
            return;
          }
          setSent(number);
          onChange(number);
        }}
      />
      {after && (
        <span className="shrink-0 whitespace-nowrap text-base font-normal text-soft" aria-hidden="true">
          {after}
        </span>
      )}
    </label>
  );
}

interface StepButtonProps {
  direction: 1 | -1;
  word: string;
  /** Full words for a screen reader, such as "Less butter". */
  label: string;
  onPress: () => void;
  testId?: string;
}

export function StepButton({ direction, word, label, onPress, testId }: StepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      data-testid={testId}
      className={buttonClass('secondary', 'w-[4.5rem] shrink-0 flex-col gap-0 px-0! text-base')}
    >
      {direction === 1 ? <PlusIcon /> : <MinusIcon />}
      <span>{word}</span>
    </button>
  );
}

interface SliderProps {
  label: string;
  value: number;
  max: number;
  step: number;
  /** Words for the current value, such as "80 g". */
  valueText: string;
  /** Short labels under the two ends. */
  minLabel: string;
  maxLabel: string;
  onChange: (value: number) => void;
  testId?: string;
}

/**
 * A slider with a few chunky stops.
 *
 * It is built by hand so that scrolling can never move it:
 *   1. The mouse wheel is ignored.
 *   2. A finger moving up or down scrolls the page as usual.
 *   3. Only a clear sideways drag, or a plain tap on the track, changes the amount.
 */
export function Slider({ label, value, max, step, valueText, minLabel, maxLabel, onChange, testId }: SliderProps) {
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; startValue: number; dragging: boolean } | null>(null);
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState(false);

  const stops = Math.max(1, Math.round(max / step));
  const fraction = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

  const valueAt = (clientX: number): number => {
    const box = track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return Number((Math.round(f * stops) * step).toFixed(6));
  };

  const send = (next: number) => {
    if (Math.abs(next - value) > 1e-9) onChange(next);
  };

  return (
    <div className="pt-1">
      <div
        className="slider relative h-14 cursor-pointer select-none"
        data-testid={testId}
        data-value={value}
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          const mouse = event.pointerType === 'mouse';
          gesture.current = { x: event.clientX, y: event.clientY, startValue: value, dragging: mouse };
          if (mouse) {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            send(valueAt(event.clientX));
          }
        }}
        onPointerMove={(event) => {
          const g = gesture.current;
          if (!g) return;
          if (!g.dragging) {
            const dx = Math.abs(event.clientX - g.x);
            const dy = Math.abs(event.clientY - g.y);
            if (dy > 8 && dy >= dx) {
              // Moving up or down: she is scrolling. Leave the slider alone.
              gesture.current = null;
              return;
            }
            if (dx < 10 || dx < dy * 1.5) return;
            g.dragging = true;
            setDragging(true);
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          send(valueAt(event.clientX));
        }}
        onPointerUp={() => {
          if (gesture.current?.dragging) {
            justDragged.current = true;
            setTimeout(() => (justDragged.current = false), 50);
          }
          gesture.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          // The browser took over, for example to scroll. Put the amount back.
          const g = gesture.current;
          if (g?.dragging) send(g.startValue);
          gesture.current = null;
          setDragging(false);
        }}
        onClick={(event) => {
          if (justDragged.current) return;
          if ((event.target as HTMLElement).closest('[role="slider"]')) return;
          send(valueAt(event.clientX));
        }}
      >
        {/* The track runs between the centers of the first and last stop. */}
        <div ref={track} className="absolute inset-x-5 top-1/2 h-0">
          <div className="absolute inset-x-0 -top-1.5 h-3 rounded-full bg-line" />
          <div className="absolute left-0 -top-1.5 h-3 rounded-full bg-accent" style={{ width: `${fraction * 100}%` }} />
          {Array.from({ length: stops + 1 }, (_, i) => (
            <span
              key={i}
              className={`absolute -top-1 h-2 w-2 -translate-x-1/2 rounded-full ${i / stops <= fraction + 1e-9 ? 'bg-tint' : 'bg-edge'}`}
              style={{ left: `${(i / stops) * 100}%` }}
            />
          ))}
          <div
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={Number(value.toFixed(4))}
            aria-valuetext={valueText}
            aria-orientation="horizontal"
            className={`absolute -top-5 h-10 w-10 -translate-x-1/2 rounded-full border-4 border-accent bg-paper shadow-md transition-transform ${
              dragging ? 'scale-110' : ''
            }`}
            style={{ left: `${fraction * 100}%` }}
            onKeyDown={(event) => {
              let next: number | null = null;
              if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(max, nextStop(value, step, 1));
              if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = nextStop(value, step, -1);
              if (event.key === 'Home') next = 0;
              if (event.key === 'End') next = max;
              if (next == null) return;
              event.preventDefault();
              send(next);
            }}
          />
        </div>
      </div>
      <div className="-mt-1 flex justify-between px-1 text-base text-soft" aria-hidden="true">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}

/** Two big buttons that open the camera or the photo library. */
export function PhotoButtons({ onPhoto, children }: { onPhoto: (photoId: string) => void; children?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const picked = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onPhoto(await addPhoto(file));
    } catch {
      setProblem('That photo did not work. Please try another one.');
    } finally {
      setBusy(false);
    }
  };

  const labelClass = buttonClass('secondary', 'w-full cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent');

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <CameraIcon />
        Take a photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          data-testid="photo-camera"
          onChange={(event) => void picked(event.currentTarget)}
        />
      </label>
      <label className={labelClass}>
        Choose a photo
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          data-testid="photo-library"
          onChange={(event) => void picked(event.currentTarget)}
        />
      </label>
      {children}
      <p role="status" className="min-h-7 text-lg text-ink">
        {busy ? 'Getting the photo ready' : (problem ?? '')}
      </p>
    </div>
  );
}

/** A row of choices where exactly one is picked, like 1x, 2x, 3x. */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
  columns = 'grid-cols-3',
  compact = false,
  testId,
}: {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T | null;
  onChange: (value: T) => void;
  columns?: string;
  /** Less space around each choice, so two short lines of words fit on a phone. */
  compact?: boolean;
  testId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid ${compact ? 'gap-1.5' : 'gap-2'} ${columns}`}>
      {options.map((option) => {
        const picked = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={picked}
            data-testid={testId ? `${testId}-${option.value}` : undefined}
            onClick={() => onChange(option.value)}
            className={`min-h-14 rounded-2xl border-2 ${compact ? 'px-0.5' : 'px-2'} py-2 text-lg font-semibold leading-tight transition active:scale-[0.98] ${
              picked ? 'border-accent bg-accent text-white' : 'border-edge bg-paper text-ink'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
