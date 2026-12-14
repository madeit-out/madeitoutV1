import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { LogOut, Plane, User as UserIcon, Sparkles } from "lucide-react";
import { useUser } from "../context/UserContext";
import Logo from "./ui/Logo";
import Avatar from "./ui/Avatar";
import ThemeToggle from "./ui/ThemeToggle";

const navLinkClass = ({ isActive }) =>
  `rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:text-slate-900"
  }`;

export default function Header() {
  const { user, loadingUser, signOut } = useUser();
  const navigate = useNavigate();

  if (loadingUser || !user) return null;

  const handleLogout = () => {
    signOut();
    navigate("/signin");
  };

  return (
    <>
      {user.role === "demo" && (
        <div role="region" aria-label="Demo account notice" className="bg-ink px-4 py-2 text-center text-sm text-white/85">
          <Sparkles className="mr-1.5 inline h-4 w-4 text-brand-400" aria-hidden="true" />
          You're exploring a demo account. It resets after 24 hours.{" "}
          <Link to="/signup" className="font-semibold text-white underline underline-offset-2">
            Create your own
          </Link>
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/dashboard" aria-label="Made It Out home">
              <Logo />
            </Link>
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Main">
              <NavLink to="/dashboard" className={navLinkClass}>
                Trips
              </NavLink>
              <NavLink to="/travel" className={navLinkClass}>
                Flights & hotels
              </NavLink>
              <NavLink to="/profile" className={navLinkClass}>
                Profile
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Menu as="div" className="relative">
              <MenuButton
                className="flex items-center gap-2 rounded-full p-0.5 hover:bg-slate-100"
                aria-label="Account menu"
              >
                <Avatar name={user.username} />
              </MenuButton>
              <MenuItems
                anchor="bottom end"
                className="z-50 mt-2 w-56 rounded-xl border border-slate-200 bg-surface p-1 shadow-pop focus:outline-none"
              >
                <div className="px-3 py-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{user.username}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
                <div className="my-1 h-px bg-slate-100" />
                <MenuItem>
                  <Link
                    to="/travel"
                    className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 data-[focus]:bg-slate-100 sm:hidden"
                  >
                    <Plane className="h-4 w-4" /> Flights & hotels
                  </Link>
                </MenuItem>
                <MenuItem>
                  <Link
                    to="/profile"
                    className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 data-[focus]:bg-slate-100"
                  >
                    <UserIcon className="h-4 w-4" /> Profile
                  </Link>
                </MenuItem>
                <MenuItem>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 data-[focus]:bg-slate-100"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </MenuItem>
              </MenuItems>
            </Menu>
          </div>
        </div>
      </header>
    </>
  );
}
