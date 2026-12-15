// Everything she sees lives here. Every change is:
//   1. shown right away,
//   2. written to this device, so a refresh or no internet loses nothing,
//   3. sent to the server as soon as possible, so her other device sees it too.

import { useSyncExternalStore } from 'react';
import type { Ingredient, Pastry } from '../shared/model.ts';

type Kind = 'ingredient' | 'pastry';

interface Op {
  id: string;
  kind: Kind;
  key: string;
  patch: Record<string, unknown>;
  ts: number;
}

interface Data {
  ingredients: Record<string, Ingredient>;
  pastries: Record<string, Pastry>;
}

export type Auth = 'checking' | 'in' | 'out';
export type Status = 'saved' | 'saving' | 'offline';

export interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  action?: () => void;
}

export interface Snapshot extends Data {
  auth: Auth;
  /** True once there is something to show. */
  loaded: boolean;
  status: Status;
  toast: Toast | null;
  /** Goes up when a photo finishes loading or uploading. */
  photoTick: number;
}

const STORAGE_KEY = 'pastry-costs-v1';
const POLL_MS = 15_000;

let base: Data | null = null;
let outbox: Op[] = [];
let wasIn = false;

let snapshot: Snapshot = {
  auth: 'checking',
  loaded: false,
  status: 'saved',
  toast: null,
  photoTick: 0,
  ingredients: {},
  pastries: {},
};

const listeners = new Set<() => void>();

function set(change: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}

export function useStore(): Snapshot {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
}

export function getSnapshot(): Snapshot {
  return snapshot;
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ wasIn, base, outbox }));
  } catch {
    // Storage full or turned off. The server copy is still the real one.
  }
}

function applyOp(data: Data, op: Op): Data {
  const table = op.kind === 'ingredient' ? 'ingredients' : 'pastries';
  const existing = data[table][op.key];
  if (!existing && typeof op.patch.name !== 'string') return data;
  return { ...data, [table]: { ...data[table], [op.key]: { ...existing, ...op.patch, id: op.key } } };
}

/** What she sees: the last server copy, plus changes not yet sent. */
function rebuild() {
  let data: Data = base ?? { ingredients: {}, pastries: {} };
  for (const op of outbox) data = applyOp(data, op);
  set({ ingredients: data.ingredients, pastries: data.pastries, loaded: base != null });
}

// ===== Changes =====

let sending = new Set<string>();
let inFlight = false;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let retryMs = 2000;
let requestSeq = 0;
let acceptedSeq = 0;

function change(kind: Kind, key: string, patch: Record<string, unknown>) {
  const last = outbox[outbox.length - 1];
  if (last && last.kind === kind && last.key === key && !sending.has(last.id)) {
    // Fold quick changes to the same thing into one, such as dragging a slider.
    outbox[outbox.length - 1] = { ...last, patch: { ...last.patch, ...patch }, ts: Date.now() };
  } else {
    outbox.push({ id: crypto.randomUUID(), kind, key, patch, ts: Date.now() });
  }
  persist();
  rebuild();
  if (snapshot.status !== 'offline') set({ status: 'saving' });
  scheduleFlush(500);
}

export function saveIngredient(id: string, patch: Partial<Ingredient>) {
  change('ingredient', id, patch as Record<string, unknown>);
}

export function savePastry(id: string, patch: Partial<Pastry>) {
  change('pastry', id, patch as Record<string, unknown>);
}

export function newId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const tail = Math.random().toString(36).slice(2, 8);
  return slug ? `${slug}-${tail}` : `item-${tail}`;
}

// ===== Talking to the server =====

function scheduleFlush(ms: number) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flush(), ms);
}

function byId<T extends { id: string }>(list: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of list) out[item.id] = item;
  return out;
}

function accept(state: { ingredients: Ingredient[]; pastries: Pastry[] }, seq: number) {
  if (seq < acceptedSeq) return;
  acceptedSeq = seq;
  const next: Data = { ingredients: byId(state.ingredients), pastries: byId(state.pastries) };
  const same = base != null && JSON.stringify(next) === JSON.stringify(base);
  base = next;
  persist();
  if (!same || !snapshot.loaded) rebuild();
}

function signedOut() {
  wasIn = false;
  persist();
  set({ auth: 'out' });
}

