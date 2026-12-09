import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { ListView } from "./_views/ListView";

export default async function VoucheryPage({ searchParams }: { searchParams: Promise<{ filtr?: string }> }) {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  const { filtr } = await searchParams;
  return <ListView base="/vouchery" filtr={filtr} />;
}
