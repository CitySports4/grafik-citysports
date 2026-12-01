"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase";
import { getSessionEmployee } from "@/lib/session";
import { dbErrorMessage } from "@/lib/db-error";
import { expectedCashBalance, cashDifference, splitDeposits, docStatusForType, DOC_TYPE_REQUIRES_ATTACHMENT, DOC_TYPE_LABELS, type DocType, type CashCountSlot } from "@/lib/kasa";
import { getDayTransactions, computeDayTotals, resolveOpeningBalance, getDayManualKw } from "./data";
import { cookies } from "next/headers";
import { syncKasaFromDataLake } from "@/app/(app)/admin/kasa/actions";

function revalidate(date: string) {
  revalidatePath("/kasa");
  revalidatePath("/recepcja/kasa");
  revalidatePath(`/kasa?date=${date}`);
}

async function requireCountingEmployee(formData: FormData): Promise<string> {
  const session = await getSessionEmployee();
  if (session) return session.id;
  const picked = String(formData.get("employee_id") ?? "");
  if (!picked) throw new Error("Wybierz osobę, która liczy.");
  return picked;
}

// Pobiera dzień kasowy, a jeśli jeszcze nie istnieje — tworzy go z saldem
// otwarcia z poprzedniego dnia (albo kasa_settings, jeśli to start systemu).
async function getOrCreateCashDayId(date: string): Promise<string> {
  const supabase = createServerSupabaseClient();
  const { data: existing } = await supabase.from("cash_days").select("id").eq("date", date).maybeSingle();
  if (existing) return existing.id;

  const openingBalance = await resolveOpeningBalance(date);
  const { data: created, error } = await supabase.from("cash_days").insert({ date, opening_balance: openingBalance }).select("id").single();
  if (error || !created) throw new Error(dbErrorMessage(error, "Nie udało się utworzyć dnia kasowego."));
  return created.id;
}

// Jedno liczenie (otwarcie/zmiana/zamknięcie) — pkt 3 spec. "expected"
// liczony z transakcji JUŻ zaimportowanych w chwili zapisu: dla "open" to
// po prostu saldo otwarcia (bez ruchów dnia, zgodnie ze specyfikacją), dla
// "shift"/"close" doliczamy sprzedaż gotówkową dnia do tej pory. Kaucje
// (depositsCash) wchodzą do wzoru tylko przy "close", bo dopiero tam
// recepcja podaje sumę z terminala — przed tym nie da się ich rozdzielić.
export async function saveCashCount(formData: FormData) {
  const date = String(formData.get("date") ?? "");
  const slot = String(formData.get("slot") ?? "") as CashCountSlot;
  if (!date || !["open", "shift", "close"].includes(slot)) throw new Error("Nieprawidłowe dane liczenia.");

  // Tryb "Zgadza się": kwota to dokładnie to, co system pokazał jako oczekiwaną
  // (liczona poniżej). Kwotę wpisujemy ręcznie tylko, gdy się nie zgadza.
  const confirmMatch = formData.get("confirm") === "1";
  const countedRaw = String(formData.get("counted") ?? "").trim().replace(",", ".");
  let counted = Number(countedRaw);
  if (!confirmMatch && !Number.isFinite(counted)) throw new Error("Podaj poprawną kwotę gotówki w szufladzie.");

  const employeeId = await requireCountingEmployee(formData);
  const supabase = createServerSupabaseClient();
  const cashDayId = await getOrCreateCashDayId(date);
  const { data: day } = await supabase.from("cash_days").select("opening_balance, status").eq("id", cashDayId).single();
  if (!day) throw new Error("Nie znaleziono dnia kasowego.");
  if (day.status === "closed") throw new Error("Dzień jest zamknięty — korekta tylko przez admina.");

  const transactions = await getDayTransactions(date);
  const totals = computeDayTotals(transactions);
  const manualKw = await getDayManualKw(date);

  let expected: number;
  let terminalTotal: number | null = null;
  let fiscalDailyTotal: number | null = null;

  if (slot === "open") {
    expected = day.opening_balance;
  } else if (slot === "shift") {
    expected = expectedCashBalance({ openingBalance: day.opening_balance, cashFiscal: totals.cashFiscal, depositsCash: 0, kp: totals.manualKp, kw: totals.kw + manualKw });
  } else {
    const terminalRaw = String(formData.get("terminal_total") ?? "").trim().replace(",", ".");
    terminalTotal = Number(terminalRaw);
    if (!Number.isFinite(terminalTotal)) throw new Error("Podaj sumę z wydruku terminala.");
    const fiscalRaw = String(formData.get("fiscal_daily_total") ?? "").trim().replace(",", ".");
    fiscalDailyTotal = fiscalRaw ? Number(fiscalRaw) : null;
    const split = splitDeposits(terminalTotal, totals.card, totals.nonfiscal);
    expected = expectedCashBalance({ openingBalance: day.opening_balance, cashFiscal: totals.cashFiscal, depositsCash: split.depositsCash, kp: totals.manualKp, kw: totals.kw + manualKw });
  }

  if (confirmMatch) counted = expected;
  const difference = cashDifference(expected, counted);
  const explanation = String(formData.get("explanation") ?? "").trim();
  if (difference !== 0 && !explanation) throw new Error("Przy różnicy innej niż 0 wyjaśnienie jest obowiązkowe.");

  const { error } = await supabase.from("cash_counts").upsert(
    { cash_day_id: cashDayId, slot, counted, expected, difference, explanation, employee_id: employeeId },
    { onConflict: "cash_day_id,slot" }
  );
  if (error) throw new Error(dbErrorMessage(error));

  if (slot === "close") {
    const { error: dayError } = await supabase.from("cash_days").update({ terminal_total: terminalTotal, fiscal_daily_total: fiscalDailyTotal, updated_at: new Date().toISOString() }).eq("id", cashDayId);
    if (dayError) throw new Error(dbErrorMessage(dayError));
  }

  revalidate(date);
}

