import { buttonClass, Link, Screen } from '../components/ui.tsx';

export function NotFound() {
  return (
    <Screen title="That page is not here">
      <p className="text-lg text-soft">It may have been removed.</p>
      <Link to="/" className={buttonClass('primary', 'mt-6 w-full')}>
        Go to my pastries
      </Link>
    </Screen>
  );
}
