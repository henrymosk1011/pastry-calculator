// Change a pastry's name or photo, take an ingredient out of its recipe, or remove the pastry.

import { useState } from 'react';
import { amountText } from '../../shared/format.ts';
import type { RecipeLine } from '../../shared/model.ts';
import { Picture } from '../components/Art.tsx';
import { PhotoButtons } from '../components/inputs.tsx';
import { Button, Card, Confirm, Screen, ToastArea } from '../components/ui.tsx';
import { go, goBack } from '../router.ts';
import { savePastry, showToast, useStore } from '../store.ts';
import { removePastry } from './Ingredients.tsx';
import { NotFound } from './NotFound.tsx';

export function PastryEdit({ id }: { id: string }) {
  const { pastries, ingredients } = useStore();
  const [askRemove, setAskRemove] = useState(false);
  const [takeOut, setTakeOut] = useState<RecipeLine | null>(null);
  const [leaving, setLeaving] = useState(false);
  const pastry = pastries[id];
  if (leaving) return null;
  if (!pastry || pastry.deletedAt) return <NotFound />;

  const takeOutName = takeOut ? (ingredients[takeOut.ingredientId]?.name ?? 'this ingredient') : '';

  return (
    <>
      <Screen title={`Change ${pastry.name}`} back={{ to: `/pastry/${id}`, label: 'Back' }}>
        <div className="space-y-5">
          <Card>
            <label htmlFor="pastry-name" className="block text-xl font-bold">
              Name
            </label>
            <input
              id="pastry-name"
              type="text"
              defaultValue={pastry.name}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(event) => {
                const name = event.target.value.trim();
                if (name) savePastry(id, { name });
              }}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              className="mt-2 min-h-14 w-full rounded-2xl border-2 border-edge bg-paper px-4 text-xl font-semibold focus:border-accent"
              data-testid="pastry-name"
            />
          </Card>

          <Card>
            <h2 className="text-xl font-bold">Photo</h2>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
              <Picture photoId={pastry.photoId} art={pastry.art} className="h-44 w-44 shrink-0 self-center rounded-3xl" />
              <div className="flex-1">
                <PhotoButtons onPhoto={(photoId) => savePastry(id, { photoId })}>
                  {pastry.photoId && (
                    <Button onClick={() => savePastry(id, { photoId: null })} data-testid="use-drawing">
                      Use the drawing instead
                    </Button>
                  )}
                </PhotoButtons>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-xl font-bold">Ingredients in this recipe</h2>
            <ul className="mt-3 space-y-2">
              {pastry.lines.map((line) => {
                const ing = ingredients[line.ingredientId];
                if (!ing || ing.deletedAt) return null;
                return (
                  <li key={line.ingredientId} className="flex items-center gap-3 rounded-2xl bg-sand p-2 pl-4">
                    <span className="min-w-0 flex-1 text-lg">
                      <span className="font-semibold">{ing.name}</span>, {amountText(line.amount, line.unit, ing)}
                    </span>
                    <Button aria-label={`Take out ${ing.name}`} onClick={() => setTakeOut(line)} data-testid={`take-out-${ing.id}`}>
                      Take out
                    </Button>
                  </li>
                );
              })}
            </ul>
            <Button className="mt-3 w-full" onClick={() => go(`/pastry/${id}/add`)} data-testid="add-to-pastry">
              Add an ingredient to this pastry
            </Button>
          </Card>

          <Button kind="primary" className="w-full" onClick={() => goBack(`/pastry/${id}`)} data-testid="done">
            Done
          </Button>
          <Button className="w-full" onClick={() => setAskRemove(true)} data-testid="remove-pastry">
            Remove this pastry
          </Button>
        </div>
      </Screen>

      <Confirm
        open={takeOut != null}
        title={`Take ${takeOutName} out of ${pastry.name}?`}
        detail="It stays in your ingredients list. You can put it back."
        yes="Yes, take it out"
        no="No, keep it"
        onNo={() => setTakeOut(null)}
        onYes={() => {
          const before = pastry.lines;
          const gone = takeOut!;
          setTakeOut(null);
          savePastry(id, { lines: before.filter((line) => line.ingredientId !== gone.ingredientId) });
          showToast(`${takeOutName} was taken out.`, 'Put it back', () => savePastry(id, { lines: before }));
        }}
      />
      <Confirm
        open={askRemove}
        title={`Remove ${pastry.name}?`}
        detail="You can put it back any time, under My ingredients and prices."
        yes="Yes, remove it"
        no="No, keep it"
        onNo={() => setAskRemove(false)}
        onYes={() => {
          setAskRemove(false);
          setLeaving(true);
          removePastry(pastry);
          go('/', { replace: true });
        }}
      />
      <ToastArea aboveBar={false} />
    </>
  );
}