async function flush(): Promise<void> {
  if (inFlight || outbox.length === 0 || snapshot.auth !== 'in') return;
  inFlight = true;
  const batch = outbox.slice();
  sending = new Set(batch.map((op) => op.id));
  const seq = ++requestSeq;
  let failed = false;
  try {
    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops: batch.map(({ kind, key, patch, ts }) => ({ kind, key, patch, ts })) }),
    });
    if (response.status === 401) {
      signedOut();
      return;
    }
    if (response.status === 400 || response.status === 413) {
      // The server will never take these. Drop them so newer changes are not stuck behind them.
      outbox = outbox.filter((op) => !sending.has(op.id));
      persist();
      rebuild();
      return;
    }
    if (!response.ok) throw new Error(`sync ${response.status}`);
    const body = (await response.json()) as { state: { ingredients: Ingredient[]; pastries: Pastry[] } };
    outbox = outbox.filter((op) => !sending.has(op.id));
    accept(body.state, seq);
    persist();
    retryMs = 2000;
    set({ status: outbox.length > 0 ? 'saving' : 'saved' });
    retryPhotos?.();
  } catch {
    failed = true;
    set({ status: 'offline' });
    scheduleFlush(retryMs);
    retryMs = Math.min(retryMs * 2, 30_000);
  } finally {
    inFlight = false;
    sending = new Set();
    if (!failed && outbox.length > 0 && snapshot.auth === 'in') scheduleFlush(0);
  }
}

async function pull(): Promise<void> {
  if (snapshot.auth !== 'in') return;
  if (inFlight) return;
  if (outbox.length > 0) return flush();
  const seq = ++requestSeq;
  try {
    const response = await fetch('/api/state');
    if (response.status === 401) return signedOut();
    if (!response.ok) throw new Error(`state ${response.status}`);
    accept(await response.json(), seq);
    if (snapshot.status === 'offline') set({ status: 'saved' });
    retryPhotos?.();
  } catch {
    set({ status: 'offline' });
  }
}

/** Called when the app wakes up, comes back online, or every few seconds. */
export function refresh() {
  retryMs = 2000;
  void pull();
}

// Photos register their retry here, so this file does not need to import them.
let retryPhotos: (() => void) | undefined;
export function onServerReachable(retry: () => void) {
  retryPhotos = retry;
}

export function photoChanged() {
  set({ photoTick: snapshot.photoTick + 1 });
}

// ===== PIN =====

export type LoginResult =
  | { ok: true }
  | { ok: false; reason: 'wrong'; triesLeft: number | null }
  | { ok: false; reason: 'locked'; minutes: number }
  | { ok: false; reason: 'offline' | 'no-pin' | 'server' };

export async function login(pin: string): Promise<LoginResult> {
  let response: Response;
  try {
    response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
  } catch {
    return { ok: false, reason: 'offline' };
  }
  const body = (await response.json().catch(() => ({}))) as { error?: string; triesLeft?: number; minutes?: number };
  if (response.ok) {
    wasIn = true;
    persist();
    set({ auth: 'in' });
    await pull();
    return { ok: true };
  }
  if (body.error === 'locked') return { ok: false, reason: 'locked', minutes: body.minutes ?? 15 };
  if (body.error === 'wrong') return { ok: false, reason: 'wrong', triesLeft: body.triesLeft ?? null };
  if (body.error === 'no-pin') return { ok: false, reason: 'no-pin' };
  return { ok: false, reason: 'server' };
}

// ===== Toasts =====

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastId = 0;

export function showToast(message: string, actionLabel?: string, action?: () => void) {
  clearTimeout(toastTimer);
  set({ toast: { id: ++toastId, message, actionLabel, action } });
  toastTimer = setTimeout(() => set({ toast: null }), action ? 20_000 : 5_000);
}

export function hideToast() {
  clearTimeout(toastTimer);
  set({ toast: null });
}

// ===== Start =====

export async function start() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      wasIn?: boolean;
      base?: Data | null;
      outbox?: Op[];
    } | null;
    if (saved) {
      wasIn = saved.wasIn === true;
      base = saved.base ?? null;
      outbox = Array.isArray(saved.outbox) ? saved.outbox : [];
    }
  } catch {
    // Nothing saved on this device yet.
  }

  if (wasIn && base) {
    // Show what this device already has, straight away.
    set({ auth: 'in' });
    rebuild();
  }

  window.addEventListener('online', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void pull();
  }, POLL_MS);

  try {
    const response = await fetch('/api/session');
    const body = (await response.json()) as { authed?: boolean };
    if (body.authed) {
      wasIn = true;
      persist();
      set({ auth: 'in' });
      if (outbox.length > 0) set({ status: 'saving' });
      await pull();
    } else {
      signedOut();
    }
  } catch {
    // No internet. A device that was already in keeps working from its own copy.
    if (wasIn && base) set({ auth: 'in', status: 'offline' });
    else set({ auth: 'out' });
  }
}
