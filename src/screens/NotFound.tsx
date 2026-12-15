import { buttonClass, Link, Screen } from '../components/ui.tsx';

export function NotFound() {
  return (
    <Screen title="This page is not here">
      <p className="text-lg text-soft">Maybe it was removed.</p>
      <Link to="/" className={buttonClass('primary', 'mt-6 w-full')}>
        Go to my pastries
      </Link>
    </Screen>
  );
}
