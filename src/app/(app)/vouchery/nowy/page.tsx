import { requireEmployee } from "@/lib/session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { BackLink } from "@/components/BackLink";
import { listInstructions, listVoucherTypes } from "../data";
import { VoucherWizard } from "./Wizard";

export default async function NewVoucherPage() {
  const employee = await requireEmployee();
  if (!canUseVouchers(employee)) {
    return <p className="text-sm text-zinc-500">Nie masz dostępu do voucherów.</p>;
  }

  const [types, fitnessSteps, kortySteps] = await Promise.all([
    listVoucherTypes(),
    listInstructions("fitness", "sprzedaz"),
    listInstructions("korty", "sprzedaz"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/vouchery" label="Vouchery" />
      <h1 className="text-xl font-bold text-brand-navy">Sprzedaj voucher</h1>
      <VoucherWizard types={types} fitnessSteps={fitnessSteps} kortySteps={kortySteps} />
    </div>
  );
}
