import { DetailView } from "@/app/(app)/vouchery/_views/DetailView";

export default async function RecepcjaVoucherDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DetailView base="/recepcja/vouchery" id={id} />;
}
