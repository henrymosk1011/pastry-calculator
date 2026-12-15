// Simple drawings, shown until she takes a photo of the real thing.
// All drawn here by hand. Nothing is taken from a store or a brand.

import type { ReactNode } from 'react';
import { photoSrc } from '../photos.ts';
import { useStore } from '../store.ts';
import { useState } from 'react';

const LINE = '#6b4f3a';
const CREAM = '#fff8ea';
const DOUGH = '#f1d9a8';
const BAKED = '#e2b878';
const CLAY = '#d9905b';
const ACCENT = '#a3411f';

const stroke = { stroke: LINE, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

const DRAWINGS: Record<string, ReactNode> = {
  butter: (
    <>
      <ellipse cx="60" cy="88" rx="40" ry="6" fill="#e6d6c2" />
      <path d="M22 52 L72 44 L98 54 L98 76 L48 86 L22 74 Z" fill="#f6d77a" {...stroke} />
      <path d="M22 52 L48 62 L98 54 M48 62 L48 86" fill="none" {...stroke} />
      <path d="M22 52 L48 62 L48 86 L22 74 Z" fill="#fbe9a9" {...stroke} />
      <path d="M72 44 L98 54 L98 76" fill="none" {...stroke} />
    </>
  ),
  tub: (
    <>
      <ellipse cx="60" cy="92" rx="34" ry="5" fill="#e6d6c2" />
      <path d="M28 46 L92 46 L85 90 L35 90 Z" fill={CREAM} {...stroke} />
      <path d="M31 60 L89 60 L86 78 L34 78 Z" fill={CLAY} {...stroke} />
      <rect x="23" y="36" width="74" height="11" rx="5" fill={DOUGH} {...stroke} />
    </>
  ),
  packet: (
    <>
      <ellipse cx="60" cy="96" rx="30" ry="5" fill="#e6d6c2" />
      <g transform="rotate(-8 60 60)">
        <path d="M36 26 L84 26 L84 94 L36 94 Z" fill={CREAM} {...stroke} />
        <path d="M36 36 L84 36 M36 84 L84 84" {...stroke} />
        <circle cx="60" cy="58" r="11" fill={CLAY} {...stroke} />
        <path d="M48 74 L72 74" {...stroke} />
      </g>
    </>
  ),
  tin: (
    <>
      <ellipse cx="60" cy="94" rx="32" ry="5" fill="#e6d6c2" />
      <path d="M32 38 L32 86 C32 94 88 94 88 86 L88 38 Z" fill={CLAY} {...stroke} />
      <path d="M32 54 C32 62 88 62 88 54 L88 74 C88 82 32 82 32 74 Z" fill={CREAM} {...stroke} />
      <ellipse cx="60" cy="38" rx="28" ry="8" fill={DOUGH} {...stroke} />
    </>
  ),
  flour: (
    <>
      <ellipse cx="60" cy="98" rx="34" ry="5" fill="#e6d6c2" />
      <path d="M30 36 L90 36 L94 96 L26 96 Z" fill={CREAM} {...stroke} />
      <path d="M30 36 L38 22 L82 22 L90 36 Z" fill={DOUGH} {...stroke} />
      <path d="M60 86 L60 56" {...stroke} />
      <path d="M60 62 C52 60 50 54 52 50 C58 52 60 56 60 62 Z M60 62 C68 60 70 54 68 50 C62 52 60 56 60 62 Z M60 74 C52 72 50 66 52 62 C58 64 60 68 60 74 Z M60 74 C68 72 70 66 68 62 C62 64 60 68 60 74 Z" fill={BAKED} {...stroke} strokeWidth={2.5} />
    </>
  ),
  sugar: (
    <>
      <ellipse cx="60" cy="98" rx="36" ry="5" fill="#e6d6c2" />
      <path d="M34 34 L86 34 L90 96 L30 96 Z" fill="#fdf1e4" {...stroke} />
      <path d="M34 34 L40 22 L80 22 L86 34 Z" fill={CLAY} {...stroke} />
      <rect x="46" y="54" width="16" height="16" rx="2" fill="#ffffff" {...stroke} />
      <rect x="60" y="66" width="16" height="16" rx="2" fill="#ffffff" {...stroke} />
      <rect x="42" y="70" width="16" height="16" rx="2" fill="#ffffff" {...stroke} />
    </>
  ),
  bottle: (
    <>
      <ellipse cx="60" cy="100" rx="26" ry="5" fill="#e6d6c2" />
      <path d="M50 20 L70 20 L70 36 C82 44 84 52 84 60 L84 98 L36 98 L36 60 C36 52 38 44 50 36 Z" fill={CREAM} {...stroke} />
      <rect x="48" y="14" width="24" height="9" rx="3" fill={CLAY} {...stroke} />
      <path d="M36 62 L84 62 L84 84 L36 84 Z" fill={DOUGH} {...stroke} />
    </>
  ),
  jar: (
    <>
      <ellipse cx="60" cy="98" rx="32" ry="5" fill="#e6d6c2" />
      <rect x="30" y="38" width="60" height="58" rx="12" fill={CLAY} {...stroke} />
      <rect x="38" y="54" width="44" height="26" rx="4" fill={CREAM} {...stroke} />
      <rect x="34" y="24" width="52" height="15" rx="5" fill={DOUGH} {...stroke} />
    </>
  ),
  bag: (
    <>
      <ellipse cx="60" cy="98" rx="34" ry="5" fill="#e6d6c2" />
      <path d="M32 30 L88 30 L92 96 L28 96 Z" fill={DOUGH} {...stroke} />
      <path d="M32 30 L88 30 L86 42 L34 42 Z" fill={CLAY} {...stroke} />
      <ellipse cx="60" cy="70" rx="16" ry="12" fill={CREAM} {...stroke} />
    </>
  ),
  egg: (
    <>
      <ellipse cx="60" cy="98" rx="28" ry="5" fill="#e6d6c2" />
      <path d="M60 22 C80 22 90 52 90 68 C90 86 76 96 60 96 C44 96 30 86 30 68 C30 52 40 22 60 22 Z" fill={CREAM} {...stroke} />
      <path d="M44 50 C46 42 50 36 54 33" fill="none" {...stroke} stroke="#d9c7ae" />
    </>
  ),
  roll: (
    <>
      <ellipse cx="60" cy="94" rx="42" ry="6" fill="#e6d6c2" />
      <g transform="rotate(-12 60 62)">
        <path d="M14 70 C20 40 44 30 60 30 C76 30 100 40 106 70 C92 84 76 88 60 88 C44 88 28 84 14 70 Z" fill={BAKED} {...stroke} />
        <path d="M40 35 C34 52 34 68 42 85 M60 30 C56 50 56 70 60 88 M80 35 C86 52 86 68 78 85" fill="none" {...stroke} />
        <path d="M24 62 C27 54 31 49 35 46" fill="none" {...stroke} stroke={CREAM} />
      </g>
    </>
  ),
  pastry: (
    <>
      <ellipse cx="60" cy="96" rx="38" ry="6" fill="#e6d6c2" />
      <path d="M22 78 C22 50 40 34 60 34 C80 34 98 50 98 78 C98 88 86 92 60 92 C34 92 22 88 22 78 Z" fill={BAKED} {...stroke} />
      <path d="M44 48 C48 56 48 62 44 70 M60 44 C64 54 64 62 60 72 M76 48 C80 56 80 62 76 70" fill="none" {...stroke} stroke={ACCENT} />
    </>
  ),
};

export function Art({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true" focusable="false">
      <rect width="120" height="120" fill="#f3e9dc" />
      {DRAWINGS[name] ?? DRAWINGS.jar}
    </svg>
  );
}

/** A photo if she has taken one, otherwise the drawing. Always square corners inside a rounded frame. */
export function Picture({ photoId, art, className = '' }: { photoId?: string | null; art: string; className?: string }) {
  useStore(); // redraw when a photo finishes uploading
  const [broken, setBroken] = useState<string | null>(null);
  const showPhoto = photoId && broken !== photoId;
  return (
    <span className={`block overflow-hidden bg-sand ${className}`}>
      {showPhoto ? (
        <img
          src={photoSrc(photoId)}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setBroken(photoId)}
          draggable={false}
        />
      ) : (
        <Art name={art} />
      )}
    </span>
  );
}
