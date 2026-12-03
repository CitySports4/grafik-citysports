import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase";
import { redirect } from "next/navigation";
import { requireEmployee, tracksHours as employeeTracksHours, isPersonalTrainerOnly } from "@/lib/session";
import { findScheduleMonth, currentMonth, nextMonth, monthLabel, toDateKey, daysInMonth } from "@/lib/schedule-month";
import { hoursBetween, formatHm, dailyEffectiveHours, extraEventHours, timeToMinutes, shiftsAndEventWindows } from "@/lib/time";
import { minutesToTime } from "@/lib/personal-training";
import { isWithinEditWindow, EDIT_WINDOW_DAYS } from "@/lib/time-entry-window";
import { weekdayLabel } from "@/lib/weekdays";
import { Card } from "@/components/Card";
import { hoursReminderMonths, getMissingHourDays, hoursReminderText } from "@/lib/missing-hours";
import { ColorDot } from "@/components/ColorDot";
import { ConfirmButton } from "@/components/ConfirmButton";
import { EVENT_TYPE_LABELS } from "@/lib/event-types";
import { SwapButton } from "./SwapButton";
import { respondSwapRequest, cancelSwapRequest } from "../zamiany/actions";
import { countAcceptedSwapsThisMonth, SOFT_SWAP_LIMIT_PER_MONTH } from "@/lib/swap-limits";
import { scheduleDisplayName } from "@/lib/employee-name";
import { BTN_GHOST_DANGER } from "@/components/button-styles";
import { DayTimeEntryEditor } from "../godziny/DayTimeEntryEditor";
import { addTimeEntry, updateTimeEntry, deleteTimeEntry } from "../godziny/actions";

const STATUS_LABELS: Record<string, string> = {
  pending: "Oczekuje",
  accepted: "Zaakceptowana",
  rejected: "Odrzucona",
  cancelled: "Anulowana",
};

