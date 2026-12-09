import { BackLink } from "@/components/BackLink";
import { listInstructions, listVoucherTypes } from "../data";
import { VoucherWizard } from "../nowy/Wizard";

export async function NewView({ base }: { base: string }) {
  const [types, fitnessSteps, kortySteps] = await Promise.all([
    listVoucherTypes(),
    listInstructions("fitness", "sprzedaz"),
    listInstructions("korty", "sprzedaz"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={base} label="Vouchery" />
      <h1 className="text-xl font-bold text-brand-navy">Sprzedaj voucher</h1>
      <VoucherWizard types={types} fitnessSteps={fitnessSteps} kortySteps={kortySteps} base={base} />
    </div>
  );
}
