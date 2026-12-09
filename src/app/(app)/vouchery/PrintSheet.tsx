"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

// true tylko po stronie przeglądarki (na serwerze portal do body nie istnieje).
const subscribeNoop = () => () => {};
const isBrowser = () => true;
const isServer = () => false;

// Podgląd i wydruk vouchera (spec pkt 4). Szablony są w rozmiarze ×1,42:
// całość (ok. 381 mm) zmniejszamy zoomem do 70%, czyli ok. 267 mm w układzie.
//
// Wydruk idzie z osobnego kontenera doklejonego do <body> — tylko on jest
// widoczny przy drukowaniu, a reszta strony aplikacji jest ukryta z
// display:none (a nie visibility), żeby nie zajmowała miejsca i nie tworzyła
// pustych stron.
//
// Układ: górna połowa A4 (148 mm) z kartą z logo, linia zgięcia dokładnie na
// środku (148 mm), dolna połowa z kartą z kodem. Każda karta jest wyśrodkowana
// w swojej połowie (flex). Szablon jest w skali ×1,42 — zoom 0,65 mieści
// szerokość 323 mm w 210 mm (pełna szerokość A4).
//
// Wydruk idzie z kontenera doklejonego do <body>; reszta strony aplikacji jest
// ukryta display:none, żeby nie tworzyć pustych stron.

const PRINT_CSS = `
#voucher-print-sheet { position: relative; width: 210mm; height: 296mm; max-width: 100%; overflow: hidden; background: #fff; }
#voucher-print-sheet .vp-half { height: 148mm; display: flex; align-items: center; justify-content: center; }
#voucher-print-sheet .vp-scale { width: 323mm; zoom: 0.65; }
#voucher-print-sheet .vp-fold { position: absolute; left: 0; top: 148mm; width: 210mm; }
#voucher-print-sheet .vp-fold .vp-scale { width: 323mm; zoom: 0.65; }
/* Niebieska karta z logo: wyższa (ok. 140 mm na wydruku zamiast 117 mm), żeby
   zajmowała górną połowę i nie zostawiała dużych odstępów nad i pod nią. */
.vp-top [style*="height: 180mm"] { height: 215mm !important; }
#voucher-print-root { display: none; }
#voucher-print-root, #voucher-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; height: 296mm !important; max-height: 296mm !important; min-height: 0 !important; overflow: hidden !important; }
  body > *:not(#voucher-print-root) { display: none !important; }
  #voucher-print-root { display: block !important; position: absolute; left: 0; top: 0; width: 210mm; height: 296mm; overflow: hidden; background: #fff; page-break-after: avoid; break-after: avoid; }
  #voucher-print-root .vp-half { height: 148mm; display: flex; align-items: center; justify-content: center; }
  #voucher-print-root .vp-scale { width: 323mm; zoom: 0.65; }
  #voucher-print-root .vp-fold { position: absolute; left: 0; top: 148mm; width: 210mm; }
  #voucher-print-root .vp-fold .vp-scale { width: 323mm; zoom: 0.65; }
}
`;

export function PrintSheet({ html }: { html: string }) {
  const onBrowser = useSyncExternalStore(subscribeNoop, isBrowser, isServer);

  return (
    <div className="flex flex-col gap-3">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <div className="print:hidden flex justify-end">
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-xl bg-brand-orange-cta px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
        >
          Drukuj
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl bg-zinc-100 p-4 print:hidden">
        <div id="voucher-print-sheet" className="mx-auto" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      {onBrowser &&
        createPortal(
          <div id="voucher-print-root" dangerouslySetInnerHTML={{ __html: html }} />,
          document.body,
        )}
    </div>
  );
}
