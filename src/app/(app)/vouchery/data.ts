import { createServerSupabaseClient } from "@/lib/supabase";
import { toDateKey } from "@/lib/schedule-month";

export type VoucherStatus = "do_aktywacji" | "aktywny" | "wykorzystany" | "wygasl" | "anulowany";

export const STATUS_LABELS: Record<VoucherStatus, string> = {
  do_aktywacji: "Do aktywacji",
  aktywny: "Aktywny",
  wykorzystany: "Wykorzystany",
  wygasl: "Wygasł",
  anulowany: "Anulowany",
};

export type PersonRef = { name: string; short_name: string | null } | null;

export type VoucherRow = {
  id: string;
  kind: "fitness" | "korty";
  voucher_type_id: string | null;
  sport: string | null;
  amount: number | null;
  code: string;
  sold_at: string;
  expires_at: string;
  status: VoucherStatus;
  activated_at: string | null;
  note: string;
  replaced_by_id: string | null;
  voucher_type: { name: string; price: number | null; efitness_article: string; efitness_promo: string | null; code_prefix: string } | null;
  sold_by: PersonRef;
  activated_by: PersonRef;
};

export type VoucherTypeRow = {
  id: string;
  kind: "fitness" | "korty";
  name: string;
  code_prefix: string;
  efitness_article: string;
  price: number | null;
  efitness_promo: string | null;
};

export type InstructionRow = { step_no: number; body: string; images: string[] };

const VOUCHER_SELECT =
  "id, kind, voucher_type_id, sport, amount, code, sold_at, expires_at, status, activated_at, note, replaced_by_id, " +
  "voucher_type:voucher_types(name, price, efitness_article, efitness_promo, code_prefix), " +
  "sold_by:employee!sold_by_employee_id(name, short_name), " +
  "activated_by:employee!activated_by_employee_id(name, short_name)";

export function todayKey(): string {
  return toDateKey(new Date());
}

/** Voucher nieaktywowany dłużej niż 24 h od sprzedaży (spec pkt 1: wyróżnienie na liście). */
export function isOverdueActivation(soldAt: string): boolean {
  return Date.now() - new Date(soldAt).getTime() > 24 * 60 * 60 * 1000;
}

export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export async function listVouchers(filter: "wszystkie" | "do_aktywacji" | "wygasa14"): Promise<VoucherRow[]> {
  const supabase = createServerSupabaseClient();
  const today = todayKey();
  let query = supabase.from("vouchers").select(VOUCHER_SELECT).order("sold_at", { ascending: false }).limit(300);
  if (filter === "do_aktywacji") {
    query = query.eq("status", "do_aktywacji");
  } else if (filter === "wygasa14") {
    query = query
      .in("status", ["do_aktywacji", "aktywny"])
      .gte("expires_at", today)
      .lte("expires_at", addDaysKey(today, 14));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as VoucherRow[];
}

export async function getVoucher(id: string): Promise<VoucherRow | null> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("vouchers").select(VOUCHER_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as VoucherRow | null;
}

export async function countPendingActivation(): Promise<number> {
  const supabase = createServerSupabaseClient();
  const { count, error } = await supabase
    .from("vouchers")
    .select("id", { count: "exact", head: true })
    .eq("status", "do_aktywacji");
  if (error) return 0;
  return count ?? 0;
}

export async function listVoucherTypes(): Promise<VoucherTypeRow[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("voucher_types")
    .select("id, kind, name, code_prefix, efitness_article, price, efitness_promo")
    .eq("active", true)
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as VoucherTypeRow[];
}

export async function listInstructions(kind: "fitness" | "korty", stage: "sprzedaz" | "aktywacja"): Promise<InstructionRow[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("voucher_instructions")
    .select("step_no, body, images")
    .eq("kind", kind)
    .eq("stage", stage)
    .order("step_no");
  if (error) throw new Error(error.message);
  return (data ?? []) as InstructionRow[];
}

/** Liczba i suma sprzedanych w bieżącym miesiącu (tylko agregaty, bez danych osobowych). */
export async function monthSummary(): Promise<{ count: number; total: number }> {
  const supabase = createServerSupabaseClient();
  const today = todayKey();
  const monthStart = `${today.slice(0, 8)}01`;
  const { data, error } = await supabase
    .from("vouchers")
    .select("kind, amount, voucher_type:voucher_types(price)")
    .gte("sold_at", `${monthStart}T00:00:00`)
    .neq("status", "anulowany");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as { kind: string; amount: number | null; voucher_type: { price: number | null } | null }[];
  let total = 0;
  for (const row of rows) {
    total += row.kind === "korty" ? Number(row.amount ?? 0) : Number(row.voucher_type?.price ?? 0);
  }
  return { count: rows.length, total };
}
