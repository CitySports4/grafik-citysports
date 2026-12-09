"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CLEANING_MODULE_ENABLED } from "@/lib/features";

const TABS = [
  { href: "/recepcja", label: "Grafik pracy" },
  { href: "/recepcja/treningi", label: "Treningi personalne" },
  { href: "/recepcja/zajecia-dzieci", label: "Zajęcia dla dzieci" },
  { href: "/recepcja/vouchery", label: "Vouchery" },
  { href: "/recepcja/kasa", label: "Kasa" },
].filter((t) => CLEANING_MODULE_ENABLED || t.href !== "/recepcja/zadania");

export function RecepcjaTabs() {
  const pathname = usePathname();
  return (
    // overflow-x-auto + shrink-0 na zakładkach — 4 zakładki z polskimi
    // etykietami nie mieszczą się w szerokości telefonu (360-390px); bez
    // tego wiersz wypychałby całą stronę w bok (poziomy scroll strony),
    // zamiast przewijać się samemu.
    <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4">
      {TABS.map((t) => {
        const active = t.href === "/recepcja" ? pathname === "/recepcja" : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`shrink-0 whitespace-nowrap rounded-t-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
              active ? "bg-zinc-50 text-brand-navy" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
