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
// Zgięcie: w szablonie linia zgięcia jest na 196 mm (w pełnej skali); po
// zoomie 0,7 to 137 mm. Środek A4 to 148,5 mm, więc dodajemy 11,3 mm odstępu
// u góry, żeby linia wypadła dokładnie na środku.

const PRINT_CSS = `
#voucher-print-sheet { position: relative; width: 210mm; height: 297mm; max-width: 100%; overflow: hidden; background: #fff; }
#voucher-print-sheet .voucher-scale { width: 323mm; zoom: 0.65; }
#voucher-print-root { display: none; }
#voucher-print-root, #voucher-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; height: 296mm !important; max-height: 296mm !important; min-height: 0 !important; overflow: hidden !important; }
  body > *:not(#voucher-print-root) { display: none !important; }
  #voucher-print-root { display: block !important; position: absolute; left: 0; top: 0; width: 210mm; height: 296mm; padding-top: 18.5mm; box-sizing: border-box; overflow: hidden; background: #fff; page-break-after: avoid; break-after: avoid; }
  #voucher-print-root .voucher-scale { width: 323mm; zoom: 0.65; }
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
        <div id="voucher-print-sheet" className="mx-auto">
          <div className="voucher-scale" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
      {onBrowser &&
        createPortal(
          <div id="voucher-print-root">
            <div className="voucher-scale" dangerouslySetInnerHTML={{ __html: html }} />
          </div>,
          document.body,
        )}
    </div>
  );
}
