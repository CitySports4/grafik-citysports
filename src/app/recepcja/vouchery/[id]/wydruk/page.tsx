import { PrintView } from "@/app/(app)/vouchery/_views/PrintView";

export default async function RecepcjaVoucherPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrintView base="/recepcja/vouchery" id={id} />;
}
