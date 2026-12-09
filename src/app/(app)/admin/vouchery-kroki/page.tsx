import { createServerSupabaseClient } from "@/lib/supabase";
import { Card } from "@/components/Card";
import { StepEditor, type StepRow } from "./StepEditor";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = { fitness: "Fitness", korty: "Korty" };
const STAGE_LABEL: Record<string, string> = { sprzedaz: "Sprzedaż", aktywacja: "Aktywacja" };

export default async function VoucherStepsAdminPage() {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("voucher_instructions")
    .select("kind, stage, step_no, body, images")
    .order("kind")
    .order("stage")
    .order("step_no");
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as StepRow[];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold text-brand-navy">Zrzuty kroków vouchery</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Obrazek pojawia się pod treścią kroku w kreatorze sprzedaży i na ekranie aktywacji. Kliknięcie otwiera pełny rozmiar.
        </p>
      </header>
      {rows.map((row) => (
        <Card key={`${row.kind}-${row.stage}-${row.step_no}`} className="flex flex-col gap-3">
          <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">
            {KIND_LABEL[row.kind] ?? row.kind} · {STAGE_LABEL[row.stage] ?? row.stage} · krok {row.step_no}
          </p>
          <StepEditor row={row} />
        </Card>
      ))}
    </div>
  );
}
