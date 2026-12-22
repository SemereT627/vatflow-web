"use client";

import { PanelLeft } from "lucide-react";

/** Saved in localStorage and applied before paint by the script in app/layout.tsx, like the theme. */
export function setSidebarRail(rail: boolean) {
  const root = document.documentElement;
  if (rail) root.dataset.sidebar = "rail";
  else delete root.dataset.sidebar;
  try {
    localStorage.setItem("sidebar", rail ? "rail" : "full");
  } catch {}
}

/** Folds the desktop sidebar to icons and back. */
export function SidebarToggle() {
  return (
    <button
      type="button"
      onClick={() => setSidebarRail(document.documentElement.dataset.sidebar !== "rail")}
      aria-label="Toggle sidebar"
      title="Toggle sidebar"
      className="hidden size-7 flex-none items-center justify-center rounded-md text-ink-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong md:flex"
    >
      <PanelLeft className="size-4" />
    </button>
  );
}
