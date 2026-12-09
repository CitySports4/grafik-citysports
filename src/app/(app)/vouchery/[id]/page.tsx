import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { DetailView } from "../_views/DetailView";

export default async function VoucherDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  const { id } = await params;
  return <DetailView base="/vouchery" id={id} />;
}
