// Checks what a device sends before it is saved. Anything odd is dropped.

export type Kind = 'ingredient' | 'pastry';

const UNITS = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'floz', 'tsp', 'tbsp', 'cup', 'each'];
const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

type Check = (value: unknown) => boolean;

const isNumber: Check = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9;
const isText =
  (max: number): Check =>
  (v) =>
    typeof v === 'string' && v.length > 0 && v.length <= max;
const isUnit: Check = (v) => UNITS.includes(v as string);
const isIdOrNull: Check = (v) => v === null || (typeof v === 'string' && ID.test(v));
const isNumberOrNull: Check = (v) => v === null || isNumber(v);
/** A time in milliseconds, such as when something was removed. */
const isTimeOrNull: Check = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e14);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isLines: Check = (v) =>
  Array.isArray(v) &&
  v.length <= 60 &&
  v.every(
    (l) =>
      isObject(l) &&
      typeof l.ingredientId === 'string' &&
      ID.test(l.ingredientId) &&
      isNumber(l.amount) &&
      isUnit(l.unit) &&
      typeof l.included === 'boolean' &&
      isNumber(l.max) &&
      isNumber(l.step) &&
      (l.step as number) > 0,
  );

const isWork: Check = (v) => {
  if (v === null) return true;
  if (!isObject(v)) return false;
  if (!isNumber(v.count) || ![1, 2, 3].includes(v.batch as number) || !isNumberOrNull(v.price)) return false;
  if (!isObject(v.lines)) return false;
  const entries = Object.entries(v.lines);
  return (
    entries.length <= 60 &&
    entries.every(([id, s]) => ID.test(id) && isObject(s) && isNumber(s.amount) && typeof s.included === 'boolean')
  );
};

const isQuick: Check = (v) => Array.isArray(v) && v.length <= 8 && v.every(isNumber);

const FIELDS: Record<Kind, Record<string, Check>> = {
  ingredient: {
    name: isText(80),
    price: isNumber,
    packAmount: (v) => isNumber(v) && (v as number) > 0,
    packUnit: isUnit,
    countWord: isText(30),
    gramsPerTsp: isNumberOrNull,
    gramsPerTbsp: isNumberOrNull,
    gramsPerCup: isNumberOrNull,
    art: isText(30),
    photoId: isIdOrNull,
    deletedAt: isTimeOrNull,
  },
  pastry: {
    name: isText(80),
    art: isText(30),
    photoId: isIdOrNull,
    makes: (v) => isNumber(v) && (v as number) >= 1,
    quick: isQuick,
    lines: isLines,
    work: isWork,
    deletedAt: isTimeOrNull,
  },
};

/** Keep only the fields we know, with values of the right shape. Null when nothing is left. */
export function cleanPatch(kind: Kind, patch: unknown): Record<string, unknown> | null {
  if (!isObject(patch)) return null;
  const out: Record<string, unknown> = {};
  for (const [field, check] of Object.entries(FIELDS[kind])) {
    if (field in patch && check(patch[field])) out[field] = patch[field];
  }
  return Object.keys(out).length > 0 ? out : null;
}