function shiftLabel(date: string, start: string, end: string) {
  const d = new Date(date + "T00:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "short" });
  return `${d}, ${formatHm(start)}–${formatHm(end)}`;
}

export default async function MyGrafikPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const employee = await requireEmployee();
  // Ktoś wyłącznie z rolą trenera personalnego nie ma tu w ogóle czego
  // szukać (żadnej zmiany, żadnych godzin recepcji) — patrz app/page.tsx i
  // (app)/layout.tsx, gdzie cała reszta nawigacji jest dla niego ukryta.
  if (isPersonalTrainerOnly(employee)) redirect("/treningi-personalne");
  const params = await searchParams;
  const fallback = currentMonth();
  const year = Number(params.year) || fallback.year;
  const month = Number(params.month) || fallback.month;
  const today = toDateKey(new Date());

  // Wpisywanie godzin (i wszystko, co się z tym wiąże — przycinanie widoku
  // do okna edycji, link do pełnej historii, podsumowanie wpisane/
  // zaplanowane) dotyczy tylko roli Recepcja — patrz admin/wynagrodzenia,
  // jedyne miejsce, które w ogóle rozlicza godziny godzinowo. Kto tej roli
  // nie ma (np. szef na stałej pensji), widzi zwykły, pełny grafik.
  const tracksHours = employeeTracksHours(employee);
  // Trener personalny (nawet jeśli to tylko jedna z kilku jego ról) ma
  // własne treningi w OSOBNEJ tabeli (personal_training_session), zupełnie
  // poza schedule_shift/schedule_event — bez tego nie widział ich tutaj
  // wcale, tylko po przejściu do /treningi-personalne osobno.
  const isTrainer = employee.roles.includes("trener_personalny");

  // Przypomnienie o wpisie godzin za poprzedni miesiąc — tylko do 10. dnia
  // kolejnego miesiąca i tylko dla osób rozliczanych godzinowo.
  const todayKey = toDateKey(new Date());
  const reminderMonths = tracksHours ? hoursReminderMonths() : [];
  const missingByMonth = await Promise.all(
    reminderMonths.map(async (r) => ({ ...r, missing: await getMissingHourDays(employee.id, r.year, r.month, todayKey) }))
  );
  const hoursBanner = (
    <>
      {missingByMonth
        .filter((r) => r.missing.length > 0)
        .map((r) => (
          <div
            key={`${r.year}-${r.month}`}
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-2 border-red-700 bg-red-600 p-3 text-sm font-bold text-white shadow-md"
          >
            {hoursReminderText(r.year, r.month, r.missing)}{" "}
            <Link href={`/godziny?year=${r.year}&month=${r.month}`} className="rounded-lg bg-white px-2.5 py-1 font-bold text-red-700 underline hover:bg-red-50">
              Wpisz godziny →
            </Link>
          </div>
        ))}
    </>
  );

  const scheduleMonth = await findScheduleMonth(year, month);
  const prevLink = month === 1 ? `?year=${year - 1}&month=12` : `?year=${year}&month=${month - 1}`;
  const nextLink = month === 12 ? `?year=${year + 1}&month=1` : `?year=${year}&month=${month + 1}`;

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-lg font-bold capitalize text-zinc-900">
        Grafik — {monthLabel(month)} {year}
      </h1>
      <div className="flex items-center gap-2 text-sm">
        {tracksHours && (
          <Link href="/godziny" className="inline-flex min-h-11 items-center rounded-lg bg-brand-orange-cta px-3 py-1.5 font-semibold text-white hover:bg-brand-orange-dark">
            Godziny pracy
          </Link>
        )}
        <Link href={`/grafik${prevLink}`} className="inline-flex min-h-11 items-center rounded-lg px-2 py-1 hover:bg-zinc-100">
          ← poprzedni
        </Link>
        <Link href={`/grafik${nextLink}`} className="inline-flex min-h-11 items-center rounded-lg px-2 py-1 hover:bg-zinc-100">
          następny →
        </Link>
      </div>
    </div>
  );

  if (!scheduleMonth || scheduleMonth.status !== "published") {
    return (
      <div className="flex flex-col gap-6">
        {header}
        {hoursBanner}
        <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-zinc-500">
          Grafik na ten miesiąc nie został jeszcze opublikowany.
        </div>
      </div>
    );
  }

  const supabase = createServerSupabaseClient();
  const monthDateKeys = daysInMonth(year, month).map(toDateKey);
  // Pięć niezależnych zapytań naraz zamiast trzech osobnych rund w tę i z
  // powrotem (poprzednio employees i requests dociągały się dopiero PO tym
  // pierwszym Promise.all, mimo że żadne z nich nie zależy od jego wyniku)
  // — ta strona ładuje się przy każdym wejściu w "Mój grafik", więc każda
  // zaoszczędzona runda ma tu największe znaczenie w całej appce.
  const [{ data: days }, { data: myClasses }, { data: myTimeEntries }, { data: employees }, { data: requests }, { data: myTrainings }] =
    await Promise.all([
      supabase
        .from("schedule_day")
        .select(
          "id, date, weekday, schedule_shift(id, slot_index, start_time, end_time, employee_id, is_closed), schedule_event(id, type, start_time, end_time, label, note, participant_employee_ids)"
        )
        .eq("schedule_month_id", scheduleMonth.id)
        .order("date"),
      supabase.from("employee_class_schedule").select("weekday, start_time, end_time").eq("employee_id", employee.id),
      supabase
        .from("time_entry")
        .select("id, date, actual_start, actual_end, note, is_remote")
        .eq("employee_id", employee.id)
        .in("date", monthDateKeys),
      supabase.from("employee").select("id, name, short_name, color_hex"),
      supabase
        .from("shift_swap_request")
        .select("id, status, hour_delta, requested_at, requester_employee_id, target_employee_id, requester_shift_id, target_shift_id")
        .or(`requester_employee_id.eq.${employee.id},target_employee_id.eq.${employee.id}`)
        .order("requested_at", { ascending: false }),
      isTrainer
        ? supabase
            .from("personal_training_session")
            .select("id, date, start_time, duration_minutes, client_count")
            .eq("trainer_employee_id", employee.id)
            .eq("status", "scheduled")
            .in("date", monthDateKeys)
        : Promise.resolve({ data: [] }),
    ]);

  // Wpisane "przy okazji" swojej zmiany, na tej samej stronie co grafik —
  // jeden dzień może mieć kilka wpisów (podzielona zmiana z przerwą).
  const timeEntriesByDate = new Map<string, { id: string; actualStart: string; actualEnd: string; note: string; isRemote: boolean }[]>();
  for (const e of myTimeEntries ?? []) {
    if (!timeEntriesByDate.has(e.date)) timeEntriesByDate.set(e.date, []);
    timeEntriesByDate.get(e.date)!.push({
      id: e.id,
      actualStart: e.actual_start ? formatHm(e.actual_start) : "",
      actualEnd: e.actual_end ? formatHm(e.actual_end) : "",
      note: e.note ?? "",
      isRemote: e.is_remote,
    });
  }
  const myLoggedHours =
    Math.round(
      (myTimeEntries ?? []).reduce((sum, e) => sum + (e.actual_start && e.actual_end ? hoursBetween(e.actual_start, e.actual_end) : 0), 0) * 100
    ) / 100;

  // Treningi personalne NIE wliczają się do "Twoje godziny zaplanowane"
  // wyżej — to osobny model rozliczenia (stawka za sesję, nie godzinówka,
  // patrz /treningi-personalne/rozliczenia) — tu tylko wizualna informacja
  // "to też Twoje", żeby trener widział wszystko w jednym miejscu.
  const myTrainingsByDate = new Map<string, { id: string; start_time: string; duration_minutes: number; client_count: number }[]>();
  for (const t of myTrainings ?? []) {
    if (!myTrainingsByDate.has(t.date)) myTrainingsByDate.set(t.date, []);
    myTrainingsByDate.get(t.date)!.push(t);
  }

  const employeeById = new Map((employees ?? []).map((e) => [e.id, e]));

  const shiftIds = Array.from(new Set((requests ?? []).flatMap((r) => [r.requester_shift_id, r.target_shift_id])));
  const shiftDetails = new Map<string, { date: string; start_time: string; end_time: string }>();
  if (shiftIds.length > 0) {
    const { data: shiftRows } = await supabase
      .from("schedule_shift")
      .select("id, start_time, end_time, schedule_day(date)")
      .in("id", shiftIds);
    for (const s of (shiftRows ?? []) as unknown as { id: string; start_time: string; end_time: string; schedule_day: { date: string } }[]) {
      shiftDetails.set(s.id, { date: s.schedule_day.date, start_time: s.start_time, end_time: s.end_time });
    }
  }
  const myAcceptedSwapsThisMonth = countAcceptedSwapsThisMonth(requests ?? [], employee.id);

  let myHours = 0;
  for (const day of days ?? []) {
    const myShiftsToday = (day.schedule_shift ?? [])
      .filter((s) => s.employee_id === employee.id)
      .map((s) => ({ start_time: s.start_time, end_time: s.end_time }));
    myHours += dailyEffectiveHours(myShiftsToday, day.weekday, myClasses ?? []);
    for (const ev of day.schedule_event ?? []) {
      if (ev.end_time && ev.participant_employee_ids?.includes(employee.id)) {
        // Nie licz drugi raz czasu wydarzenia, który już pokrywa się z moją
        // zmianą tego dnia (np. liga w godzinach mojej zmiany) — tylko
        // nadwyżkę ponad zmianę (np. sobotnie sprzątanie poza zmianą).
        myHours += extraEventHours(ev.start_time ?? "00:00", ev.end_time, myShiftsToday);
      }
    }
  }
  myHours = Math.round(myHours * 100) / 100;

  // Dni starsze niż okno edycji godzin (patrz EDIT_WINDOW_DAYS) znikają z
  // widoku — i tak nie da się już dla nich nic wpisać ani zmienić, więc same
  // tylko zaśmiecały listę. Suma godzin wyżej liczy się dalej z CAŁEGO
  // miesiąca (days), nie z tej przyciętej listy — to tylko kwestia tego, co
  // się renderuje, nie co się liczy do podsumowania.
  const cutoffKey = toDateKey(new Date(new Date().getTime() - EDIT_WINDOW_DAYS * 86400000));
  const visibleDays = tracksHours ? (days ?? []).filter((d) => d.date >= cutoffKey) : days ?? [];

  // "Dziś" potrafiło wypaść nisko na liście (dopiero po kilkunastu minionych
  // dniach miesiąca) — na BIEŻĄCYM miesiącu dziś i kolejne dni mają być od
  // razu widoczne na górze, a miniony tydzień schowany za przyciskiem
  // "Pokaż ostatnie 7 dni". Nawigacja do INNEGO miesiąca (poprzedni/następny)
  // pokazuje wszystko normalnie, bez podziału — tam "dziś" nie ma znaczenia.
  // Celowo BEZ dolnej granicy dat w pastDays: dla tracksHours i tak nic
  // starszego niż cutoffKey tu nie ma (patrz visibleDays wyżej), a dla osoby
  // bez tej roli (pełny grafik, patrz komentarz przy tracksHours) dodanie tu
  // dolnego odcięcia po prostu gubiłoby początek miesiąca bez żadnego
  // miejsca, w którym dałoby się go jeszcze zobaczyć.
  const now = new Date();
  const isCurrentMonthView = year === now.getFullYear() && month === now.getMonth() + 1;
  const pastDays = isCurrentMonthView ? visibleDays.filter((d) => d.date < today) : [];
  let upcomingDays = isCurrentMonthView ? visibleDays.filter((d) => d.date >= today) : visibleDays;

  // Jeśli grafik na KOLEJNY miesiąc jest już opublikowany (zwykle na kilka
  // dni przed jego startem), doklejamy jego dni od razu tutaj zamiast
  // wymuszać kliknięcie "następny" — widok "dziś i dalej" ma płynnie
  // kontynuować się w nowy miesiąc, a nie urywać na ostatnim dniu bieżącego.
  // Tylko dla widoku BIEŻĄCEGO miesiąca — jawna nawigacja do innego
  // miesiąca (poprzedni/następny) pokazuje go osobno, bez doklejania.
  if (isCurrentMonthView) {
    const next = nextMonth(new Date(year, month - 1, 1));
    const nextScheduleMonth = await findScheduleMonth(next.year, next.month);
    if (nextScheduleMonth && nextScheduleMonth.status === "published") {
      const nextDateKeys = daysInMonth(next.year, next.month).map(toDateKey);
      const [{ data: nextDays }, { data: nextTimeEntries }, { data: nextTrainings }] = await Promise.all([
        supabase
          .from("schedule_day")
          .select(
            "id, date, weekday, schedule_shift(id, slot_index, start_time, end_time, employee_id, is_closed), schedule_event(id, type, start_time, end_time, label, note, participant_employee_ids)"
          )
          .eq("schedule_month_id", nextScheduleMonth.id)
          .order("date"),
        tracksHours
          ? supabase
              .from("time_entry")
              .select("id, date, actual_start, actual_end, note, is_remote")
              .eq("employee_id", employee.id)
              .in("date", nextDateKeys)
          : Promise.resolve({ data: [] }),
        isTrainer
          ? supabase
              .from("personal_training_session")
              .select("id, date, start_time, duration_minutes, client_count")
              .eq("trainer_employee_id", employee.id)
              .eq("status", "scheduled")
              .in("date", nextDateKeys)
          : Promise.resolve({ data: [] }),
      ]);
      for (const e of nextTimeEntries ?? []) {
        if (!timeEntriesByDate.has(e.date)) timeEntriesByDate.set(e.date, []);
        timeEntriesByDate.get(e.date)!.push({
          id: e.id,
          actualStart: e.actual_start ? formatHm(e.actual_start) : "",
          actualEnd: e.actual_end ? formatHm(e.actual_end) : "",
          note: e.note ?? "",
          isRemote: e.is_remote,
        });
      }
      for (const t of nextTrainings ?? []) {
        if (!myTrainingsByDate.has(t.date)) myTrainingsByDate.set(t.date, []);
        myTrainingsByDate.get(t.date)!.push(t);
      }
      upcomingDays = [...upcomingDays, ...(nextDays ?? [])];
    }
  }

  // Wyciągnięte do osobnej funkcji, bo ta sama karta dnia renderuje się teraz
  // w dwóch miejscach: w zwijanym "ostatnie 7 dni" i w zawsze widocznej
  // liście "dziś i dalej" (patrz pastDays/upcomingDays wyżej).
  const renderDay = (day: (typeof visibleDays)[number]) => {
    const shifts = (day.schedule_shift ?? []).slice().sort((a, b) => a.slot_index - b.slot_index);
    const events = day.schedule_event ?? [];
    const myTrainingsToday = (myTrainingsByDate.get(day.date) ?? []).slice().sort((a, b) => a.start_time.localeCompare(b.start_time));
    const myShiftsOnly = shifts.filter((s) => s.employee_id === employee.id).map((s) => ({ start_time: s.start_time, end_time: s.end_time }));
    // Do porównania z wpisanymi godzinami (odbiega od grafiku?) liczy się
    // też udział w wydarzeniach tego dnia (np. sprzątanie przed zmianą) —
    // patrz shiftsAndEventWindows.
    const myEventsToday = events.filter((ev) => ev.participant_employee_ids?.includes(employee.id));
    // Udział w wydarzeniu (np. "Liga open") bez własnej zmiany to WCIĄŻ
    // zaplanowana praca tego dnia, nie "niezaplanowana praca zdalna" —
    // inaczej osoba przypisana tylko do wydarzenia nie miała wcale
    // przycisku "Wpisz godziny", chyba że akurat miała zgodę na pracę
    // zdalną (allowRemoteWork), co nie ma tu nic do rzeczy.
    const isMyDay = shifts.some((s) => s.employee_id === employee.id) || myTrainingsToday.length > 0 || myEventsToday.length > 0;
    const myShiftsRaw = shiftsAndEventWindows(myShiftsOnly, myEventsToday);
    const isToday = day.date === today;
    const dateLabelStr = new Date(day.date + "T00:00:00").toLocaleDateString("pl-PL", {
      day: "numeric",
      month: "short",
    });
    return (
      <Card
        key={day.id}
        className={`!p-3 ${isMyDay ? "border-brand-orange bg-brand-orange/5" : ""} ${isToday ? "ring-2 ring-brand-blue" : ""}`}
      >
        <div className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold capitalize text-zinc-900">
          {dateLabelStr} — {weekdayLabel(day.weekday)}
          {isToday && (
            <span className="rounded-full bg-brand-blue px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Dziś
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {shifts.map((shift) => {
            const emp = shift.employee_id ? employeeById.get(shift.employee_id) : null;
            const isMe = shift.employee_id === employee.id;
            const canSwap = isMe && !shift.is_closed && day.date >= today;
            return (
              <div
                key={shift.id}
                style={isMe && emp ? { backgroundColor: `${emp.color_hex}2e`, borderLeft: `3px solid ${emp.color_hex}` } : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ${
                  isMe ? "text-zinc-900" : "bg-zinc-50 text-zinc-600"
                } ${shift.is_closed ? "opacity-50" : ""}`}
              >
                <span className="font-semibold">
                  {formatHm(shift.start_time)}–{formatHm(shift.end_time)}
                </span>
                {emp && <ColorDot color={emp.color_hex} />}
                <span>
                  {shift.is_closed ? "NIECZYNNE" : emp ? scheduleDisplayName(emp) : "— nieprzypisane —"}
                </span>
                {canSwap && <SwapButton shiftId={shift.id} />}
              </div>
            );
          })}
          {shifts.length === 0 && <span className="text-xs text-zinc-400">Zamknięte.</span>}
        </div>
        {events.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {events.map((ev) => {
              const isMyEvent = ev.participant_employee_ids?.includes(employee.id);
              return (
                <span
                  key={ev.id}
                  style={isMyEvent ? { backgroundColor: `${employee.colorHex}2e`, borderLeft: `3px solid ${employee.colorHex}` } : undefined}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ${
                    isMyEvent ? "font-bold text-zinc-900" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {ev.start_time ? `${formatHm(ev.start_time)}${ev.end_time ? `–${formatHm(ev.end_time)}` : ""} ` : ""}
                  {EVENT_TYPE_LABELS[ev.type] ?? ev.type}
                  {ev.label && ev.label !== EVENT_TYPE_LABELS[ev.type] ? ` — ${ev.label}` : ""}
                  {(ev.participant_employee_ids ?? []).map((id: string) => {
                    const p = employeeById.get(id);
                    return p ? <ColorDot key={id} color={p.color_hex} /> : null;
                  })}
                </span>
              );
            })}
          </div>
        )}
        {myTrainingsToday.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {myTrainingsToday.map((t) => (
              <span
                key={t.id}
                style={{ backgroundColor: `${employee.colorHex}2e`, borderLeft: `3px solid ${employee.colorHex}` }}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
              >
                <ColorDot color={employee.colorHex} />
                🏸 {formatHm(t.start_time)}–{minutesToTime(timeToMinutes(t.start_time) + t.duration_minutes)} Twój trening ({t.client_count}{" "}
                {t.client_count === 1 ? "osoba" : "osoby"})
              </span>
            ))}
          </div>
        )}
        {(isMyDay || employee.allowRemoteWork) &&
          tracksHours &&
          (() => {
            const dayEntries = timeEntriesByDate.get(day.date) ?? [];
            const entriesLabel = [...dayEntries]
              .sort((a, b) => timeToMinutes(a.actualStart) - timeToMinutes(b.actualStart))
              .map((e) => `${e.actualStart}–${e.actualEnd}${e.isRemote ? " 🏠" : ""}`)
              .join(", ");
            if (!isWithinEditWindow(day.date)) {
              return dayEntries.length > 0 ? (
                <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-500">Godziny: {entriesLabel}</p>
              ) : null;
            }
            // Dzień bez własnej zmiany pokazuje ten sam wpis tylko dla
            // osoby ze zgodą na pracę zdalną (allowRemoteWork) — inaczej
            // sekcja w ogóle by się tu nie pojawiła (patrz warunek wyżej).
            const label = dayEntries.length > 0 ? `Godziny: ${entriesLabel}` : isMyDay ? "Wpisz godziny" : "Wpisz godziny (zdalnie)";
            return (
              <details className="group mt-2 border-t border-zinc-200 pt-2">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-brand-orange-ink marker:content-none">
                  <span>{label}</span>
                  <span className="font-normal text-zinc-500 group-open:hidden">{dayEntries.length > 0 ? "— edytuj ▸" : "▸"}</span>
                  <span className="hidden font-normal text-zinc-500 group-open:inline">— zwiń ▾</span>
                </summary>
                <div className="mt-2">
                  <DayTimeEntryEditor
                    dateKey={day.date}
                    initialEntries={dayEntries}
                    scheduled={myShiftsRaw}
                    allowUnscheduled={employee.allowRemoteWork}
                    addAction={addTimeEntry}
                    updateAction={updateTimeEntry}
                    deleteAction={deleteTimeEntry}
                  />
                </div>
              </details>
            );
          })()}
      </Card>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {header}
      {hoursBanner}

      <Card className="flex items-center justify-between">
        <span className="text-sm text-zinc-600">Twoje godziny w tym miesiącu</span>
        {tracksHours ? (
          <span className="text-lg font-bold text-zinc-900">
            {myLoggedHours}h <span className="text-sm font-normal text-zinc-500">wpisanych</span>
            {" / "}
            {myHours}h <span className="text-sm font-normal text-zinc-500">zaplanowanych</span>
          </span>
        ) : (
          <span className="text-lg font-bold text-zinc-900">{myHours}h</span>
        )}
      </Card>

      {tracksHours && visibleDays.length === 0 && (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">
          Dni z tego miesiąca są już starsze niż {EDIT_WINDOW_DAYS} dni — nic tu nie zmienisz. Pełną historię widać w{" "}
          <Link href="/godziny" className="font-semibold text-brand-orange-ink hover:underline">
            Godzinach pracy
          </Link>
          .
        </p>
      )}
      <div className="flex flex-col gap-3">
        {pastDays.length > 0 && (
          <details className="group rounded-2xl border border-dashed border-zinc-300 p-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-zinc-500 marker:content-none">
              <span>Pokaż ostatnie 7 dni</span>
              <span className="group-open:hidden">▸</span>
              <span className="hidden group-open:inline">— zwiń ▾</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">{pastDays.map(renderDay)}</div>
          </details>
        )}
        {upcomingDays.map(renderDay)}
      </div>

      {requests && requests.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold text-zinc-900">Twoje prośby o zamianę</h2>
          {myAcceptedSwapsThisMonth >= SOFT_SWAP_LIMIT_PER_MONTH && (
            <p className="mb-3 text-xs text-amber-600">
              Uwaga: masz już {myAcceptedSwapsThisMonth} zaakceptowane zamiany w tym miesiącu — zalecany miękki limit to{" "}
              {SOFT_SWAP_LIMIT_PER_MONTH}.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {requests.map((r) => {
              const mine = shiftDetails.get(r.requester_shift_id);
              const theirs = shiftDetails.get(r.target_shift_id);
              const iAmTarget = r.target_employee_id === employee.id;
              const iAmRequester = r.requester_employee_id === employee.id;
              const bigDelta = r.hour_delta !== null && Math.abs(Number(r.hour_delta)) > 2;
              return (
                <li key={r.id} className="rounded-lg border border-zinc-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <ColorDot color={employeeById.get(r.requester_employee_id)?.color_hex ?? "#999"} />
                      <strong>{employeeById.get(r.requester_employee_id)?.name}</strong>
                      ({mine ? shiftLabel(mine.date, mine.start_time, mine.end_time) : "?"}) ↔
                      <ColorDot color={employeeById.get(r.target_employee_id ?? "")?.color_hex ?? "#999"} />
                      <strong>{employeeById.get(r.target_employee_id ?? "")?.name}</strong>
                      ({theirs ? shiftLabel(theirs.date, theirs.start_time, theirs.end_time) : "?"})
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        r.status === "pending"
                          ? "bg-amber-100 text-amber-700"
                          : r.status === "accepted"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-zinc-200 text-zinc-600"
                      }`}
                    >
                      {STATUS_LABELS[r.status] ?? r.status}
                    </span>
                  </div>
                  {bigDelta && (
                    <p className="mt-1 text-xs text-amber-600">
                      Uwaga: różnica godzin {Number(r.hour_delta) > 0 ? "+" : ""}
                      {r.hour_delta}h — większa niż zalecane ±2h.
                    </p>
                  )}
                  {r.status === "pending" && (
                    <div className="mt-2 flex gap-2">
                      {iAmTarget && (
                        <>
                          <form action={respondSwapRequest}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="decision" value="accept" />
                            <button type="submit" className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700">
                              Akceptuj
                            </button>
                          </form>
                          <form action={respondSwapRequest}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="decision" value="reject" />
                            <button type="submit" className={BTN_GHOST_DANGER}>
                              Odrzuć
                            </button>
                          </form>
                        </>
                      )}
                      {iAmRequester && (
                        <form action={cancelSwapRequest}>
                          <input type="hidden" name="id" value={r.id} />
                          <ConfirmButton confirmText="Anulować tę prośbę?" className={BTN_GHOST_DANGER}>
                            Anuluj
                          </ConfirmButton>
                        </form>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
