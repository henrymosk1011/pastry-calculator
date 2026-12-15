import { usePath } from './router.ts';
import { Home } from './screens/Home.tsx';
import { IngredientEdit, IngredientsPage } from './screens/Ingredients.tsx';
import { NotFound } from './screens/NotFound.tsx';
import { PastryEdit } from './screens/PastryEdit.tsx';
import { PastryPage } from './screens/PastryPage.tsx';
import { PinScreen } from './screens/PinScreen.tsx';
import { AddIngredient, AddPastry, AddToPastry } from './screens/Wizards.tsx';
import { useStore } from './store.ts';

function Waiting() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6">
      <h1 className="text-2xl font-semibold text-soft">Loading your pastries</h1>
    </main>
  );
}

function Routes() {
  const path = usePath();
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return <Home />;
  if (parts[0] === 'pastry' && parts[1]) {
    if (parts.length === 2) return <PastryPage key={parts[1]} id={parts[1]} />;
    if (parts[2] === 'edit') return <PastryEdit key={parts[1]} id={parts[1]} />;
    if (parts[2] === 'add') return <AddToPastry key={parts[1]} id={parts[1]} />;
  }
  if (parts[0] === 'ingredients') {
    if (parts.length === 1) return <IngredientsPage />;
    if (parts.length === 2) return <IngredientEdit key={parts[1]} id={parts[1]} />;
  }
  if (path === '/add-ingredient') return <AddIngredient />;
  if (path === '/add-pastry') return <AddPastry />;
  return <NotFound />;
}

export function App() {
  const { auth, loaded } = useStore();
  if (auth === 'out') return <PinScreen />;
  if (auth === 'checking' || !loaded) return <Waiting />;
  return <Routes />;
}
