"use client";

import { Moon, Sun } from "lucide-react";

/**
 * Light/dark switch with a circular reveal from the button, as in Kiln (View
 * Transitions API; keyframes in globals.css). Browsers without it, or with
 * reduced motion on, just switch. The choice is saved in localStorage and
 * applied before paint by the script in app/layout.tsx.
 */
export function ThemeToggle() {
  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    const apply = () => {
      if (next === "light") root.dataset.theme = "light";
      else delete root.dataset.theme;
      try {
        localStorage.setItem("theme", next);
      } catch {}
    };

    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }

    // Keyboard clicks report (0,0): start from the button's centre instead.
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX || bounds.left + bounds.width / 2;
    const y = event.clientY || bounds.top + bounds.height / 2;
    root.style.setProperty("--vt-x", `${x}px`);
    root.style.setProperty("--vt-y", `${y}px`);
    root.style.setProperty("--vt-r", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
    // Dark to light plays in reverse: the dark view shrinks back into the button.
    root.classList.toggle("vt-reverse", next === "light");
    document.startViewTransition(apply).finished.finally(() => root.classList.remove("vt-reverse"));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle theme"
      title="Toggle theme"
      className="relative flex size-10 flex-none items-center justify-center rounded-xl border border-line bg-surface text-ink-soft transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong"
    >
      <Moon className="size-4 rotate-0 scale-100 transition-all light:rotate-90 light:scale-0" />
      <Sun className="absolute size-4 -rotate-90 scale-0 transition-all light:rotate-0 light:scale-100" />
    </button>
  );
}
