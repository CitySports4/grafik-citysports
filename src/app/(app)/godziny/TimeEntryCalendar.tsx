"use client";

import { useState } from "react";
import { DayTimeEntryEditor, type TimeEntryRow } from "./DayTimeEntryEditor";
import { addTimeEntry, updateTimeEntry, deleteTimeEntry } from "./actions";
import { WEEK_DISPLAY_ORDER, weekdayLabel } from "@/lib/weekdays";
import { timeToMinutes, hoursBetween } from "@/lib/time";

function todayKeyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type DayEntry = {
  dateKey: string;
  day: number;
  weekday: number;
  label: string;
  scheduled: string;
  scheduledRaw: { start_time: string; end_time: string }[];
  editable: boolean;
  entries: TimeEntryRow[];
};

// Widok kalendarza (siatka 7 kolumn, jak w Dyspozycyjności) zamiast płaskiej
// listy dni — od razu widać rozkład miesiąca, a kolor komórki mówi o
// statusie (zielony = wpisano, żółty = czeka na wpis, czerwony = okno
// edycji minęło bez wpisu) bez czytania każdej linijki osobno.
// Klik na dzień nie rozwija się W MIEJSCU (formularz z 3 polami + przyciski
// nie zmieściłby się w wąskiej kolumnie siatki) — pod spodem pokazuje się
// jeden, pełnej szerokości panel edycji dla wybranego dnia.
export function TimeEntryCalendar({ days, allowUnscheduled = false }: { days: DayEntry[]; allowUnscheduled?: boolean }) {
  const [selected, setSelected] = useState<string | null>(() => {
    const pending = days.find((d) => d.scheduledRaw.length > 0 && d.entries.length === 0 && d.editable);
    return pending?.dateKey ?? null;
  });

  const leadingBlanks = days.length > 0 ? (days[0].weekday + 6) % 7 : 0;
  const selectedDay = days.find((d) => d.dateKey === selected) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-2 hidden grid-cols-7 gap-1.5 text-center text-xs font-semibold uppercase text-zinc-500 sm:grid">
          {WEEK_DISPLAY_ORDER.map((weekday) => (
            <div key={weekday}>{weekdayLabel(weekday).slice(0, 3)}</div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-7 sm:gap-1.5">
          {Array.from({ length: leadingBlanks }).map((_, i) => (
            <div key={`blank-${i}`} className="hidden sm:block" />
          ))}
          {days.map((day) => (
            <DayCell
              key={day.dateKey}
              day={day}
              allowUnscheduled={allowUnscheduled}
              selected={day.dateKey === selected}
              onSelect={() => {
                setSelected(day.dateKey);
                requestAnimationFrame(() => document.getElementById("day-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> wpisano
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> czeka na wpis
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> brak wpisu — okno minęło
          </span>
        </div>
      </div>

      {selectedDay && (
        <div id="day-editor" className="scroll-mt-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
          <div className="mb-2">
            <div className="text-sm font-semibold capitalize text-zinc-900">{selectedDay.label}</div>
            {selectedDay.scheduled && <div className="text-xs text-zinc-500">Grafik: {selectedDay.scheduled}</div>}
          </div>
          {selectedDay.editable ? (
            <DayTimeEntryEditor
              dateKey={selectedDay.dateKey}
              initialEntries={selectedDay.entries}
              scheduled={selectedDay.scheduledRaw}
              allowUnscheduled={allowUnscheduled}
              addAction={addTimeEntry}
              updateAction={updateTimeEntry}
              deleteAction={deleteTimeEntry}
            />
          ) : selectedDay.entries.length > 0 ? (
            <div className="text-sm text-zinc-600">
              {[...selectedDay.entries]
                .sort((a, b) => timeToMinutes(a.actualStart) - timeToMinutes(b.actualStart))
                .map((e) => (
                  <div key={e.id}>
                    {e.actualStart}–{e.actualEnd}
                    {e.isRemote && <span className="text-sky-600"> · 🏠 zdalnie</span>}
                    {e.note && <span className="text-zinc-400"> · {e.note}</span>}
                  </div>
                ))}
              <div className="mt-1 font-semibold text-emerald-700">
                Razem:{" "}
                {Math.round(
                  selectedDay.entries.reduce((sum, e) => sum + (e.actualStart && e.actualEnd ? hoursBetween(e.actualStart, e.actualEnd) : 0), 0) *
                    100
                ) / 100}
                h
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-400">
            {selectedDay.dateKey > todayKeyLocal()
              ? "Zmiana jeszcze się nie odbyła — godziny wpiszesz po niej."
              : "Brak wpisu — okno edycji minęło."}
          </p>
          )}
        </div>
      )}
    </div>
  );
}

function DayCell({
  day,
  allowUnscheduled,
  selected,
  onSelect,
}: {
  day: DayEntry;
  allowUnscheduled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const hasSchedule = day.scheduledRaw.length > 0;
  const hasEntries = day.entries.length > 0;
  const isEmpty = !hasSchedule && !hasEntries;
  // Dzień bez zmiany i bez wpisu jest normalnie tylko tłem siatki (nic nie
  // ma tu robić) — ale kto ma zgodę na pracę zdalną, może wpisać godziny
  // dowolnego dnia, więc dla niego taki dzień musi zostać klikalny.
  const clickable = !isEmpty || (allowUnscheduled && day.editable);
  const entriesLabel = [...day.entries]
    .sort((a, b) => timeToMinutes(a.actualStart) - timeToMinutes(b.actualStart))
    .map((e) => `${e.actualStart}–${e.actualEnd}`)
    .join(", ");
  // Za mało miejsca w komórce na oznaczenie przy KAŻDYM wpisie osobno —
  // wystarczy jeden 🏠, jeśli którykolwiek wpis tego dnia był zdalny.
  const anyRemote = day.entries.some((e) => e.isRemote);
  // Suma godzin z wpisanych zmian tego dnia — osobna, zawsze widoczna linia
  // (nie obcinana razem z entriesLabel, który przy kilku wpisach i tak się
  // ucina), żeby pracownik od razu widział "ile mi dziś wyszło" bez liczenia
  // w głowie z godzin start/koniec.
  const dayHours =
    Math.round(
      day.entries.reduce((sum, e) => sum + (e.actualStart && e.actualEnd ? hoursBetween(e.actualStart, e.actualEnd) : 0), 0) * 100
    ) / 100;

  const isFuture = day.dateKey > todayKeyLocal();

  const boxClass = hasEntries
    ? "border-emerald-200 bg-emerald-50"
    : !hasSchedule
      ? "border-zinc-100 bg-zinc-50/60"
      : day.editable
        ? "border-amber-200 bg-amber-50"
        : isFuture
          ? "border-zinc-200 bg-white"
          : "border-red-200 bg-red-50";

  const content = (
    <>
      <div className="flex items-center justify-between gap-1">
        <span className={`font-semibold ${isEmpty ? "text-zinc-300" : "text-zinc-700"}`}>{day.day}</span>
        <span className="text-[11px] capitalize text-zinc-400 sm:hidden">{weekdayLabel(day.weekday)}</span>
      </div>
      {hasSchedule && <div className="mt-0.5 truncate text-[11px] text-zinc-500">{day.scheduled}</div>}
      {hasEntries ? (
        <>
          <div className="mt-0.5 truncate text-[11px] font-semibold text-emerald-700">
            ✓ {entriesLabel}
            {anyRemote && " 🏠"}
          </div>
          {dayHours > 0 && <div className="text-[11px] font-bold text-emerald-800">{dayHours}h</div>}
        </>
      ) : hasSchedule ? (
        <div className={`mt-0.5 text-[11px] font-semibold ${day.editable ? "text-amber-700" : isFuture ? "text-zinc-500" : "text-red-600"}`}>
          {day.editable ? "Wpisz godziny" : isFuture ? "Zaplanowane" : "Brak wpisu"}
        </div>
      ) : isEmpty && allowUnscheduled && day.editable ? (
        <div className="mt-0.5 text-[11px] font-semibold text-zinc-400">+ zdalnie</div>
      ) : null}
    </>
  );

  if (!clickable) {
    return <div className={`rounded-xl border p-2 text-left text-xs sm:min-h-[76px] sm:p-1.5 ${boxClass}`}>{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-xl border p-2 text-left text-xs transition-shadow sm:min-h-[76px] sm:p-1.5 ${boxClass} ${
        isEmpty ? "hover:bg-zinc-100" : ""
      } ${selected ? "ring-2 ring-brand-orange" : ""}`}
    >
      {content}
    </button>
  );
}
