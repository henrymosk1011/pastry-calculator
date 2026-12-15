// Adding an ingredient or a pastry, with simple questions asked one at a time.
// A half finished answer is kept on the device, so a refresh loses nothing.

import { useEffect, useState, type ReactNode } from 'react';
import { findCommon } from '../../shared/common.ts';
import { amountText } from '../../shared/format.ts';
import { DEFAULT_QUICK, niceRange, type Ingredient, type Pastry, type RecipeLine } from '../../shared/model.ts';
import { recipeUnitsFor, type Unit } from '../../shared/units.ts';
import { Picture } from '../components/Art.tsx';
import { Choices, NumberField, PhotoButtons } from '../components/inputs.tsx';
import { BackIcon, Button, buttonClass, CheckIcon, Link, Screen, ToastArea } from '../components/ui.tsx';
import { go, goBack, query } from '../router.ts';
import { newId, saveIngredient, savePastry, showToast, useStore } from '../store.ts';
import { unitName } from './Ingredients.tsx';
import { NotFound } from './NotFound.tsx';

function useDraft<T>(key: string, start: T): [T, (change: Partial<T>) => void, () => void] {
  const [draft, setDraft] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? { ...start, ...(JSON.parse(saved) as T) } : start;
    } catch {
      return start;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      // No storage. The draft still works until the page is closed.
    }
  }, [key, draft]);
  return [draft, (change) => setDraft((d) => ({ ...d, ...change })), () => localStorage.removeItem(key)];
}

interface QuestionProps {
  title: string;
  step: number;
  total: number;
  question: string;
  hint?: string;
  problem?: string | null;
  children: ReactNode;
  cancelTo: string;
  /** Runs when she taps Cancel, to throw the half finished answers away. */
  onCancel?: () => void;
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
}

function Question({ title, step, total, question, hint, problem, children, cancelTo, onCancel, onBack, onNext, nextLabel = 'Next' }: QuestionProps) {
  return (
    <>
      <Screen title={title} back={{ to: cancelTo, label: 'Cancel', before: onCancel }} wideClass="max-w-xl">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onNext();
          }}
        >
          <p className="text-lg text-soft" data-testid="question-count">
            Question {step} of {total}
          </p>
          <h2 className="mt-1 text-2xl font-bold leading-tight" data-testid="question">
            {question}
          </h2>
          {hint && <p className="mt-2 text-lg text-soft">{hint}</p>}
          <div className="mt-5">{children}</div>
          <p role="alert" className="mt-3 min-h-7 text-lg font-semibold text-accent">
            {problem ?? ''}
          </p>
          <div className="mt-3 flex gap-3">
            {onBack && (
              <Button onClick={onBack} data-testid="question-back">
                <BackIcon />
                Back
              </Button>
            )}
            <Button kind="primary" type="submit" className="flex-1" data-testid="question-next">
              {nextLabel}
            </Button>
          </div>
        </form>
      </Screen>
      <ToastArea aboveBar={false} />
    </>
  );
}

const textBox =
  'min-h-14 w-full rounded-2xl border-2 border-edge bg-paper px-4 text-xl font-semibold text-ink placeholder:font-normal placeholder:text-soft focus:border-accent';

// ===== Add an ingredient =====

type PackChoice = 'g' | 'kg' | 'oz' | 'lb' | 'ml' | 'l' | 'floz' | 'piece' | 'packet';

interface IngredientDraft {
  step: number;
  name: string;
  price: number | null;
  packAmount: number | null;
  pack: PackChoice | null;
  photoId: string | null;
}

const PACK_CHOICES: { value: PackChoice; label: string }[] = [
  { value: 'g', label: 'grams (g)' },
  { value: 'oz', label: 'ounces (oz)' },
  { value: 'lb', label: 'pounds (lb)' },
  { value: 'kg', label: 'kilograms (kg)' },
  { value: 'ml', label: 'milliliters (ml)' },
  { value: 'l', label: 'liters (L)' },
  { value: 'floz', label: 'fluid ounces (fl oz)' },
  { value: 'piece', label: 'pieces' },
  { value: 'packet', label: 'packets' },
];

const PASTRY_DRAFT = 'pastry-costs-draft-pastry';
const INGREDIENT_DRAFT = 'pastry-costs-draft-ingredient';

/** The ingredient she just added, so the screen she came from can pick it for her. */
let justAdded: string | null = null;