// Zamknięcie dnia (pkt 3) — numer RD kolejny, ciągły (max dotąd + 1, albo
// kasa_settings.first_rd_number jeśli to pierwsze zamknięcie), dzień potem
// tylko do odczytu.
export async function closeCashDay(formData: FormData) {
  const date = String(formData.get("date") ?? "");
  if (!date) throw new Error("Brak daty.");
  const employeeId = await requireCountingEmployee(formData);

  const supabase = createServerSupabaseClient();
  const { data: day } = await supabase.from("cash_days").select("id, status").eq("date", date).maybeSingle();
  if (!day) throw new Error("Najpierw zapisz liczenie na zamknięcie.");
  if (day.status === "closed") throw new Error("Dzień jest już zamknięty.");

  const { data: closeCount } = await supabase.from("cash_counts").select("id").eq("cash_day_id", day.id).eq("slot", "close").maybeSingle();
  if (!closeCount) throw new Error("Najpierw zapisz liczenie na zamknięcie.");

  const { data: lastDay } = await supabase.from("cash_days").select("rd_number").not("rd_number", "is", null).order("rd_number", { ascending: false }).limit(1).maybeSingle();
  let rdNumber: number;
  if (lastDay?.rd_number) {
    rdNumber = lastDay.rd_number + 1;
  } else {
    const { data: settings } = await supabase.from("kasa_settings").select("first_rd_number").eq("id", 1).single();
    rdNumber = settings?.first_rd_number ?? 1;
  }

  const { error } = await supabase
    .from("cash_days")
    .update({ status: "closed", rd_number: rdNumber, closed_by_employee_id: employeeId, closed_at: new Date().toISOString() })
    .eq("id", day.id);
  if (error) throw new Error(dbErrorMessage(error));

  revalidate(date);
}

