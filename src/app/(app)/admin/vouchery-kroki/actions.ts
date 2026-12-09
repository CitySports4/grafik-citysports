"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase";
import { getSessionEmployee } from "@/lib/session";

const BUCKET = "voucher-steps";
const MAX_BYTES = 5 * 1024 * 1024;
const EXT_BY_TYPE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type Result = { ok: true } | { ok: false; error: string };

async function requireAdmin(): Promise<void> {
  const employee = await getSessionEmployee();
  if (!employee || !employee.roles.includes("admin")) {
    throw new Error("Brak uprawnień.");
  }
}

function parseStep(formData: FormData): { kind: string; stage: string; stepNo: number } | null {
  const kind = String(formData.get("kind") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const stepNo = Number(formData.get("stepNo"));
  if (!["fitness", "korty"].includes(kind)) return null;
  if (!["sprzedaz", "aktywacja"].includes(stage)) return null;
  if (!Number.isInteger(stepNo) || stepNo < 1) return null;
  return { kind, stage, stepNo };
}

/** Dodaje obrazek do kroku (tryb „add”) albo zastępuje wszystkie (tryb „replace”). */
export async function uploadStepImage(formData: FormData): Promise<Result> {
  await requireAdmin();
  const step = parseStep(formData);
  if (!step) return { ok: false, error: "Nieprawidłowy krok." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Wybierz plik." };
  const ext = EXT_BY_TYPE[file.type];
  if (!ext) return { ok: false, error: "Dozwolone formaty: JPG, PNG, WebP." };
  if (file.size > MAX_BYTES) return { ok: false, error: "Plik jest większy niż 5 MB." };

  const supabase = createServerSupabaseClient();
  const path = `${step.kind}/${step.stage}/${step.stepNo}-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return { ok: false, error: "Nie udało się wysłać pliku." };

  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const replace = formData.get("mode") === "replace";

  const { data: row, error: readError } = await supabase
    .from("voucher_instructions")
    .select("images")
    .eq("kind", step.kind)
    .eq("stage", step.stage)
    .eq("step_no", step.stepNo)
    .single();
  if (readError || !row) return { ok: false, error: "Nie znaleziono kroku." };

  const current = (row.images as string[] | null) ?? [];
  const next = replace ? [url] : [...current, url];
  const { error: updateError } = await supabase
    .from("voucher_instructions")
    .update({ images: next })
    .eq("kind", step.kind)
    .eq("stage", step.stage)
    .eq("step_no", step.stepNo);
  if (updateError) return { ok: false, error: "Nie udało się zapisać kroku." };

  revalidatePath("/admin/vouchery-kroki");
  revalidatePath("/vouchery");
  return { ok: true };
}

/** Usuwa obrazek z kroku (sam wpis w bazie; plik zostaje w bucketcie). */
export async function removeStepImage(kind: string, stage: string, stepNo: number, url: string): Promise<Result> {
  await requireAdmin();
  if (!["fitness", "korty"].includes(kind) || !["sprzedaz", "aktywacja"].includes(stage)) {
    return { ok: false, error: "Nieprawidłowy krok." };
  }
  const supabase = createServerSupabaseClient();
  const { data: row, error: readError } = await supabase
    .from("voucher_instructions")
    .select("images")
    .eq("kind", kind)
    .eq("stage", stage)
    .eq("step_no", stepNo)
    .single();
  if (readError || !row) return { ok: false, error: "Nie znaleziono kroku." };

  const next = ((row.images as string[] | null) ?? []).filter((u) => u !== url);
  const { error: updateError } = await supabase
    .from("voucher_instructions")
    .update({ images: next })
    .eq("kind", kind)
    .eq("stage", stage)
    .eq("step_no", stepNo);
  if (updateError) return { ok: false, error: "Nie udało się zapisać kroku." };

  revalidatePath("/admin/vouchery-kroki");
  revalidatePath("/vouchery");
  return { ok: true };
}
