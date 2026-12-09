import { notFound } from "next/navigation";
import { KORTY_SPORTS, formatPlDate } from "@/lib/vouchers/codes";
import { fillVoucherTemplate } from "@/lib/vouchers/fill";
import { BackLink } from "@/components/BackLink";
import { getVoucher } from "../data";
import { PrintSheet } from "../PrintSheet";

export async function PrintView({ base, id }: { base: string; id: string }) {
  const voucher = await getVoucher(id);
  if (!voucher) notFound();

  const sport = KORTY_SPORTS.find((s) => s.key === voucher.sport);
  const html = fillVoucherTemplate(voucher.kind, {
    KARNET: voucher.kind === "fitness" ? voucher.voucher_type?.name.toUpperCase() : undefined,
    SPORT: voucher.kind === "korty" ? (sport?.label ?? "").toUpperCase() : undefined,
    SPORT_MALE: voucher.kind === "korty" ? sport?.male : undefined,
    KWOTA: voucher.kind === "korty" ? String(voucher.amount ?? "") : undefined,
    KOD: voucher.code,
    DATA_WAZNOSCI: formatPlDate(voucher.expires_at),
  });

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={`${base}/${voucher.id}`} label="Voucher" />
      <PrintSheet html={html} />
    </div>
  );
}
