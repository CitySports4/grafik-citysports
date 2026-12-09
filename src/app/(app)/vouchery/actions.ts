"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase";
import { getSessionEmployee, type SessionEmployee } from "@/lib/session";
import { hasKioskSession } from "@/lib/kiosk-session";
import { canUseVouchers } from "@/lib/vouchers/access";
import { KORTY_AMOUNTS, KORTY_SPORTS, expiryKey, fitnessCode, kortyCode } from "@/lib/vouchers/codes";
import { todayKey } from "./data";

// Prefiksy karnetów mogą zawierać O i cyfry (O30, O180, S4W) — wzorzec je przepuszcza.
// Losowe znaki pochodzą z alfabetu bez 0, 1, I, L, O (codes.ts).
const CODE_PATTERN = /^[A-Z0-9]{6,20}$/;
const MAX_CODE_TRIES = 10;

/** Admin (konto pracownika) albo stanowisko recepcji (kiosk, bez pracownika → null). */
async function requireVoucherUser(): Promise<SessionEmployee | null> {
  if (await hasKioskSession()) return null;
  const employee = await getSessionEmployee();
  if (!employee || !canUseVouchers(employee)) {
    throw new Error("Brak uprawnień do voucherów.");
  }
  return employee;
}

export type SaleInput =
  | { kind: "fitness"; typeId: string }
  | { kind: "korty"; sportKey: string; amount: number };

export type VoucherDraft = {
  kind: "fitness" | "korty";
  voucherTypeId: string | null;
  sport: string | null;
  amount: number | null;
  code: string;
  expiresKey: string;
};

async function codeTaken(code: string): Promise<boolean> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("vouchers").select("id").eq("code", code).maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

async function freshCode(build: () => string): Promise<string> {
  for (let i = 0; i < MAX_CODE_TRIES; i++) {
    const code = build();
    if (!(await codeTaken(code))) return code;
  }
  throw new Error("Nie udało się wygenerować wolnego kodu. Spróbuj ponownie.");
}

