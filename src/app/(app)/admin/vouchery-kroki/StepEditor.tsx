"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Banner } from "@/components/Banner";
import { uploadStepImage, removeStepImage } from "./actions";

export type StepRow = {
  kind: string;
  stage: string;
  step_no: number;
  body: string;
  images: string[] | null;
};

export function StepEditor({ row }: { row: StepRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const images = row.images ?? [];

  function onUpload(formData: FormData) {
    setError(null);
    startTransition(async () => {
      formData.set("kind", row.kind);
      formData.set("stage", row.stage);
      formData.set("stepNo", String(row.step_no));
      const result = await uploadStepImage(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function onRemove(url: string) {
    setError(null);
    startTransition(async () => {
      const result = await removeStepImage(row.kind, row.stage, row.step_no, url);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-brand-navy">{row.body}</p>

      {images.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {images.map((src) => (
            <div key={src} className="flex flex-col gap-2">
              <a href={src} target="_blank" rel="noreferrer">
                <img src={src} alt="" className="max-h-[260px] w-full rounded-lg border border-zinc-200 bg-white object-contain" />
              </a>
              <button
                type="button"
                disabled={pending}
                onClick={() => onRemove(src)}
                className="self-start text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
              >
                Usuń ten obrazek
              </button>
            </div>
          ))}
        </div>
      )}

      <form action={onUpload} className="flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-zinc-300 p-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-600">
          Plik (JPG, PNG, WebP, do 5 MB)
          <input type="file" name="file" accept="image/jpeg,image/png,image/webp" required className="text-sm" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-600">
          Tryb
          <select name="mode" defaultValue="add" className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm">
            <option value="add">Dodaj do istniejących</option>
            <option value="replace">Zastąp wszystkie</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-brand-orange-cta px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Zapisywanie…" : "Wyślij obrazek"}
        </button>
      </form>

      {error && <Banner variant="error">{error}</Banner>}
    </div>
  );
}