// Hurtowe ustawienie typu dla zaznaczonych dokumentów KW/KP z jednego dnia
// (lista na ekranie dnia). Tylko typy bez wymogu skanu — paragon i faktura
// spoza KSeF odrzucamy w całości, żeby nie zapisać części zaznaczenia.
// Notatka, numer faktury i skany zostają per dokument (karta dokumentu).
export async function bulkSetDocType(formData: FormData) {
  const employee = await getSessionEmployee();
  const docType = String(formData.get("doc_type") ?? "") as DocType;
  const ids = formData.getAll("link_id").map(String).filter(Boolean);
  if (ids.length === 0) throw new Error("Zaznacz przynajmniej jeden dokument.");

  const bulkAllowed: DocType[] = ["ksef_invoice", "client_correction", "wallet_operation", "other"];
  if (!bulkAllowed.includes(docType)) {
    throw new Error(`„${DOC_TYPE_LABELS[docType] ?? docType}” wymaga skanu — ustaw ten typ pojedynczo w karcie dokumentu.`);
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("cash_doc_links")
    .update({ doc_type: docType, status: docStatusForType(docType), updated_by_employee_id: employee?.id ?? null, updated_at: new Date().toISOString() })
    .in("id", ids);
  if (error) throw new Error(dbErrorMessage(error));

  revalidatePath("/kasa");
  revalidatePath("/recepcja/kasa");
}

// Uzupełnienie jednego dokumentu KW/KP (pkt 4) — pojedyncze, bez presji
// czasowej: typ dokumentu, notatka/nr faktury i (dla typów, które tego
// wymagają — patrz DOC_TYPE_REQUIRES_ATTACHMENT) skan/zdjęcie paragonu,
// zapisywane wprost tutaj (bucket "kasa-dokumenty", migracja 0071) — bez
// czekania na przyszły ekran hurtowy, zgłoszone 13.11.2026.
export async function saveDocLink(formData: FormData) {
  const employee = await getSessionEmployee();
  const id = String(formData.get("id") ?? "");
  const docType = String(formData.get("doc_type") ?? "") as DocType;
  const validTypes: DocType[] = ["receipt", "ksef_invoice", "foreign_invoice", "client_correction", "wallet_operation", "other"];
  if (!id || !validTypes.includes(docType)) throw new Error("Nieprawidłowe dane dokumentu.");

  const note = String(formData.get("note") ?? "").trim();
  const ksefNumber = String(formData.get("ksef_number") ?? "").trim();
  const status = docStatusForType(docType);

  const supabase = createServerSupabaseClient();

  const fileField = formData.get("attachment");
  const hasNewFile = fileField instanceof File && fileField.size > 0;
  if (DOC_TYPE_REQUIRES_ATTACHMENT[docType] && !hasNewFile) {
    const { count } = await supabase.from("cash_attachments").select("id", { count: "exact", head: true }).eq("link_id", id);
    if (!count) throw new Error(`„${DOC_TYPE_LABELS[docType]}” wymaga skanu/zdjęcia — dodaj załącznik przed zapisem.`);
  }

  const { error } = await supabase
    .from("cash_doc_links")
    .update({ doc_type: docType, note, ksef_number: ksefNumber || null, status, updated_by_employee_id: employee?.id ?? null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));

  if (hasNewFile) {
    const file = fileField as File;
    const uploaderId = employee?.id ?? String(formData.get("employee_id") ?? "");
    if (!uploaderId) throw new Error("Wybierz osobę, która dodaje załącznik.");
    // Nazwa wg wzoru "<Typ> do <numer dokumentu>", np. "Paragon do KW/2026/12/00001".
    // W nazwie pokazywanej w systemie zostają ukośniki; w kluczu pliku w storage
    // (bez polskich znaków i ukośników) jest bezpieczna wersja.
    const ext = (file.name.match(/\.[A-Za-z0-9]+$/)?.[0] ?? "").toLowerCase();
    const { data: linkRow } = await supabase.from("cash_doc_links").select("efitness_transactions!inner(full_number)").eq("id", id).single();
    const numberPart = String((linkRow?.efitness_transactions as unknown as { full_number: string } | null)?.full_number ?? "bez-numeru").trim();
    const displayName = `${DOC_TYPE_LABELS[docType]} do ${numberPart}${ext}`;
    const safeKey = displayName.replace(/[\/]+/g, "-").replace(/[^A-Za-z0-9._-]+/g, "_");
    const path = `kw/${id}/${Date.now()}-${safeKey}`;
    const { error: uploadError } = await supabase.storage.from("kasa-dokumenty").upload(path, file, { contentType: file.type || undefined });
    if (uploadError) throw new Error(`Nie udało się zapisać załącznika: ${uploadError.message}`);
    const { error: attachError } = await supabase
      .from("cash_attachments")
      .insert({ link_id: id, kind: "kw_doc", storage_path: path, original_name: displayName, uploaded_by_employee_id: uploaderId });
    if (attachError) throw new Error(dbErrorMessage(attachError));
  }

  revalidatePath("/kasa");
  revalidatePath("/recepcja/kasa");
}

// Ręczne "Pobierz z eFitness" na ekranie kasy (kasjerka / recepcja, nie tylko admin).
// Ten sam import co w panelu admina, z krótkim limitem częstotliwości, żeby kilka
// kliknięć pod rząd nie odpytywało eFitness w kółko.
export async function refreshKasaFromEfitness(formData: FormData) {
  const date = String(formData.get("date") ?? "");
  const supabase = createServerSupabaseClient();
  const jar = await cookies();
  try {
    const { data: settings } = await supabase.from("kasa_settings").select("last_api_sync_at").eq("id", 1).maybeSingle();
    if (settings?.last_api_sync_at && Date.now() - new Date(settings.last_api_sync_at).getTime() < 30 * 1000) {
      jar.set("kasa_flash", encodeURIComponent("Dane były pobrane przed chwilą. Spróbuj za pół minuty."), { path: "/", maxAge: 8 });
    } else {
      await syncKasaFromDataLake();
      jar.set("kasa_flash", encodeURIComponent("✓ Pobrano dane z eFitness"), { path: "/", maxAge: 8 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "nieznany błąd";
    jar.set("kasa_flash", encodeURIComponent(`eFitness nie odpowiedział poprawnie (${msg.slice(0, 120)}). Spróbuj ponownie za chwilę.`), { path: "/", maxAge: 8 });
  }
  revalidate(date || new Date().toISOString().slice(0, 10));
}

// KW ręczne: kwota (i opcjonalnie notatka) — "Czekamy na fakturę". Bez kontrahenta.
export async function addManualKw(formData: FormData) {
  const employee = await getSessionEmployee();
  const date = String(formData.get("date") ?? "");
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."));
  const note = String(formData.get("note") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Nieprawidłowa data.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj kwotę KW.");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("cash_manual_kw").insert({ date, amount: Math.round(amount * 100) / 100, note, created_by_employee_id: employee?.id ?? null });
  if (error) throw new Error(dbErrorMessage(error));
  revalidate(date);
}

// Połączenie wpisu ręcznego z transakcją KW z eFitness (kwota musi się zgadzać).
export async function linkManualKw(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const txId = String(formData.get("transaction_id") ?? "");
  const date = String(formData.get("date") ?? "");
  if (!id || !txId) throw new Error("Wybierz transakcję do połączenia.");
  const supabase = createServerSupabaseClient();
  const { data: manual } = await supabase.from("cash_manual_kw").select("amount, linked_transaction_id").eq("id", id).single();
  if (!manual) throw new Error("Nie znaleziono wpisu KW.");
  if (manual.linked_transaction_id) throw new Error("Ten wpis jest już połączony.");
  const { data: tx } = await supabase.from("efitness_transactions").select("value").eq("id", txId).single();
  if (!tx) throw new Error("Nie znaleziono transakcji.");
  const { data: alreadyLinked } = await supabase.from("cash_manual_kw").select("id").eq("linked_transaction_id", txId).maybeSingle();
  if (alreadyLinked) throw new Error("Ta transakcja KW jest już połączona z innym wpisem.");
  if (Math.abs(Number(tx.value)) !== Number(manual.amount)) throw new Error("Kwota transakcji nie zgadza się z kwotą KW.");
  const { error } = await supabase.from("cash_manual_kw").update({ linked_transaction_id: txId }).eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidate(date || new Date().toISOString().slice(0, 10));
}
