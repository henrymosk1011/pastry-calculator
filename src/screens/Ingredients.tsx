// Screen 3: My ingredients and prices.
// Tap an ingredient to change its price or package size. Every pastry updates right away.

import { useState } from 'react';
import { centsOrDollars, packageText, unitWord } from '../../shared/format.ts';
import { calculate, type Ingredient, type Pastry } from '../../shared/model.ts';
import { packUnitsLike, type Unit } from '../../shared/units.ts';
import { Picture } from '../components/Art.tsx';
import { Choices, NumberField, PhotoButtons } from '../components/inputs.tsx';
import { Button, buttonClass, Card, Confirm, Link, Screen, SectionTitle, ToastArea } from '../components/ui.tsx';
import { goBack } from '../router.ts';
import { saveIngredient, savePastry, showToast, useStore } from '../store.ts';
import { NotFound } from './NotFound.tsx';

function pastriesUsing(ingredientId: string, pastries: Record<string, Pastry>): Pastry[] {
  return Object.values(pastries)
    .filter((p) => !p.deletedAt && p.lines.some((line) => line.ingredientId === ingredientId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function removeIngredient(ing: Ingredient) {
  saveIngredient(ing.id, { deletedAt: Date.now() });
  showToast(`${ing.name} was removed.`, 'Put it back', () => saveIngredient(ing.id, { deletedAt: null }));
}

export function removePastry(pastry: Pastry) {
  savePastry(pastry.id, { deletedAt: Date.now() });
  showToast(`${pastry.name} was removed.`, 'Put it back', () => savePastry(pastry.id, { deletedAt: null }));
}

export function IngredientsPage() {
  const { ingredients, pastries } = useStore();
  const all = Object.values(ingredients).sort((a, b) => a.name.localeCompare(b.name));
  const mine = all.filter((i) => !i.deletedAt);
  const removedIngredients = all.filter((i) => i.deletedAt);
  const removedPastries = Object.values(pastries)
    .filter((p) => p.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <Screen title="My ingredients and prices" back={{ to: '/', label: 'My pastries' }} wideClass="max-w-5xl">
        <p className="mb-4 text-lg text-soft">Tap an ingredient to change its price or package size.</p>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {mine.map((ing) => (
            <li key={ing.id}>
              <Link
                to={`/ingredients/${ing.id}`}
                data-testid={`ingredient-row-${ing.id}`}
                className="flex h-full items-center gap-3 rounded-3xl border border-line bg-paper p-3 shadow-sm transition active:scale-[0.98]"
              >
                <Picture photoId={ing.photoId} art={ing.art} className="h-24 w-24 shrink-0 rounded-2xl" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold leading-tight">{ing.name}</span>
                  <span className="mt-1 block text-lg text-soft">{packageText(ing)}</span>
                  <span className="mt-2 inline-block rounded-xl bg-sand px-3 py-1 text-lg font-semibold">Change</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link to="/add-ingredient" className={buttonClass('primary')} data-testid="add-ingredient">
            Add an ingredient
          </Link>
          <Link to="/add-pastry" className={buttonClass('secondary')} data-testid="add-pastry">
            Add a pastry
          </Link>
        </div>

        {(removedIngredients.length > 0 || removedPastries.length > 0) && (
          <section className="mt-10" aria-labelledby="removed" data-testid="removed">
            <div id="removed">
              <SectionTitle>Removed</SectionTitle>
            </div>
            <p className="mb-3 text-lg text-soft">Nothing is gone for good. Tap Put back to use it again.</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {removedIngredients.map((ing) => (
                <li key={ing.id} className="flex items-center gap-3 rounded-2xl border border-line bg-paper p-2 pl-4">
                  <span className="min-w-0 flex-1 text-lg font-semibold">{ing.name}</span>
                  <Button
                    aria-label={`Put back ${ing.name}`}
                    onClick={() => saveIngredient(ing.id, { deletedAt: null })}
                    data-testid={`restore-${ing.id}`}
                  >
                    Put back
                  </Button>
                </li>
              ))}
              {removedPastries.map((pastry) => (
                <li key={pastry.id} className="flex items-center gap-3 rounded-2xl border border-line bg-paper p-2 pl-4">
                  <span className="min-w-0 flex-1 text-lg font-semibold">{pastry.name} (pastry)</span>
                  <Button
                    aria-label={`Put back ${pastry.name}`}
                    onClick={() => savePastry(pastry.id, { deletedAt: null })}
                    data-testid={`restore-${pastry.id}`}
                  >
                    Put back
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Screen>
      <ToastArea aboveBar={false} />
    </>
  );
}

const UNIT_NAMES: Record<Unit, string> = {
  g: 'grams (g)',
  kg: 'kilograms (kg)',
  oz: 'ounces (oz)',
  lb: 'pounds (lb)',
  ml: 'milliliters (ml)',
  l: 'liters (L)',
  floz: 'fluid ounces (fl oz)',
  tsp: 'teaspoons (tsp)',
  tbsp: 'tablespoons (tbsp)',
  cup: 'cups',
  each: 'pieces',
};

export function unitName(unit: Unit, ing?: Pick<Ingredient, 'countWord'> | null): string {
  if (unit === 'each') return unitWord('each', 2, ing);
  return UNIT_NAMES[unit];
}

export function IngredientEdit({ id }: { id: string }) {
  const { ingredients, pastries } = useStore();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ing = ingredients[id];
  if (leaving) return null;
  if (!ing || ing.deletedAt) return <NotFound />;

  const usedIn = pastriesUsing(id, pastries);
  const units = packUnitsLike(ing.packUnit);

  return (
    <>
      <Screen title={ing.name} back={{ to: '/ingredients', label: 'Ingredients' }}>
        <div className="space-y-5">
          <Card>
            <label htmlFor="ingredient-price" className="block text-xl font-bold">
              Price of one package
            </label>
            <NumberField
              id="ingredient-price"
              label="Price of one package, in dollars"
              value={ing.price}
              onChange={(v) => v != null && saveIngredient(id, { price: v })}
              before="$"
              className="mt-2 max-w-56 text-2xl"
              testId="ingredient-price"
            />
          </Card>

          <Card>
            <label htmlFor="ingredient-size" className="block text-xl font-bold">
              How much is in one package
            </label>
            <NumberField
              id="ingredient-size"
              label="How much is in one package"
              value={ing.packAmount}
              onChange={(v) => v != null && v > 0 && saveIngredient(id, { packAmount: v })}
              after={unitWord(ing.packUnit, ing.packAmount, ing)}
              className="mt-2 max-w-64 text-2xl"
              testId="ingredient-size"
            />
            {units.length > 1 && (
              <div className="mt-3">
                <Choices<Unit>
                  label="Package measured in"
                  value={ing.packUnit}
                  onChange={(unit) => saveIngredient(id, { packUnit: unit })}
                  options={units.map((unit) => ({ value: unit, label: unitName(unit, ing) }))}
                  columns="grid-cols-2"
                  testId="pack-unit"
                />
              </div>
            )}
            <p className="mt-3 text-lg text-soft" data-testid="package-text">
              Now: {packageText(ing)}
            </p>
          </Card>

          <Card>
            <h2 className="text-xl font-bold">Pastries that use it</h2>
            {usedIn.length === 0 ? (
              <p className="mt-2 text-lg text-soft">No pastry uses this yet.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {usedIn.map((pastry) => (
                  <li key={pastry.id} className="flex justify-between gap-3 text-lg" data-testid={`used-in-${pastry.id}`}>
                    <span>{pastry.name}</span>
                    <span className="font-semibold">{centsOrDollars(calculate(pastry, ingredients).each)} each</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-lg text-soft">These update as soon as you change the price.</p>
          </Card>

          <Card>
            <label htmlFor="ingredient-name" className="block text-xl font-bold">
              Name
            </label>
            <input
              id="ingredient-name"
              type="text"
              defaultValue={ing.name}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(event) => {
                const name = event.target.value.trim();
                if (name) saveIngredient(id, { name });
              }}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              className="mt-2 min-h-14 w-full rounded-2xl border-2 border-edge bg-paper px-4 text-xl font-semibold focus:border-accent"
              data-testid="ingredient-name"
            />
          </Card>

          <Card>
            <h2 className="text-xl font-bold">Photo</h2>
            <p className="mt-1 text-lg text-soft">Use a photo of the exact package you buy.</p>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
              <Picture photoId={ing.photoId} art={ing.art} className="h-44 w-44 shrink-0 self-center rounded-3xl" />
              <div className="flex-1">
                <PhotoButtons onPhoto={(photoId) => saveIngredient(id, { photoId })}>
                  {ing.photoId && (
                    <Button onClick={() => saveIngredient(id, { photoId: null })} data-testid="use-drawing">
                      Use the drawing instead
                    </Button>
                  )}
                </PhotoButtons>
              </div>
            </div>
          </Card>

          <Button kind="primary" className="w-full" onClick={() => goBack('/ingredients')} data-testid="done">
            Done
          </Button>
          <Button className="w-full" onClick={() => setAsking(true)} data-testid="remove-ingredient">
            Remove this ingredient
          </Button>
        </div>
      </Screen>
      <Confirm
        open={asking}
        title={`Remove ${ing.name}?`}
        detail={
          usedIn.length > 0
            ? `It is used in: ${usedIn.map((p) => p.name).join(', ')}. It will be left out of the cost. You can put it back any time.`
            : 'You can put it back any time.'
        }
        yes="Yes, remove it"
        no="No, keep it"
        onNo={() => setAsking(false)}
        onYes={() => {
          setAsking(false);
          setLeaving(true);
          removeIngredient(ing);
          goBack('/ingredients');
        }}
      />
      <ToastArea aboveBar={false} />
    </>
  );
}
