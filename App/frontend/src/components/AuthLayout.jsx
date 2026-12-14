import { Link } from "react-router-dom";
import Family from "../images/Family.png";
import Logo from "./ui/Logo";

// Split layout for sign in and sign up: form on the left, photo on the right.
export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen bg-surface lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <header>
          <Link to="/" aria-label="Made It Out home">
            <Logo />
          </Link>
        </header>
        <main id="main" tabIndex={-1} className="focus:outline-none flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
      <aside className="relative hidden lg:block" aria-label="Why Made It Out">
        <img src={Family} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />
        <blockquote className="absolute bottom-10 left-10 right-10 text-white">
          <p className="text-2xl font-semibold leading-snug">
            "We planned a 9-person beach week without a single 200-message group chat."
          </p>
          <footer className="mt-3 text-sm text-white/80">The whole point of Made It Out</footer>
        </blockquote>
      </aside>
    </div>
  );
}
