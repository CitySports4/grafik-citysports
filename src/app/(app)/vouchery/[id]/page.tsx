import { notFound } from "next/navigation";
import Link from "next/link";
import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { KORTY_SPORTS, formatPlDate } from "@/lib/vouchers/codes";
import { fillInstructionText } from "@/lib/vouchers/fill";
import { scheduleDisplayName } from "@/lib/employee-name";
import { BackLink } from "@/components/BackLink";
import { Card } from "@/components/Card";
import { getVoucher, listInstructions, todayKey, STATUS_LABELS, type VoucherStatus } from "../data";
import { ActivationPanel } from "./ActivationPanel";

export default async function VoucherDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) {
    return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  }

  const { id } = await params;
  const voucher = await getVoucher(id);
  if (!voucher) notFound();

  const today = todayKey();
  const status: VoucherStatus =
    (voucher.status === "do_aktywacji" || voucher.status === "aktywny") && voucher.expires_at < today
      ? "wygasl"
      : voucher.status;

  const sport = KORTY_SPORTS.find((s) => s.key === voucher.sport);
  const sportLabel = voucher.kind === "korty" ? (sport?.label ?? voucher.sport ?? "") : "";
  const expiryLabel = formatPlDate(voucher.expires_at);

  const steps = (await listInstructions(voucher.kind, "aktywacja")).map((s) => ({
    text: fillInstructionText(s.body, {
      promocja: voucher.voucher_type?.efitness_promo ?? "",
      kod: voucher.code,
      sport: sportLabel,
      kwota: voucher.amount ?? "",
      data_waznosci: expiryLabel,
    }),
    images: s.images ?? [],
  }));

  const title =
    voucher.kind === "korty"
      ? `Korty · ${sportLabel} · ${voucher.amount ?? 0} zł`
      : `Fitness · ${voucher.voucher_type?.name ?? ""}`;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/vouchery" label="Vouchery" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-brand-navy">{title}</h1>
        <span className="rounded-full bg-zinc-100 px-3 py-1 text-sm font-semibold text-zinc-700">{STATUS_LABELS[status]}</span>
      </div>

      <Card className="flex flex-col gap-2 text-sm text-zinc-700">
        <p>
          Kod: <span className="font-mono text-base font-bold text-brand-navy">{voucher.code}</span>
        </p>
        <p>Ważny do: {expiryLabel}</p>
        <p>Sprzedał: {voucher.sold_by ? scheduleDisplayName(voucher.sold_by) : "—"}</p>
        {voucher.activated_at && (
          <p>
            Aktywował: {voucher.activated_by ? scheduleDisplayName(voucher.activated_by) : "—"},{" "}
            {new Date(voucher.activated_at).toLocaleString("pl-PL")}
          </p>
        )}
        {voucher.note && <p className="text-zinc-600">Notatka: {voucher.note}</p>}
        <Link href={`/vouchery/${voucher.id}/wydruk`} className="mt-1 font-semibold text-brand-blue hover:underline">
          Drukuj ponownie
        </Link>
      </Card>

      <ActivationPanel
        voucherId={voucher.id}
        status={status}
        code={voucher.code}
        kind={voucher.kind}
        currentSport={voucher.sport}
        steps={steps}
        sportOptions={KORTY_SPORTS.map((s) => ({ key: s.key, label: s.label }))}
      />
    </div>
  );
}