export function AddIngredient() {
  const [draft, update, clear] = useDraft<IngredientDraft>(INGREDIENT_DRAFT, {
    step: 1,
    name: '',
    price: null,
    packAmount: null,
    pack: null,
    photoId: null,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const then = query('then');
  const cancelTo = then === 'new-pastry' ? '/add-pastry' : '/ingredients';
  const name = draft.name.trim();

  const move = (step: number) => {
    setProblem(null);
    update({ step });
  };

  const finish = () => {
    const common = findCommon(name);
    const id = newId(name);
    const byCount = draft.pack === 'piece' || draft.pack === 'packet';
    const ingredient: Partial<Ingredient> = {
      name,
      price: draft.price ?? 0,
      packAmount: draft.packAmount ?? 1,
      packUnit: byCount ? 'each' : (draft.pack as Unit),
      art: common?.art ?? 'jar',
      photoId: draft.photoId,
    };
    if (byCount) ingredient.countWord = draft.pack === 'packet' ? 'packet' : (common?.countWord ?? 'piece');
    if (common?.gramsPerTsp != null) ingredient.gramsPerTsp = common.gramsPerTsp;
    if (common?.gramsPerTbsp != null) ingredient.gramsPerTbsp = common.gramsPerTbsp;
    if (common?.gramsPerCup != null) ingredient.gramsPerCup = common.gramsPerCup;
    saveIngredient(id, ingredient);
    clear();
    justAdded = id;
    if (then === 'new-pastry') {
      // Tick it in the pastry she is in the middle of adding.
      try {
        const pastryDraft = JSON.parse(localStorage.getItem(PASTRY_DRAFT) ?? '{}') as { selected?: string[] };
        pastryDraft.selected = [...(pastryDraft.selected ?? []), id];
        localStorage.setItem(PASTRY_DRAFT, JSON.stringify(pastryDraft));
      } catch {
        // She can tick it by hand.
      }
    }
    showToast(`${name} was added.`);
    goBack(cancelTo);
  };

  const common = { title: 'Add an ingredient', total: 4, cancelTo, problem, onCancel: clear };

  if (draft.step <= 1) {
    return (
      <Question
        {...common}
        step={1}
        question="What is the name?"
        hint="For example: Butter, Walnuts, Apricot jam."
        onNext={() => (name ? move(2) : setProblem('Please type a name first.'))}
      >
        <label htmlFor="new-name" className="sr-only">
          Ingredient name
        </label>
        <input
          id="new-name"
          type="text"
          value={draft.name}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="next"
          onChange={(event) => update({ name: event.target.value })}
          className={textBox}
          data-testid="answer-name"
        />
      </Question>
    );
  }

  if (draft.step === 2) {
    return (
      <Question
        {...common}
        step={2}
        question={`What is the price of 1 package of ${name}?`}
        onBack={() => move(1)}
        onNext={() => (draft.price != null ? move(3) : setProblem('Please type the price first.'))}
      >
        <NumberField
          label="Price of 1 package, in dollars"
          value={draft.price}
          onChange={(price) => update({ price })}
          before="$"
          money
          canBeEmpty
          placeholder="0.00"
          className="max-w-56 text-2xl"
          testId="answer-price"
        />
      </Question>
    );
  }

  if (draft.step === 3) {
    return (
      <Question
        {...common}
        step={3}
        question="How much is in 1 package?"
        hint="Look at the package. Type the number. Then choose the unit."
        onBack={() => move(2)}
        onNext={() => {
          if (!(draft.packAmount != null && draft.packAmount > 0)) return setProblem('Please type the number on the package first.');
          if (!draft.pack) return setProblem('Please choose the unit.');
          move(4);
        }}
      >
        <NumberField
          label="Amount in 1 package"
          value={draft.packAmount}
          onChange={(packAmount) => update({ packAmount })}
          canBeEmpty
          placeholder="0"
          className="mb-3 max-w-56 text-2xl"
          testId="answer-size"
        />
        <Choices<PackChoice>
          label="Unit"
          value={draft.pack}
          onChange={(pack) => update({ pack })}
          options={PACK_CHOICES}
          columns="grid-cols-2"
          testId="answer-unit"
        />
      </Question>
    );
  }

  return (
    <Question
      {...common}
      step={4}
      question={`Add a photo of the ${name} package?`}
      hint="You do not need a photo now. You can add it later."
      onBack={() => move(3)}
      onNext={finish}
      nextLabel={draft.photoId ? `Add ${name}` : `Add ${name} without a photo`}
    >
      {draft.photoId && <Picture photoId={draft.photoId} art="jar" className="mx-auto mb-4 h-44 w-44 rounded-3xl" />}
      <PhotoButtons onPhoto={(photoId) => update({ photoId })} />
    </Question>
  );
}

// ===== One question that both pastry flows share =====

interface AmountAnswer {
  amount: number | null;
  unit: Unit | null;
}

function AmountBoxes({ ing, answer, onChange }: { ing: Ingredient; answer: AmountAnswer; onChange: (answer: AmountAnswer) => void }) {
  const units = recipeUnitsFor(ing.packUnit, ing);
  const unit = answer.unit && units.includes(answer.unit) ? answer.unit : units[0];
  return (
    <>
      <NumberField
        label={`Amount of ${ing.name}`}
        value={answer.amount}
        onChange={(amount) => onChange({ amount, unit })}
        canBeEmpty
        placeholder="0"
        after={units.length === 1 ? unitName(unit, ing) : undefined}
        className="mb-3 max-w-64 text-2xl"
        testId="answer-amount"
      />
      {units.length > 1 && (
        <Choices<Unit>
          label="Unit"
          value={unit}
          onChange={(next) => onChange({ amount: answer.amount, unit: next })}
          options={units.map((u) => ({ value: u, label: unitName(u, ing) }))}
          columns="grid-cols-2"
          testId="answer-unit"
        />
      )}
    </>
  );
}

function lineFrom(ing: Ingredient, answer: AmountAnswer): RecipeLine {
  const units = recipeUnitsFor(ing.packUnit, ing);
  const amount = answer.amount ?? 0;
  return {
    ingredientId: ing.id,
    amount,
    unit: answer.unit && units.includes(answer.unit) ? answer.unit : units[0],
    included: true,
    ...niceRange(amount),
  };
}

function quickFor(makes: number): number[] {
  const quick = [...DEFAULT_QUICK];
  if (!quick.includes(makes)) {
    let closest = 0;
    for (let i = 1; i < quick.length; i++) {
      if (Math.abs(quick[i] - makes) < Math.abs(quick[closest] - makes)) closest = i;
    }
    quick[closest] = makes;
  }
  return quick.sort((a, b) => a - b);
}

function PickList({
  list,
  picked,
  onTap,
}: {
  list: Ingredient[];
  picked: (id: string) => boolean;
  onTap: (id: string) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {list.map((ing) => {
        const on = picked(ing.id);
        return (
          <li key={ing.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onTap(ing.id)}
              data-testid={`pick-${ing.id}`}
              className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 bg-paper p-2 text-left text-lg font-semibold active:bg-sand ${
                on ? 'border-accent' : 'border-edge'
              }`}
            >
              <Picture photoId={ing.photoId} art={ing.art} className="h-16 w-16 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1 leading-tight">{ing.name}</span>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                  on ? 'border-accent bg-accent text-white' : 'border-edge bg-paper'
                }`}
              >
                {on && <CheckIcon size={22} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ===== Add a pastry =====

interface PastryDraft {
  step: number;
  name: string;
  makes: number | null;
  selected: string[];
  amounts: Record<string, AmountAnswer>;
  photoId: string | null;
}

export function AddPastry() {
  const { ingredients } = useStore();
  const [draft, update, clear] = useDraft<PastryDraft>(PASTRY_DRAFT, {
    step: 1,
    name: '',
    makes: null,
    selected: [],
    amounts: {},
    photoId: null,
  });
  const [problem, setProblem] = useState<string | null>(null);

  const mine = Object.values(ingredients)
    .filter((i) => !i.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name));
  const chosen = mine.filter((i) => draft.selected.includes(i.id));
  const total = 4 + chosen.length;
  const name = draft.name.trim();

  const move = (step: number) => {
    setProblem(null);
    update({ step });
    window.scrollTo(0, 0);
  };

  const finish = () => {
    const id = newId(name);
    const makes = draft.makes ?? 1;
    const pastry: Partial<Pastry> = {
      name,
      art: 'pastry',
      photoId: draft.photoId,
      makes,
      quick: quickFor(makes),
      lines: chosen.map((ing) => lineFrom(ing, draft.amounts[ing.id] ?? { amount: 0, unit: null })),
      work: null,
    };
    savePastry(id, pastry);
    clear();
    showToast(`${name} was added.`);
    go(`/pastry/${id}`, { replace: true });
  };

  const common = { title: 'Add a pastry', total, cancelTo: '/', problem, onCancel: clear };

  if (draft.step <= 1) {
    return (
      <Question
        {...common}
        step={1}
        question="What is the name of the pastry?"
        onNext={() => (name ? move(2) : setProblem('Please type a name first.'))}
      >
        <label htmlFor="pastry-name" className="sr-only">
          Pastry name
        </label>
        <input
          id="pastry-name"
          type="text"
          value={draft.name}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="next"
          onChange={(event) => update({ name: event.target.value })}
          className={textBox}
          data-testid="answer-name"
        />
      </Question>
    );
  }

  if (draft.step === 2) {
    return (
      <Question
        {...common}
        step={2}
        question={`How many ${name} do you make in 1 batch?`}
        onBack={() => move(1)}
        onNext={() => (draft.makes != null && draft.makes >= 1 ? move(3) : setProblem('Please type how many first.'))}
      >
        <NumberField
          label="How many you make in 1 batch"
          value={draft.makes}
          onChange={(makes) => update({ makes: makes == null ? null : Math.round(makes) })}
          places={0}
          canBeEmpty
          placeholder="0"
          className="max-w-56 text-2xl"
          testId="answer-makes"
        />
      </Question>
    );
  }

  if (draft.step === 3) {
    return (
      <Question
        {...common}
        step={3}
        question="Which ingredients are in it?"
        hint="Tap every ingredient you use. Tap again to remove it."
        onBack={() => move(2)}
        onNext={() => (chosen.length > 0 ? move(4) : setProblem('Please tap 1 ingredient or more.'))}
      >
        <PickList
          list={mine}
          picked={(id) => draft.selected.includes(id)}
          onTap={(id) =>
            update({ selected: draft.selected.includes(id) ? draft.selected.filter((s) => s !== id) : [...draft.selected, id] })
          }
        />
        <Link to="/add-ingredient?then=new-pastry" className={buttonClass('secondary', 'mt-3 w-full')} data-testid="new-ingredient">
          Add a new ingredient
        </Link>
      </Question>
    );
  }

  const amountIndex = draft.step - 4;
  if (amountIndex < chosen.length) {
    const ing = chosen[amountIndex];
    const answer = draft.amounts[ing.id] ?? { amount: null, unit: null };
    return (
      <Question
        {...common}
        step={draft.step}
        question={`How much ${ing.name} is in 1 batch?`}
        onBack={() => move(draft.step - 1)}
        onNext={() => (answer.amount != null ? move(draft.step + 1) : setProblem('Please type the amount first.'))}
      >
        <div key={ing.id}>
          <AmountBoxes ing={ing} answer={answer} onChange={(next) => update({ amounts: { ...draft.amounts, [ing.id]: next } })} />
        </div>
      </Question>
    );
  }

  return (
    <Question
      {...common}
      step={total}
      question={`Add a photo of ${name}?`}
      hint="You do not need a photo now. You can add it later."
      onBack={() => move(draft.step - 1)}
      onNext={finish}
      nextLabel={draft.photoId ? `Add ${name}` : `Add ${name} without a photo`}
    >
      {draft.photoId && <Picture photoId={draft.photoId} art="pastry" className="mx-auto mb-4 h-44 w-44 rounded-3xl" />}
      <PhotoButtons onPhoto={(photoId) => update({ photoId })} />
    </Question>
  );
}

// ===== Add one ingredient to a pastry she already has =====

export function AddToPastry({ id }: { id: string }) {
  const { pastries, ingredients } = useStore();
  const [picked, setPicked] = useState<string | null>(() => {
    const fresh = justAdded;
    justAdded = null;
    return fresh;
  });
  const [answer, setAnswer] = useState<AmountAnswer>({ amount: null, unit: null });
  const [problem, setProblem] = useState<string | null>(null);
  const pastry = pastries[id];
  if (!pastry || pastry.deletedAt) return <NotFound />;

  const inRecipe = new Set(pastry.lines.map((line) => line.ingredientId));
  const available = Object.values(ingredients)
    .filter((i) => !i.deletedAt && !inRecipe.has(i.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ing = picked ? ingredients[picked] : null;
  const common = { title: `Add to ${pastry.name}`, total: 2, cancelTo: `/pastry/${id}`, problem };

  if (!ing || inRecipe.has(ing.id)) {
    return (
      <Question
        {...common}
        step={1}
        question="Which ingredient?"
        hint={available.length === 0 ? 'All your ingredients are already in this pastry.' : 'Tap the ingredient you want to add.'}
        onNext={() => setProblem('Please tap an ingredient first.')}
      >
        <PickList
          list={available}
          picked={() => false}
          onTap={(ingredientId) => {
            setProblem(null);
            setPicked(ingredientId);
            window.scrollTo(0, 0);
          }}
        />
        <Link to="/add-ingredient?then=pick" className={buttonClass('secondary', 'mt-3 w-full')} data-testid="new-ingredient">
          Add a new ingredient
        </Link>
      </Question>
    );
  }

  return (
    <Question
      {...common}
      step={2}
      question={`How much ${ing.name} is in 1 batch?`}
      onBack={() => {
        setProblem(null);
        setPicked(null);
      }}
      onNext={() => {
        if (answer.amount == null) return setProblem('Please type the amount first.');
        const line = lineFrom(ing, answer);
        savePastry(id, { lines: [...pastry.lines, line] });
        showToast(`${amountText(line.amount, line.unit, ing)} of ${ing.name} was added.`);
        goBack(`/pastry/${id}`);
      }}
      nextLabel={`Add ${ing.name}`}
    >
      <AmountBoxes ing={ing} answer={answer} onChange={setAnswer} />
    </Question>
  );
}
