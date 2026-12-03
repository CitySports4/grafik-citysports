import { createServerSupabaseClient } from "@/lib/supabase";
import { daysInMonth, toDateKey, monthLabel } from "@/lib/schedule-month";

// Przypomnienie o brakujących godzinach w „Mój grafik” — widoczne do tego dnia
// miesiąca następnego (np. za listopad do 10.12, za grudzień do 10.01).
export const HOURS_REMINDER_LAST_DAY = 10;

// Miesiące, za które teraz sprawdzamy brakujące godziny: bieżący (dni, które już
// minęły) oraz poprzedni — ten tylko do 10. dnia miesiąca.
export function hoursReminderMonths(today = new Date()): { year: number; month: number }[] {
  const months = [{ year: today.getFullYear(), month: today.getMonth() + 1 }];
  if (today.getDate() <= HOURS_REMINDER_LAST_DAY) {
    const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    months.push({ year: prev.getFullYear(), month: prev.getMonth() + 1 });
  }
  return months;
}

// Dni danego miesiąca, w których pracownik miał zaplanowaną zmianę albo wydarzenie
// (opublikowany grafik), a nie ma ŻADNEGO wpisu godzin. Dzień z kilkoma wpisami
// (podzielona zmiana) nie jest brakujący.
export async function getMissingHourDays(employeeId: string, year: number, month: number, beforeKey?: string): Promise<string[]> {
  const supabase = createServerSupabaseClient();
  // beforeKey: tylko dni PRZED tą datą (dzisiejszy dzień jeszcze trwa, nie liczymy go).
  const dates = daysInMonth(year, month).map(toDateKey).filter((d) => !beforeKey || d < beforeKey);
  if (dates.length === 0) return [];

  const [{ data: shiftRows }, { data: eventRows }, { data: entries }] = await Promise.all([
    supabase
      .from("schedule_shift")
      .select("schedule_day!inner(date, schedule_month!inner(status))")
      .eq("employee_id", employeeId)
      .eq("schedule_day.schedule_month.status", "published")
      .in("schedule_day.date", dates),
    supabase
      .from("schedule_event")
      .select("schedule_day!inner(date, schedule_month!inner(status))")
      .contains("participant_employee_ids", [employeeId])
      .eq("schedule_day.schedule_month.status", "published")
      .in("schedule_day.date", dates),
    supabase.from("time_entry").select("date").eq("employee_id", employeeId).in("date", dates),
  ]);

  const scheduled = new Set<string>();
  for (const r of (shiftRows ?? []) as unknown as { schedule_day: { date: string } }[]) scheduled.add(r.schedule_day.date);
  for (const r of (eventRows ?? []) as unknown as { schedule_day: { date: string } }[]) scheduled.add(r.schedule_day.date);
  const withEntry = new Set((entries ?? []).map((e) => e.date as string));

  return dates.filter((d) => scheduled.has(d) && !withEntry.has(d));
}

// Krótka etykieta dnia, np. „2.11”.
export function formatMissingDay(dateKey: string): string {
  return new Date(dateKey + "T00:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "numeric" });
}

export function hoursReminderText(year: number, month: number, missing: string[]): string {
  const n = missing.length;
  const word = n === 1 ? "dzień" : "dni";
  const next = month === 12 ? 1 : month + 1;
  const list = missing.map(formatMissingDay).join(", ");
  return `Brakuje wpisu godzin za ${monthLabel(month)} ${year} — ${n} ${word}: ${list}. Wpisz je do ${HOURS_REMINDER_LAST_DAY}.${String(next).padStart(2, "0")}.`;
}
