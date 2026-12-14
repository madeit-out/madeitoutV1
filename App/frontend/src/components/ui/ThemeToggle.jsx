import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

const options = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export default function ThemeToggle() {
  const { theme, resolved, setTheme } = useTheme();
  const CurrentIcon = resolved === "dark" ? Moon : Sun;
  const current = options.find((o) => o.value === theme)?.label ?? "System";
  return (
    <Menu as="div" className="relative">
      <MenuButton
        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        aria-label={`Color theme: ${current}`}
      >
        <CurrentIcon className="h-5 w-5" aria-hidden="true" />
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-2 w-40 rounded-xl border border-slate-200 bg-surface p-1 shadow-pop focus:outline-none"
      >
        {options.map(({ value, label, icon: Icon }) => (
          <MenuItem key={value}>
            <button
              type="button"
              onClick={() => setTheme(value)}
              role="menuitemradio"
              aria-checked={theme === value}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 data-[focus]:bg-slate-100"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="flex-1 text-left">{label}</span>
              {theme === value && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
}
