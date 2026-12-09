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

// Wydruk to jedna strona A4 pionowo podzielona na dwie połowy po 148 mm:
// górna sekcja (karta z logo) i dolna sekcja (karta z kodem). Każda karta jest
// wyśrodkowana w swojej połowie, a linia „zegnij tutaj” leży dokładnie na
// środku strony. Stąd szablon trzeba rozciąć na trzy części: górna karta,
// wiersz zgięcia i dolna karta. Style pozycjonowania są w PrintSheet.tsx.
const FOLD_ROW_RE = /<tr>\s*<td style="height: 9\.9mm;[\s\S]*?<\/tr>/;
const SPACER_11MM_RE = /<tr>\s*<td style="height: 11mm;"> <\/td>\s*<\/tr>/;

export function splitVoucherTemplate(template: string): string {
  const match = template.match(FOLD_ROW_RE);
  if (!match || match.index === undefined) {
    throw new Error("Szablon vouchera nie ma wiersza zgięcia.");
  }
  const foldRow = match[0];
  const head = template.slice(0, match.index);
  const tail = template.slice(match.index + foldRow.length);
  const tableOpen = template.slice(0, template.indexOf("<tbody>") + "<tbody>".length);
  const tableClose = "</tbody></table>";

  const topTable = `${head.replace(SPACER_11MM_RE, "")}${tableClose}`;
  const foldTable = `${tableOpen}${foldRow}${tableClose}`;
  const bottomTable = `${tableOpen}${tail}`;

  return (
    `<div class="vp-half vp-top"><div class="vp-scale">${topTable}</div></div>` +
    `<div class="vp-fold"><div class="vp-scale">${foldTable}</div></div>` +
    `<div class="vp-half vp-bottom"><div class="vp-scale">${bottomTable}</div></div>`
  );
}

export function fillVoucherTemplate(kind: VoucherKind, vars: PrintVars): string {
  const template = splitVoucherTemplate(kind === "fitness" ? FITNESS_TEMPLATE : KORTY_TEMPLATE);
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
