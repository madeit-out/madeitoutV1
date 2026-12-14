import usePageTitle from "../hooks/usePageTitle";
import Button from "../components/ui/Button";
import Logo from "../components/ui/Logo";

export default function NotFound() {
  usePageTitle("Page not found");
  return (
    <main id="main" tabIndex={-1} className="focus:outline-none flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center">
      <Logo />
      <p className="mt-10 text-sm font-semibold text-accent">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">This page took a wrong turn</h1>
      <p className="mt-3 text-slate-600">The page you're looking for doesn't exist or has moved.</p>
      <Button to="/" className="mt-8">Back to home</Button>
    </main>
  );
}
