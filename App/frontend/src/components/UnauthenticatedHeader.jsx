import { Link } from "react-router-dom";
import Logo from "./ui/Logo";
import Button from "./ui/Button";

export default function UnauthenticatedHeader({ transparent = false }) {
  return (
    <header
      className={`sticky top-0 z-40 ${
        transparent ? "bg-white/80 backdrop-blur" : "border-b border-slate-200 bg-white"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="Made It Out home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2" aria-label="Account">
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
