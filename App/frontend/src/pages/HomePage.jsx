import usePageTitle from "../hooks/usePageTitle";
import Home from "../components/Home";
import UnauthenticatedHeader from "../components/UnauthenticatedHeader";

export default function HomePage() {
  usePageTitle();
  return (
    <div className="min-h-screen bg-surface">
      <UnauthenticatedHeader transparent />
      <main id="main" tabIndex={-1} className="focus:outline-none">
        <Home />
      </main>
    </div>
  );
}
