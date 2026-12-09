// Podstawianie danych w szablonach wydruku (templates.ts) i w krokach
// instrukcji z bazy. Wartości są escapowane, bo trafiają do HTML wydruku.

import { FITNESS_TEMPLATE, KORTY_TEMPLATE } from "./templates";

export type VoucherKind = "fitness" | "korty";

export type PrintVars = {
  KARNET?: string;
  SPORT?: string;
  SPORT_MALE?: string;
  KWOTA?: string;
  KOD: string;
  DATA_WAZNOSCI: string;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fillVoucherTemplate(kind: VoucherKind, vars: PrintVars): string {
  const template = kind === "fitness" ? FITNESS_TEMPLATE : KORTY_TEMPLATE;
  const values: Record<string, string> = {
    KARNET: escapeHtml(vars.KARNET ?? ""),
    SPORT: escapeHtml(vars.SPORT ?? ""),
    SPORT_MALE: escapeHtml(vars.SPORT_MALE ?? ""),
    KWOTA: escapeHtml(vars.KWOTA ?? ""),
    KOD: escapeHtml(vars.KOD),
    DATA_WAZNOSCI: escapeHtml(vars.DATA_WAZNOSCI),
  };
  return template.replace(/\{(KARNET|SPORT_MALE|SPORT|KWOTA|KOD|DATA_WAZNOSCI)\}/g, (_, key: string) => values[key] ?? "");
}

/** Tekst kroku instrukcji (z bazy) — zwykły tekst, renderowany w React. */
export function fillInstructionText(body: string, vars: Record<string, string | number | null | undefined>): string {
  return body.replace(/\{(artykul|cena|kwota|rabat|sport|promocja|kod|data_waznosci)\}/g, (_, key: string) => {
    const value = vars[key];
    return value === null || value === undefined ? "" : String(value);
  });
}
