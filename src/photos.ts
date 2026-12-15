// Photos from the camera. Each one is shrunk to under 300 KB on the device,
// kept on the device until the upload works, and then stored in D1.

import { onServerReachable, photoChanged } from './store.ts';

/** We aim a little under the 300 KB limit. */
const TARGET_BYTES = 285_000;
const DB_NAME = 'pastry-costs';
const STORE = 'photos-waiting';

/** Photos picked on this device this session, or still waiting to upload. */
const local = new Map<string, string>();
const waiting = new Set<string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = run(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not a photo this device can open.'));
    };
    image.src = url;
  });
}

function draw(image: HTMLImageElement, longestSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, longestSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not shrink the photo.'))), 'image/jpeg', quality);
  });
}

/** Shrink a photo until it is under the limit. Smaller quality first, then smaller size. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await loadImage(file);
  let side = 1200;
  let quality = 0.82;
  for (let attempt = 0; attempt < 14; attempt++) {
    const blob = await draw(image, side, quality);
    if (blob.size <= TARGET_BYTES) return blob;
    if (quality > 0.55) {
      quality -= 0.09;
    } else {
      side = Math.round(side * 0.8);
      quality = 0.75;
    }
  }
  throw new Error('Could not shrink the photo enough.');
}

async function upload(id: string): Promise<void> {
  const blob = await idb<Blob | undefined>('readonly', (store) => store.get(id));
  if (!blob) {
    waiting.delete(id);
    return;
  }
  const response = await fetch(`/api/photos/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg' },
    body: blob,
  });
  if (!response.ok && response.status !== 413 && response.status !== 415) throw new Error(`photo ${response.status}`);
  waiting.delete(id);
  await idb('readwrite', (store) => store.delete(id));
}

let retrying = false;
async function retryUploads() {
  if (retrying || waiting.size === 0) return;
  retrying = true;
  try {
    for (const id of [...waiting]) await upload(id);
  } catch {
    // Still no internet. We try again the next time the server answers.
  } finally {
    retrying = false;
  }
}

/** Shrink a photo, keep it safe on this device, and start sending it. Returns its id. */
export async function addPhoto(file: Blob): Promise<string> {
  const blob = await shrinkPhoto(file);
  const id = crypto.randomUUID();
  local.set(id, URL.createObjectURL(blob));
  waiting.add(id);
  try {
    await idb('readwrite', (store) => store.put(blob, id));
  } catch {
    // No storage for waiting photos. Try the upload straight from memory instead.
    await fetch(`/api/photos/${id}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
    waiting.delete(id);
    return id;
  }
  void retryUploads();
  return id;
}

export function photoSrc(id: string): string {
  return local.get(id) ?? `/api/photos/${id}`;
}

/** On start, pick up photos that were still waiting when the app was last closed. */
export async function startPhotos() {
  onServerReachable(() => void retryUploads());
  try {
    const keys = await idb<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
    for (const key of keys) {
      const id = String(key);
      const blob = await idb<Blob | undefined>('readonly', (store) => store.get(id));
      if (!blob) continue;
      local.set(id, URL.createObjectURL(blob));
      waiting.add(id);
    }
    if (keys.length > 0) {
      photoChanged();
      void retryUploads();
    }
  } catch {
    // No waiting photos, or no storage for them.
  }
}
