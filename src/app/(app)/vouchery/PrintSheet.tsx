"use client";

// Podgląd i wydruk vouchera (spec pkt 4). Szablony są w rozmiarze ×1,42 —
// całość (ok. 381 mm) skalujemy do 70%, czyli ok. 267 mm, i mieści się na
// jednej stronie A4 (297 mm). Skalowanie przez transform, nie zoom — zoom
// nie był stosowany w podglądzie wydruku i całość rozlewała się na 2 strony.

const PRINT_CSS = `
#voucher-print-sheet { position: relative; width: 210mm; height: 297mm; max-width: 100%; overflow: hidden; background: #fff; }
#voucher-print-sheet .voucher-scale { width: 300mm; transform: scale(0.7); transform-origin: top left; }
#voucher-print-sheet, #voucher-print-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  @page { size: A4; margin: 0; }
  html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
  body * { visibility: hidden !important; }
  #voucher-print-sheet, #voucher-print-sheet * { visibility: visible !important; }
  #voucher-print-sheet { position: absolute; left: 0; top: 0; margin: 0; padding: 0; max-width: none; }
}
`;

export function PrintSheet({ html }: { html: string }) {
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
      <div className="overflow-x-auto rounded-2xl bg-zinc-100 p-4 print:overflow-visible print:bg-white print:p-0">
        <div id="voucher-print-sheet" className="mx-auto">
          <div className="voucher-scale" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
    </div>
  );
}
