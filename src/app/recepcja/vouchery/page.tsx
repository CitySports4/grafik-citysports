import { ListView } from "@/app/(app)/vouchery/_views/ListView";

export default async function RecepcjaVoucheryPage({ searchParams }: { searchParams: Promise<{ filtr?: string }> }) {
  const { filtr } = await searchParams;
  return <ListView base="/recepcja/vouchery" filtr={filtr} />;
}
