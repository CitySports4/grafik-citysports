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

/**
 * Odstęp po obu stronach linii zgięcia (wydruk, nie plik szablonu).
 * Bez niego napis „zegnij tutaj” przylega do górnej karty i wygląda jak jej część.
 * Wiersz 4 mm nad i pod wierszem zgięcia; linia zgięcia nadal jest na środku
 * (print/PrintSheet.tsx kompensuje to paddingiem góra).
 */
const FOLD_GAP_MM = 4;

export function withFoldGap(html: string): string {
  return html
    .replace(
      /<tr>\s*<td style="height: 9\.9mm;/,
      `<tr><td style="height: ${FOLD_GAP_MM}mm;"> </td></tr>\n<tr>\n<td style="height: 9.9mm;`,
    )
    .replace(
      /(<\/tr>)(\s*<tr>\s*<td style="height: 180mm; background: rgba\(246)/,
      `$1<tr><td style="height: ${FOLD_GAP_MM}mm;"> </td></tr>$2`,
    );
}

export function fillVoucherTemplate(kind: VoucherKind, vars: PrintVars): string {
  const template = withFoldGap(kind === "fitness" ? FITNESS_TEMPLATE : KORTY_TEMPLATE);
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
