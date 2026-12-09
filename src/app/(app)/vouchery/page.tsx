import Link from "next/link";
import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { scheduleDisplayName } from "@/lib/employee-name";
import { formatPlDate } from "@/lib/vouchers/codes";
import { Card } from "@/components/Card";
import { listVouchers, monthSummary, todayKey, isOverdueActivation, STATUS_LABELS, type VoucherRow, type VoucherStatus } from "./data";

type Filter = "wszystkie" | "do_aktywacji" | "wygasa14";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "wszystkie", label: "Wszystkie" },
  { key: "do_aktywacji", label: "Do aktywacji" },
  { key: "wygasa14", label: "Wygasa w 14 dni" },
];

// Status „wygasl” nie jest zapisywany w bazie — wynika z daty ważności.
function effectiveStatus(v: VoucherRow, today: string): VoucherStatus {
  if ((v.status === "do_aktywacji" || v.status === "aktywny") && v.expires_at < today) return "wygasl";
  return v.status;
}

function itemLabel(v: VoucherRow): string {
  if (v.kind === "korty") {
    const sport = v.sport ?? "";
    return `Korty · ${sport} · ${v.amount ?? 0} zł`;
  }
  return `Fitness · ${v.voucher_type?.name ?? ""}`;
}

function amountOf(v: VoucherRow): number {
  return v.kind === "korty" ? Number(v.amount ?? 0) : Number(v.voucher_type?.price ?? 0);
}

export default async function VoucheryPage({
  searchParams,
}: {
  searchParams: Promise<{ filtr?: string }>;
}) {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) {
    return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  }

  const { filtr } = await searchParams;
  const filter: Filter = filtr === "do_aktywacji" || filtr === "wygasa14" ? filtr : "wszystkie";
  const today = todayKey();
  const [vouchers, summary] = await Promise.all([listVouchers(filter), monthSummary()]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-brand-navy">Vouchery</h1>
        <Link
          href="/vouchery/nowy"
          className="inline-flex min-h-11 items-center rounded-xl bg-brand-orange-cta px-5 text-sm font-bold text-white hover:opacity-90"
        >
          Sprzedaj voucher
        </Link>
      </div>

      <Card className="flex flex-wrap gap-6 text-sm">
        <div>
          <p className="text-zinc-500">Sprzedane w tym miesiącu</p>
          <p className="text-lg font-bold text-brand-navy">{summary.count}</p>
        </div>
        <div>
          <p className="text-zinc-500">Suma w tym miesiącu</p>
          <p className="text-lg font-bold text-brand-navy">{summary.total} zł</p>
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "wszystkie" ? "/vouchery" : `/vouchery?filtr=${f.key}`}
            className={`inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold ${
              filter === f.key ? "bg-brand-navy text-white" : "bg-white text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {vouchers.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">Brak voucherów dla tego filtra.</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {vouchers.map((v) => {
            const status = effectiveStatus(v, today);
            const overdue = v.status === "do_aktywacji" && isOverdueActivation(v.sold_at);
            const soldBy = v.sold_by ? scheduleDisplayName(v.sold_by) : "—";
            return (
              <li key={v.id}>
                <Link
                  href={`/vouchery/${v.id}`}
                  className={`block rounded-2xl bg-white p-4 transition-shadow hover:shadow-md ${
                    overdue ? "border-l-4 border-amber-500" : "border-l-4 border-transparent"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-brand-navy">{itemLabel(v)}</span>
                    <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700">
                      {STATUS_LABELS[status]}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-zinc-600">
                    <span className="font-mono font-bold text-brand-navy">{v.code}</span>
                    <span>{amountOf(v)} zł</span>
                    <span>sprzedano {new Date(v.sold_at).toLocaleDateString("pl-PL")}</span>
                    <span>ważny do {formatPlDate(v.expires_at)}</span>
                    <span>sprzedał: {soldBy}</span>
                    {overdue && <span className="font-semibold text-amber-700">Nieaktywowany &gt; 24 h</span>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
