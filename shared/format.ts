// Everything that turns a number into words on screen. This is the only place that rounds.

import type { Ingredient } from './model.ts';
import type { Unit } from './units.ts';

/** "$4.72" */
export function dollars(value: number): string {
  const cents = Math.round(Math.abs(value) * 100);
  const whole = Math.floor(cents / 100).toLocaleString('en-US');
  const rest = String(cents % 100).padStart(2, '0');
  return `$${whole}.${rest}`;
}

/** "15¢" under a dollar, "$1.25" from a dollar up. */
export function centsOrDollars(value: number): string {
  const cents = Math.round(Math.abs(value) * 100);
  if (cents < 100) return `${cents}¢`;
  return dollars(value);
}

/** A plain number with no trailing zeros: 80, 0.5, 2.25 */
export function plainNumber(value: number, places = 2): string {
  if (!Number.isFinite(value)) return '';
  const factor = 10 ** places;
  const rounded = Math.round(value * factor) / factor;
  return String(rounded);
}

const UNIT_WORDS: Record<Exclude<Unit, 'each'>, string> = {
  g: 'g',
  kg: 'kg',
  oz: 'oz',
  lb: 'lb',
  ml: 'ml',
  l: 'L',
  floz: 'fl oz',
  tsp: 'tsp',
  tbsp: 'tbsp',
  cup: 'cups',
};

export function plural(word: string, amount: number): string {
  if (Math.abs(amount - 1) < 1e-9) return word;
  if (/(s|x|ch|sh)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

/** The word that goes after an amount: "g", "tbsp", "packets". */
export function unitWord(unit: Unit, amount: number, ing?: Pick<Ingredient, 'countWord'> | null): string {
  if (unit === 'each') return plural(ing?.countWord || 'piece', amount);
  if (unit === 'cup') return Math.abs(amount - 1) < 1e-9 ? 'cup' : 'cups';
  return UNIT_WORDS[unit];
}

/** "80 g", "1 packet", "4 tbsp" */
export function amountText(amount: number, unit: Unit, ing?: Pick<Ingredient, 'countWord'> | null): string {
  return `${plainNumber(amount)} ${unitWord(unit, amount, ing)}`;
}

/** "$7.00 for 16 oz" */
export function packageText(ing: Ingredient): string {
  return `${dollars(ing.price)} for ${amountText(ing.packAmount, ing.packUnit, ing)}`;
}

/** Read a number she typed. Accepts "1,5" and "$4". Returns null when it is not a number. */
export function readNumber(text: string): number | null {
  const cleaned = text.replace(/[$¢\s]/g, '').replace(',', '.');
  if (cleaned === '' || cleaned === '.') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}
