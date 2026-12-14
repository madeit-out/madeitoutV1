import { Link } from "react-router-dom";
import Logo from "./ui/Logo";
import Button from "./ui/Button";
import ThemeToggle from "./ui/ThemeToggle";

export default function UnauthenticatedHeader({ transparent = false }) {
  return (
    <header
      className={`sticky top-0 z-40 ${
        transparent ? "bg-surface/80 backdrop-blur" : "border-b border-slate-200 bg-surface"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="Made It Out home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Account">
          <ThemeToggle />
          <Button to="/signin" variant="ghost" size="sm">
            Sign in
          </Button>
          <Button to="/signup" size="sm">
            Get started
          </Button>
        </nav>
      </div>
    </header>
  );
}
