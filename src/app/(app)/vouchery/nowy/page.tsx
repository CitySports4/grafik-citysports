import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { NewView } from "../_views/NewView";

export default async function NewVoucherPage() {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  return <NewView base="/vouchery" />;
}
