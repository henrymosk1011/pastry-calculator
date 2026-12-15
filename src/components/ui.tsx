// Shared building blocks. Every button has a word on it and is at least 56 px tall.

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { go, goBack } from '../router.ts';
import { hideToast, useStore } from '../store.ts';

const BUTTON_BASE =
  'inline-flex min-h-14 select-none items-center justify-center gap-2 rounded-2xl px-5 py-2 text-center text-lg font-semibold leading-tight transition active:scale-[0.98]';

const BUTTON_KINDS = {
  primary: 'bg-accent text-white active:bg-accent-dark',
  secondary: 'border-2 border-edge bg-paper text-ink active:bg-sand',
  plain: 'bg-sand text-ink active:bg-line',
};

export type ButtonKind = keyof typeof BUTTON_KINDS;

export function buttonClass(kind: ButtonKind = 'secondary', extra = ''): string {
  return `${BUTTON_BASE} ${BUTTON_KINDS[kind]} ${extra}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: ButtonKind;
}

export function Button({ kind = 'secondary', className = '', type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(kind, className)} {...rest} />;
}

/** A real link that moves between screens without reloading. */
export function Link({ to, className, children, ...rest }: { to: string; className?: string; children: ReactNode; 'data-testid'?: string }) {
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        go(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

// ===== Icons. Always next to a word, never alone. =====

function Icon({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

export const PlusIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const MinusIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M5 12h14" />
  </Icon>
);
export const CheckIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const BackIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const CameraIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
    <circle cx="12" cy="13" r="3.2" />
  </Icon>
);

// ===== Screen layout =====

export function SaveStatus() {
  const { status } = useStore();
  const text = status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving' : 'Saved on this device';
  return (
    <p className="flex items-center gap-1 text-base text-soft" data-testid="save-status" data-status={status}>
      {status === 'saved' && <CheckIcon size={20} />}
      {text}
    </p>
  );
}

export function OfflineNote() {
  const { status } = useStore();
  if (status !== 'offline') return null;
  return (
    <p role="status" className="mb-4 rounded-2xl border-2 border-edge bg-paper px-4 py-3 text-base text-ink" data-testid="offline-note">
      No internet now. You can keep working. Your changes are saved on this device. They will be sent when the internet is back.
    </p>
  );
}

interface ScreenProps {
  title: string;
  /** Where the Back button goes. Leave out on the first screen. */
  back?: { to: string; label: string; before?: () => void };
  children: ReactNode;
  /** Extra room at the bottom, for screens with the pinned result bar. */
  roomForBar?: boolean;
  wideClass?: string;
}

export function Screen({ title, back, children, roomForBar, wideClass = 'max-w-3xl' }: ScreenProps) {
  useEffect(() => {
    document.title = `${title} · Pastry Costs`;
  }, [title]);
  return (
    <div
      className={`mx-auto w-full px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 ${wideClass} ${
        roomForBar ? 'pb-[calc(7.5rem+env(safe-area-inset-bottom))] wide:pb-10' : 'pb-[calc(2.5rem+env(safe-area-inset-bottom))]'
      }`}
    >
      <header className="mb-4 flex min-h-14 items-center justify-between gap-3">
        {back ? (
          <Button
            kind="plain"
            onClick={() => {
              back.before?.();
              goBack(back.to);
            }}
            data-testid="back"
          >
            <BackIcon />
            {back.label}
          </Button>
        ) : (
          <span />
        )}
        <SaveStatus />
      </header>
      <OfflineNote />
      <main>
        <h1 className="mb-5 text-3xl font-bold leading-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}

export function SectionTitle({ number, children }: { number?: number; children: ReactNode }) {
  return (
    <h2 className="mb-3 flex items-baseline gap-2 text-xl font-bold leading-tight">
      {number != null && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full bg-ink text-base font-bold text-white" aria-hidden="true">
          {number}
        </span>
      )}
      <span>
        {number != null && <span className="sr-only">Step {number}: </span>}
        {children}
      </span>
    </h2>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-line bg-paper p-4 ${className}`}>{children}</div>;
}

// ===== Ask first =====

interface ConfirmProps {
  open: boolean;
  title: string;
  detail?: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}

export function Confirm(props: ConfirmProps) {
  // Only on the page while it is asking, so a closed box can never be tapped by mistake.
  return props.open ? <ConfirmBox {...props} /> : null;
}

function ConfirmBox({ title, detail, yes, no, onYes, onNo }: ConfirmProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onNo();
      }}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(92vw,28rem)] rounded-3xl bg-paper p-6 text-ink"
    >
      <h2 id="confirm-title" className="text-2xl font-bold leading-tight">
        {title}
      </h2>
      {detail && <p className="mt-3 text-lg text-soft">{detail}</p>}
      <div className="mt-6 flex flex-col gap-3">
        <Button kind="primary" onClick={onYes} data-testid="confirm-yes">
          {yes}
        </Button>
        <Button onClick={onNo} data-testid="confirm-no">
          {no}
        </Button>
      </div>
    </dialog>
  );
}

// ===== A short message, sometimes with an undo button =====

export function ToastArea({ aboveBar }: { aboveBar: boolean }) {
  const { toast } = useStore();
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4 ${
        aboveBar ? 'bottom-[calc(7.5rem+env(safe-area-inset-bottom))] wide:bottom-6' : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {toast && (
        <div
          key={toast.id}
          className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-3xl bg-ink p-3 pl-5 text-white shadow-xl"
          data-testid="toast"
        >
          <p className="flex-1 text-lg leading-snug">{toast.message}</p>
          {toast.action && (
            <button
              type="button"
              className="min-h-14 shrink-0 rounded-2xl bg-white px-4 text-lg font-semibold text-ink active:bg-sand"
              onClick={() => {
                toast.action?.();
                hideToast();
              }}
              data-testid="toast-action"
            >
              {toast.actionLabel}
            </button>
          )}
          {!toast.action && (
            <button
              type="button"
              className="min-h-14 shrink-0 rounded-2xl border-2 border-white px-4 text-lg font-semibold text-white"
              onClick={hideToast}
            >
              OK
            </button>
          )}
        </div>
      )}
    </div>
  );
}