/** Generuje kod (Grafik sam nadaje kod, spec pkt 2 krok 3). Nic nie zapisuje — zapis dopiero po „Wydrukowane i wręczone”. */
export async function draftVoucher(input: SaleInput): Promise<VoucherDraft> {
  await requireVoucherUser();
  const expiresKey = expiryKey(todayKey());

  if (input.kind === "fitness") {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("voucher_types")
      .select("id, kind, code_prefix")
      .eq("id", input.typeId)
      .eq("kind", "fitness")
      .eq("active", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Nie znaleziono karnetu.");
    const code = await freshCode(() => fitnessCode(data.code_prefix));
    return { kind: "fitness", voucherTypeId: data.id, sport: null, amount: null, code, expiresKey };
  }

  const sport = KORTY_SPORTS.find((s) => s.key === input.sportKey);
  if (!sport) throw new Error("Nieznany sport.");
  if (!(KORTY_AMOUNTS as readonly number[]).includes(input.amount)) throw new Error("Nieprawidłowa kwota vouchera.");
  const code = await freshCode(() => kortyCode(sport.prefix, input.amount));
  return { kind: "korty", voucherTypeId: null, sport: sport.key, amount: input.amount, code, expiresKey };
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

/** Zapis vouchera po „Wydrukowane i wręczone” — status do_aktywacji. Zwraca wynik zamiast rzucać wyjątek, żeby komunikat błędu dotarł do przeglądarki także w buildzie produkcyjnym. */
export async function saveVoucher(draft: VoucherDraft): Promise<SaveResult> {
  try {
    const employee = await requireVoucherUser();
    if (!CODE_PATTERN.test(draft.code)) return { ok: false, error: "Nieprawidłowy kod." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.expiresKey)) return { ok: false, error: "Nieprawidłowa data ważności." };
    if (draft.kind === "korty" && (!draft.sport || !draft.amount)) return { ok: false, error: "Brak sportu lub kwoty." };
    if (draft.kind === "fitness" && !draft.voucherTypeId) return { ok: false, error: "Brak karnetu." };
    if (await codeTaken(draft.code)) return { ok: false, error: "Ten kod już istnieje — wygeneruj nowy." };

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("vouchers")
      .insert({
        kind: draft.kind,
        voucher_type_id: draft.voucherTypeId,
        sport: draft.sport,
        amount: draft.amount,
        code: draft.code,
        expires_at: draft.expiresKey,
        sold_by_employee_id: employee?.id ?? null,
        status: "do_aktywacji",
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: `Baza: ${error.message}` };
    revalidatePath("/vouchery");
  revalidatePath("/recepcja/vouchery");
    return { ok: true, id: data.id as string };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Nieznany błąd zapisu." };
  }
}

export async function markActivated(id: string): Promise<void> {
  const employee = await requireVoucherUser();
  const supabase = createServerSupabaseClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("vouchers")
    .update({ status: "aktywny", activated_at: now, activated_by_employee_id: employee?.id ?? null, status_changed_at: now })
    .eq("id", id)
    .eq("status", "do_aktywacji");
  if (error) throw new Error(error.message);
  revalidatePath("/vouchery");
  revalidatePath("/recepcja/vouchery");
  revalidatePath(`/vouchery/${id}`);
}

export async function markUsed(id: string): Promise<void> {
  await requireVoucherUser();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("vouchers")
    .update({ status: "wykorzystany", status_changed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "aktywny");
  if (error) throw new Error(error.message);
  revalidatePath("/vouchery");
  revalidatePath("/recepcja/vouchery");
  revalidatePath(`/vouchery/${id}`);
}

export async function cancelVoucher(id: string, note: string): Promise<void> {
  await requireVoucherUser();
  const trimmed = note.trim();
  if (!trimmed) throw new Error("Podaj powód anulowania (np. zwrot).");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("vouchers")
    .update({ status: "anulowany", note: trimmed, status_changed_at: new Date().toISOString() })
    .eq("id", id)
    .neq("status", "anulowany");
  if (error) throw new Error(error.message);
  revalidatePath("/vouchery");
  revalidatePath("/recepcja/vouchery");
  revalidatePath(`/vouchery/${id}`);
}

/** Wymiana sportu (korty, status aktywny, przed użyciem): stary kod → anulowany z notatką, nowy kod jako osobny rekord. */
export async function exchangeSport(id: string, newSportKey: string): Promise<{ id: string; code: string }> {
  const employee = await requireVoucherUser();
  const supabase = createServerSupabaseClient();

  const { data: old, error: oldError } = await supabase
    .from("vouchers")
    .select("id, kind, sport, amount, expires_at, status")
    .eq("id", id)
    .maybeSingle();
  if (oldError) throw new Error(oldError.message);
  if (!old || old.kind !== "korty") throw new Error("Wymiana sportu dotyczy tylko vouchera na korty.");
  if (old.status !== "aktywny") throw new Error("Wymiana jest możliwa tylko dla aktywnego vouchera, przed użyciem.");
  if (old.sport === newSportKey) throw new Error("Wybierz inny sport.");

  const sport = KORTY_SPORTS.find((s) => s.key === newSportKey);
  if (!sport) throw new Error("Nieznany sport.");

  const newCode = await freshCode(() => kortyCode(sport.prefix, Number(old.amount)));
  const now = new Date().toISOString();

  const { data: created, error: createError } = await supabase
    .from("vouchers")
    .insert({
      kind: "korty",
      sport: sport.key,
      amount: old.amount,
      code: newCode,
      expires_at: old.expires_at,
      sold_by_employee_id: employee?.id ?? null,
      status: "do_aktywacji",
    })
    .select("id")
    .single();
  if (createError) throw new Error(createError.message);

  const { error: updateError } = await supabase
    .from("vouchers")
    .update({
      status: "anulowany",
      note: `wymieniony na ${newCode}`,
      replaced_by_id: created.id,
      status_changed_at: now,
    })
    .eq("id", id);
  if (updateError) throw new Error(updateError.message);

  revalidatePath("/vouchery");
  revalidatePath("/recepcja/vouchery");
  revalidatePath(`/vouchery/${id}`);
  return { id: created.id as string, code: newCode };
}
