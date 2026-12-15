// Screen 1: My pastries. Big photo tiles with the name and cost of each one.

import { centsOrDollars } from '../../shared/format.ts';
import { calculate } from '../../shared/model.ts';
import { Picture } from '../components/Art.tsx';
import { buttonClass, Link, PlusIcon, Screen, ToastArea } from '../components/ui.tsx';
import { useStore } from '../store.ts';

export function Home() {
  const { pastries, ingredients } = useStore();
  const list = Object.values(pastries)
    .filter((p) => !p.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <Screen title="My pastries" wideClass="max-w-5xl">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 wide:grid-cols-4">
          {list.map((pastry) => {
            const result = calculate(pastry, ingredients);
            return (
              <li key={pastry.id}>
                <Link
                  to={`/pastry/${pastry.id}`}
                  data-testid={`tile-${pastry.id}`}
                  className="flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-paper shadow-sm transition active:scale-[0.98]"
                >
                  <Picture photoId={pastry.photoId} art={pastry.art} className="aspect-square w-full" />
                  <span className="flex flex-1 flex-col justify-between gap-1 p-3">
                    <span className="text-xl font-bold leading-tight">{pastry.name}</span>
                    <span className="text-xl font-semibold text-accent" data-testid={`tile-cost-${pastry.id}`}>
                      {centsOrDollars(result.each)} each
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
          <li>
            <Link
              to="/add-pastry"
              data-testid="add-pastry"
              className="flex h-full min-h-56 flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-edge bg-cream p-3 text-center text-xl font-semibold text-ink transition active:scale-[0.98] active:bg-sand"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white">
                <PlusIcon size={30} />
              </span>
              Add a pastry
            </Link>
          </li>
        </ul>

        <Link to="/ingredients" className={buttonClass('primary', 'mt-6 w-full')} data-testid="open-ingredients">
          My ingredients and prices
        </Link>
      </Screen>
      <ToastArea aboveBar={false} />
    </>
  );
}
