"use client";

// Podgląd i wydruk vouchera (spec pkt 4). Szablony są w rozmiarze ×1,42 —
// zoom 0.70 mieści całość na jednej stronie A4 (zgięcie na środku).

const PRINT_CSS = `
#voucher-print-sheet { width: 210mm; max-width: 100%; overflow: hidden; background: #fff; }
#voucher-print-sheet .voucher-scale { zoom: 0.70; }
#voucher-print-sheet, #voucher-print-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  @page { size: A4; margin: 0; }
  body * { visibility: hidden !important; }
  #voucher-print-sheet, #voucher-print-sheet * { visibility: visible !important; }
  #voucher-print-sheet { position: absolute; left: 0; top: 0; width: 210mm; height: 297mm; padding: 10mm; box-sizing: border-box; max-width: none; }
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
