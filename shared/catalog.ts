// Turns the entries in catalog/items.json into full records, filling in sensible defaults.

import { findCommon } from './common.ts';
import { DEFAULT_QUICK, niceRange, type Ingredient, type Pastry, type RecipeLine } from './model.ts';
import type { Unit } from './units.ts';

const UNITS: Unit[] = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'floz', 'tsp', 'tbsp', 'cup', 'each'];
const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

function fail(message: string): never {
  throw new Error(message);
}

function needNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail(`${what} must be a number, 0 or more`);
  return value as number;
}

function needUnit(value: unknown, what: string): Unit {
  if (!UNITS.includes(value as Unit)) fail(`${what} must be one of: ${UNITS.join(', ')}`);
  return value as Unit;
}

export function ingredientFromCatalog(raw: Record<string, unknown>): Ingredient {
  const id = String(raw.id ?? '');
  if (!ID.test(id)) fail(`Ingredient id "${id}" must be lowercase letters, numbers, and single dashes`);
  const name = String(raw.name ?? '').trim();
  if (!name) fail(`Ingredient "${id}" needs a name`);
  const common = findCommon(name);
  const ing: Ingredient = {
    id,
    name,
    price: needNumber(raw.price, `Price of "${id}"`),
    packAmount: needNumber(raw.packAmount, `packAmount of "${id}"`),
    packUnit: needUnit(raw.packUnit, `packUnit of "${id}"`),
    art: typeof raw.art === 'string' ? raw.art : (common?.art ?? 'jar'),
    photoId: null,
  };
  if (!(ing.packAmount > 0)) fail(`packAmount of "${id}" must be more than 0`);
  const countWord = raw.countWord ?? common?.countWord;
  if (ing.packUnit === 'each' && typeof countWord === 'string') ing.countWord = countWord;
  const given = raw.gramsPerTsp != null || raw.gramsPerTbsp != null || raw.gramsPerCup != null;
  const source = given ? raw : (common ?? {});
  for (const key of ['gramsPerTsp', 'gramsPerTbsp', 'gramsPerCup'] as const) {
    const value = (source as Record<string, unknown>)[key];
    if (value != null) ing[key] = needNumber(value, `${key} of "${id}"`);
  }
  return ing;
}

export function pastryFromCatalog(raw: Record<string, unknown>, knownIngredientIds: Set<string>): Pastry {
  const id = String(raw.id ?? '');
  if (!ID.test(id)) fail(`Pastry id "${id}" must be lowercase letters, numbers, and single dashes`);
  const name = String(raw.name ?? '').trim();
  if (!name) fail(`Pastry "${id}" needs a name`);
  const makes = needNumber(raw.makes, `makes of "${id}"`);
  if (!(makes >= 1)) fail(`makes of "${id}" must be 1 or more`);
  const rawLines = Array.isArray(raw.lines) ? (raw.lines as Record<string, unknown>[]) : fail(`Pastry "${id}" needs lines`);
  const lines: RecipeLine[] = rawLines.map((l) => {
    const ingredientId = String(l.ingredientId ?? '');
    if (!knownIngredientIds.has(ingredientId)) {
      fail(`Pastry "${id}" uses "${ingredientId}", which is not in the ingredients list of catalog/items.json`);
    }
    const amount = needNumber(l.amount, `amount of "${ingredientId}" in "${id}"`);
    const range = l.max != null && l.step != null ? null : niceRange(amount);
    const max = range ? range.max : needNumber(l.max, `max of "${ingredientId}" in "${id}"`);
    const step = range ? range.step : needNumber(l.step, `step of "${ingredientId}" in "${id}"`);
    const stops = max / step + 1;
    if (!(step > 0) || stops < 5 - 1e-9 || stops > 11 + 1e-9) {
      fail(`Slider for "${ingredientId}" in "${id}" needs 5 to 11 stops, but 0 to ${max} in steps of ${step} gives ${stops}`);
    }
    return {
      ingredientId,
      amount,
      unit: needUnit(l.unit, `unit of "${ingredientId}" in "${id}"`),
      included: l.included !== false,
      max,
      step,
    };
  });
  const quick = Array.isArray(raw.quick) ? (raw.quick as unknown[]).map((q) => needNumber(q, `quick of "${id}"`)) : DEFAULT_QUICK;
  return {
    id,
    name,
    art: typeof raw.art === 'string' ? raw.art : 'pastry',
    photoId: null,
    makes,
    quick,
    lines,
    work: null,
  };
}

export interface Catalog {
  ingredients: Ingredient[];
  pastries: Pastry[];
}

export function readCatalog(json: unknown): Catalog {
  const doc = (json ?? {}) as { ingredients?: unknown; pastries?: unknown };
  const rawIngredients = Array.isArray(doc.ingredients) ? (doc.ingredients as Record<string, unknown>[]) : [];
  const rawPastries = Array.isArray(doc.pastries) ? (doc.pastries as Record<string, unknown>[]) : [];
  const ingredients = rawIngredients.map(ingredientFromCatalog);
  const ids = new Set(ingredients.map((i) => i.id));
  if (ids.size !== ingredients.length) fail('Two ingredients share the same id');
  const pastries = rawPastries.map((p) => pastryFromCatalog(p, ids));
  if (new Set(pastries.map((p) => p.id)).size !== pastries.length) fail('Two pastries share the same id');
  return { ingredients, pastries };
}
