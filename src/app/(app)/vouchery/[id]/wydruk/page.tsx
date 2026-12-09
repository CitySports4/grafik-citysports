import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { PrintView } from "../../_views/PrintView";

export default async function VoucherPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  const { id } = await params;
  return <PrintView base="/vouchery" id={id} />;
}
