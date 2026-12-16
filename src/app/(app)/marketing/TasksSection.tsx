import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase";
import { Card } from "@/components/Card";
import { ColorDot } from "@/components/ColorDot";
import { SubmitButton } from "@/components/SubmitButton";
import { ConfirmButton } from "@/components/ConfirmButton";
import { BTN_GHOST, BTN_GHOST_DANGER } from "@/components/button-styles";
import { toDateKey, mondayOfWeek } from "@/lib/schedule-month";
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  TASK_PRIORITY_LABELS,
  RECORDING_FORMAT_LABELS,
  PROJECT_TYPE_ICONS,
  groupByProject,
  type MarketingTaskStatus,
  type MarketingTaskPriority,
  type RecordingFormat,
  type ProjectType,
  isApprovalPending,
} from "@/lib/marketing";
import { updateTask, setTaskStatus, deleteTask, setTaskArchived } from "./actions";
import { PublishConfirm } from "./PublishConfirm";
import { AddTaskForm } from "./AddTaskForm";
import { ASSIGNEE_ALL as ALL, ASSIGNEE_UNASSIGNED as UNASSIGNED } from "@/lib/task-calendar";

const INPUT_SM = "rounded-lg border-[1.5px] border-zinc-300 px-2 py-1 text-xs";

type Task = {
  id: string;
  title: string;
  description: string;
  status: MarketingTaskStatus;
  priority: MarketingTaskPriority;
  due_date: string | null;
  due_kind: "do" | "w_dniu";
  kind: string | null;
  assignee_employee_id: string | null;
  archived: boolean;
  content_id: string | null;
  project: string;
  project_id: string | null;
  recording_format: RecordingFormat | null;
  recording_look_for: string;
  recording_mood: string;
};

type Assignee = { id: string; name: string; color_hex: string };
type Project = { id: string; name: string; color: string; type: ProjectType };

const PRIORITY_BADGE: Record<MarketingTaskPriority, string> = {
  low: "bg-zinc-100 text-zinc-500",
  normal: "bg-blue-50 text-brand-navy",
  high: "bg-red-50 text-red-700",
};

// Kolejność priorytetów w obrębie jednej kolumny statusu — bez tego 21
// zadań w "Do zrobienia" to płaska ściana posortowana tylko po terminie,
// gdzie pilne "Wysoki" ginie między niskopriorytetowymi. Termin wciąż
// decyduje przy remisie (patrz zapytanie niżej — sortowanie po due_date jest
// już zrobione w bazie, tu tylko przestawiamy priorytet NA WIERZCH, zachowując
// względną kolejność dat w obrębie tego samego priorytetu — Array.sort jest
// stabilny).
// Termin zadania: duża data + względny opis + ton kolorystyczny (patrz kanban).
const WEEKDAYS_PL = ["niedz", "pon", "wt", "śr", "czw", "pt", "sob"];
type DueTone = "overdue" | "today" | "soon" | "week" | "later";
const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "bg-red-50 text-red-700",
  today: "bg-orange-50 text-orange-700",
  soon: "bg-amber-50 text-amber-700",
  week: "bg-yellow-50 text-yellow-800",
  later: "bg-zinc-100 text-zinc-600",
};
function dayDiff(dueKey: string, todayKey: string): number {
  return Math.round((new Date(dueKey + "T00:00:00").getTime() - new Date(todayKey + "T00:00:00").getTime()) / 86400000);
}
function describeDue(dueKey: string, todayKey: string, weekSundayKey: string) {
  const d = new Date(dueKey + "T00:00:00");
  const big = `${WEEKDAYS_PL[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  const diff = dayDiff(dueKey, todayKey);
  let rel: string;
  let tone: DueTone;
  if (diff < 0) {
    rel = `spóźnione ${-diff} ${-diff === 1 ? "dzień" : "dni"}`;
    tone = "overdue";
  } else if (diff === 0) {
    rel = "dziś";
    tone = "today";
  } else if (diff === 1) {
    rel = "jutro";
    tone = "soon";
  } else {
    rel = `za ${diff} dni`;
    tone = dueKey <= weekSundayKey ? "week" : "later";
  }
  return { big, rel, tone };
}

// Sekcje w kolumnie: po terminie, dziś, jutro, ten tydzień, przyszły tydzień,
// później (zwinięte), bez terminu.
type WhenBucket = "overdue" | "today" | "tomorrow" | "thisWeek" | "nextWeek" | "later" | "noDue";
const WHEN_LABEL: Record<WhenBucket, string> = {
  overdue: "Po terminie",
  today: "Dziś",
  tomorrow: "Jutro",
  thisWeek: "Ten tydzień",
  nextWeek: "Przyszły tydzień",
  later: "Później",
  noDue: "Bez terminu",
};
const WHEN_ORDER: WhenBucket[] = ["overdue", "today", "tomorrow", "thisWeek", "nextWeek", "later", "noDue"];
function whenBucket(dueKey: string | null, todayKey: string, weekSundayKey: string, nextSundayKey: string): WhenBucket {
  if (!dueKey) return "noDue";
  const diff = dayDiff(dueKey, todayKey);
  if (diff < 0) return "overdue";
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (dueKey <= weekSundayKey) return "thisWeek";
  if (dueKey <= nextSundayKey) return "nextWeek";
  return "later";
}

const PRIORITY_RANK: Record<MarketingTaskPriority, number> = { high: 0, normal: 1, low: 2 };

// Sentinele ASSIGNEE_ALL/ASSIGNEE_UNASSIGNED (importowane jako ALL/UNASSIGNED
// powyżej) żyją teraz w lib/task-calendar.ts — współdzielone z widokami
// Dzień/Tydzień/Miesiąc, które mają ten sam filtr po osobie, domyślnie
// zawężony do zalogowanej osoby ("jak Oliwia się loguje, widzi najpierw
// swoje zadania, nie przeszkadzają jej cudze" — dotyczy teraz WSZYSTKICH
// czterech trybów Zadań, nie tylko Kanbanu).

// Sentinel dla jawnego "pełny widok" w URL (?widok=pelny) — od audytu UX
// (F1) domyślny widok (brak parametru widok w ogóle) to teraz "Mój
// tydzień", nie cały, gęsty widok statusów. Każdy filtr poza samym "Mój
// tydzień" (Moje zadania/Wszyscy/konkretna osoba/Nieprzypisane) przełącza z
// powrotem na pełny widok, bo "Mój tydzień" z definicji jest zawsze "moje".
const FULL_VIEW = "pelny";

// Ile dni do przodu liczy się jako "bieżący i następny tydzień" — domyślny,
// zawężony widok (patrz feedback z użycia: "Wszyscy (41)" na co dzień to za
// dużo, trzeba było scrollować obok zaległych i kolumny "W trakcie" żeby
// cokolwiek znaleźć). Zaległe (due_date < dziś) liczą się zawsze, niezależnie
// od zakresu — to one najbardziej potrzebują uwagi.
const UPCOMING_DAYS = 14;

export async function TasksSection({
  currentEmployeeId,
  assigneeFilter,
  showAll,
  view,
  overdueOnly,
  isAdmin = false,
}: {
  currentEmployeeId: string;
  assigneeFilter?: string;
  // ?zakres=wszystkie — bez tego domyślny widok pokazuje tylko zaległe +
  // najbliższe UPCOMING_DAYS dni + zadania bez terminu.
  showAll?: boolean;
  // ?widok=pelny — patrz FULL_VIEW. Domyślnie (brak parametru, albo stare
  // ?widok=tydzien z zakładek sprzed audytu UX) pokazuje się "Mój tydzień".
  view?: string;
  overdueOnly?: boolean;
  isAdmin?: boolean;
}) {
  const supabase = createServerSupabaseClient();
  const todayDate = new Date();
  const today = toDateKey(todayDate);
  const horizonDate = new Date(todayDate);
  horizonDate.setDate(horizonDate.getDate() + UPCOMING_DAYS);
  const horizon = toDateKey(horizonDate);
  const weekMonday = mondayOfWeek(today);
  const weekSunday = toDateKey(new Date(new Date(weekMonday + "T00:00:00").getTime() + 6 * 86400000));
  const [{ data: tasksRaw }, { data: assigneesRaw }, { data: projectsRaw }, { data: weekContentRaw }] = await Promise.all([
    supabase
      .from("marketing_task")
      .select(
        "id, title, description, status, priority, due_date, due_kind, kind, assignee_employee_id, archived, content_id, project, project_id, recording_format, recording_look_for, recording_mood"
      )
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    // "content_creator" dołożony obok "marketing" (Sprint A) — Oliwia ma
    // teraz tę rolę zamiast marketing, ale zespół wciąż musi móc przypisać
    // jej zadanie z tego widoku.
    supabase
      .from("employee")
      .select("id, name, color_hex, employee_role!inner(role)")
      .eq("active", true)
      .in("employee_role.role", ["marketing", "content_creator"])
      .order("name"),
    // Wszystkie typy projektu naraz (migracja 0075 — dawny podział na
    // /projekty "eventowe" i /marketing/projekty "marketingowe" to teraz
    // jedna lista pod "Wydarzenia i kampanie" w tej samej zakładce), dropdown
    // w Edytuj MUSI dołożyć też projekt już zapisanego zadania, nawet jeśli
    // go zarchiwizowano — patrz renderTask niżej.
    supabase.from("marketing_project").select("id, name, color, type, is_active"),
    // Pasek tygodnia nie zależy od zadań — idzie równolegle, nie jako dodatkowy
    // przystanek po ich pobraniu.
    supabase
      .from("marketing_content")
      .select("id, format, platform, status, needs_review, approved, scheduled_date")
      .eq("platform", "facebook_instagram")
      .gte("scheduled_date", weekMonday)
      .lte("scheduled_date", weekSunday),
  ]);

  const allProjectsRaw = (projectsRaw ?? []) as (Project & { is_active: boolean })[];
  const activeProjects = allProjectsRaw.filter((p) => p.is_active);
  const projectColorByName = new Map(allProjectsRaw.map((p) => [p.name, p.color]));
  const allTasksRaw = (tasksRaw ?? []) as Task[];
  const assignees = (assigneesRaw ?? []) as Assignee[];
  const assigneeById = new Map(assignees.map((a) => [a.id, a]));

  // Pasek rytmu tygodnia (pn–nd): czy są wpisy rolka / post / story, ile czeka
  // na akceptację, ile zadań jest po terminie.
  const weekContent = (weekContentRaw ?? []) as { id: string; format: string; platform: string; status: string; needs_review: boolean; approved: boolean; scheduled_date: string }[];
  const hasWeekFormat = (...formats: string[]) => weekContent.some((c) => formats.includes(c.format) && c.status !== "pomysl");
  const weekAwaiting = weekContent.filter((c) => isApprovalPending(c, today)).length;
  // Wpisy z zadaniem publikacji, które czekają na akceptację (do potwierdzenia przez administratora).
  const publishContentIds = Array.from(new Set(allTasksRaw.filter((t) => t.content_id && (t.kind === "opublikowac" || t.kind === "nagrac_opublikowac")).map((t) => t.content_id as string)));
  const pendingPublishIds = new Set<string>();
  if (isAdmin && publishContentIds.length > 0) {
    const { data: pubContent } = await supabase
      .from("marketing_content")
      .select("id, needs_review, approved, reviewed_at, scheduled_date")
      .in("id", publishContentIds);
    for (const c of pubContent ?? []) {
      const needsChanges = c.needs_review && !c.approved && !!c.reviewed_at;
      if (!needsChanges && isApprovalPending(c, today)) pendingPublishIds.add(c.id as string);
    }
  }
  // Dopasowanie po imieniu, nie na sztywno wpisany UUID (patrz Sprint D, D1)
  // — jeśli nikt o tym dokładnie imieniu nie ma roli marketing, pola
  // nagraniowe po prostu zostają dostępne tylko przez ręczny toggle.
  const recordingAssigneeId = assignees.find((a) => a.name.split(" ")[0] === "Oliwia")?.id;

  const allTasks = allTasksRaw.filter((t) => !t.archived);
  const archivedTasks = allTasksRaw.filter((t) => t.archived);

  // Brak parametru w URL = "moje" (currentEmployeeId), nie "wszyscy" — patrz
  // komentarz przy ALL. effectiveFilter jest tym, co faktycznie podświetla
  // się jako aktywny chip i co filtruje listę.
  const effectiveFilter = assigneeFilter ?? currentEmployeeId;
  const byAssignee =
    effectiveFilter === ALL
      ? allTasks
      : effectiveFilter === UNASSIGNED
        ? allTasks.filter((t) => !t.assignee_employee_id)
        : allTasks.filter((t) => t.assignee_employee_id === effectiveFilter);

  const inScope = (t: Task) => !t.due_date || t.due_date <= horizon;
  const tasks = overdueOnly
    ? byAssignee.filter((t) => t.status !== "done" && t.due_date !== null && t.due_date < today)
    : showAll ? byAssignee : byAssignee.filter(inScope);
  const hiddenByScopeCount = showAll ? 0 : byAssignee.filter((t) => !inScope(t)).length;

  const byStatus: Record<MarketingTaskStatus, Task[]> = { todo: [], in_progress: [], done: [] };
  for (const t of tasks) byStatus[t.status].push(t);
  for (const status of TASK_STATUS_ORDER) {
    byStatus[status].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  }

  const overdueCountAll = allTasks.filter((t) => t.status !== "done" && t.due_date !== null && t.due_date < today).length;
  const overdueCount = byAssignee.filter((t) => t.status !== "done" && t.due_date !== null && t.due_date < today).length;

  // "Mój tydzień" — zadania przypisane do mnie z terminem w bieżącym
  // tygodniu (poniedziałek–niedziela), NIEZALEŻNIE od projektu i statusu —
  // liczy się od allTasks (wszystkie nieprzypisane, bez filtra osoby/zakresu
  // z góry strony), bo to osobny, zawsze-"moje" widok.
  const myWeekTasks = allTasks
    .filter((t) => t.assignee_employee_id === currentEmployeeId && t.due_date !== null && t.due_date >= weekMonday && t.due_date <= weekSunday)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : a.due_date! > b.due_date! ? 1 : PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]));

  // "Mój tydzień" jest teraz domyślny (F1, audyt UX) — ale z definicji nie
  // pokazuje zadań BEZ terminu, więc ktoś, kto akurat ma takie zadania (patrz
  // F4 — to się zdarzało, zanim termin stał się domyślnie widoczny w
  // formularzu), inaczej by ich nie zobaczył wcale, dopóki by się nie
  // domyślił kliknąć "Moje zadania". Licznik + link w widoku tygodnia temu
  // zapobiega.
  const myNoDueDateCount = allTasks.filter((t) => t.assignee_employee_id === currentEmployeeId && t.due_date === null).length;
  const isWeekView = view === "moj-tydzien";


  function renderTask(t: Task) {
    const assignee = t.assignee_employee_id ? assigneeById.get(t.assignee_employee_id) : null;
    const published = t.status === "done";
    const overdue = !published && t.due_date !== null && t.due_date < today;
    const confirmMsg = isAdmin && t.content_id && pendingPublishIds.has(t.content_id) && (t.kind === "opublikowac" || t.kind === "nagrac_opublikowac")
      ? "Krzysztof jeszcze nie zatwierdził. Opublikować mimo to?"
      : null;

    return (
      <div key={t.id} className={`rounded-xl border p-3 ${overdue ? "border-red-200 bg-red-50" : "border-zinc-200 bg-white"}`}>
        <div className="flex items-start gap-2.5">
          {/* Checkbox jednym kliknięciem — skrót do "w pełni gotowe": klik
              zaznacza od razu jako opublikowane (pomijając pośredni etap
              "Gotowe"), klik na już opublikowanym cofa na "Do zrobienia".
              Kto chce zaznaczyć pośredni etap ("Gotowe, czeka na
              publikację") bez razu przechodzić do opublikowane, używa
              przycisków niżej. */}
          <PublishConfirm action={setTaskStatus} confirmMessage={confirmMsg} className="pt-0.5">
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="status" value={published ? "todo" : "done"} />
            <button
              type="submit"
              aria-label={published ? "Cofnij na Do zrobienia" : "Oznacz jako zrobione"}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                published ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 hover:border-emerald-500"
              }`}
            >
              {published && "✓"}
            </button>
          </PublishConfirm>

          <div className="min-w-0 flex-1">
            <p className={`font-semibold ${published ? "text-zinc-500 line-through" : "text-zinc-900"}`}>{t.title}</p>
            {t.description && <p className={`mt-0.5 whitespace-pre-wrap text-sm ${published ? "text-zinc-500" : "text-zinc-600"}`}>{t.description}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              {/* To zadanie nie jest osobnym bytem — powstało automatycznie z
                  wpisu w kalendarzu treści (patrz createLinkedTaskIfNeeded w
                  actions.ts), żeby ktoś przypisany dostał przypomnienie "to do
                  zrobienia". Bez tej plakietki wyglądało jak zdublowana,
                  przypadkowa kopia tego samego posta (patrz feedback z
                  użycia) — link prowadzi od razu do tego miesiąca kalendarza. */}
              {t.content_id && t.due_date && (
                <Link
                  href={`/marketing?tab=kalendarz&year=${t.due_date.slice(0, 4)}&month=${Number(t.due_date.slice(5, 7))}`}
                  className="rounded-full bg-sky-50 px-2 py-0.5 font-bold text-sky-700 hover:bg-sky-100"
                >
                  📅 Treść z kalendarza
                </Link>
              )}
              <span className={`rounded-full px-2 py-0.5 font-bold ${PRIORITY_BADGE[t.priority]}`}>{TASK_PRIORITY_LABELS[t.priority]}</span>
              {t.project && (
                <span
                  className="rounded-full px-2 py-0.5 font-bold"
                  style={{ backgroundColor: `${projectColorByName.get(t.project) ?? "#7c3aed"}1a`, color: `color-mix(in srgb, ${projectColorByName.get(t.project) ?? "#7c3aed"} 75%, #000)` }}
                >
                  {t.project}
                </span>
              )}
              {(t.recording_format || t.recording_look_for || t.recording_mood) && (
                <span className="rounded-full bg-pink-50 px-2 py-0.5 font-bold text-pink-700" title="Zadanie nagraniowe">
                  🎥 {t.recording_format ? RECORDING_FORMAT_LABELS[t.recording_format] : "nagranie"}
                </span>
              )}
              {assignee && (
                <span className="flex items-center gap-1 text-zinc-500">
                  <ColorDot color={assignee.color_hex} />
                  {assignee.name}
                </span>
              )}
              {t.due_date && (() => {
                const due = describeDue(t.due_date, today, weekSunday);
                return (
                  <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-bold ${DUE_TONE_CLASS[due.tone]}`}>
                    {t.due_kind === "w_dniu" ? "📅 w " : "⏳ do "}{due.big}
                    <span className="text-xs font-semibold">· {due.rel}</span>
                  </span>
                );
              })()}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {t.status === "todo" && (
                <form action={setTaskStatus}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="status" value="in_progress" />
                  <button type="submit" className={`${BTN_GHOST} inline-flex min-h-11 items-center`}>
                    ▶ Rozpocznij
                  </button>
                </form>
              )}
              {t.status === "in_progress" && (
                <>
                  <form action={setTaskStatus}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="status" value="todo" />
                    <button type="submit" className={`${BTN_GHOST} inline-flex min-h-11 items-center`}>
                      ↺ Cofnij
                    </button>
                  </form>
                  <PublishConfirm action={setTaskStatus} confirmMessage={confirmMsg}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="status" value="done" />
                    <button type="submit" className={`${BTN_GHOST} inline-flex min-h-11 items-center`}>
                      ✅ Zrobione
                    </button>
                  </PublishConfirm>
                </>
              )}
              {published && (
                <form action={setTaskStatus}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="status" value="todo" />
                  <button type="submit" className={`${BTN_GHOST} inline-flex min-h-11 items-center`}>
                    ↺ Cofnij
                  </button>
                </form>
              )}
              <details className="inline-block">
                <summary className={`${BTN_GHOST} inline-flex min-h-11 items-center cursor-pointer [&::-webkit-details-marker]:hidden`}>Edytuj</summary>
                <form action={updateTask} className="mt-2 flex flex-col gap-2 rounded-xl bg-zinc-50 p-3">
                  <input type="hidden" name="id" value={t.id} />
                  <input name="title" defaultValue={t.title} required className={INPUT_SM} placeholder="Tytuł" />
                  <textarea name="description" defaultValue={t.description} rows={2} className={INPUT_SM} placeholder="Opis" />
                  <div className="flex flex-wrap gap-2">
                    <select name="assignee_employee_id" defaultValue={t.assignee_employee_id ?? ""} className={INPUT_SM}>
                      <option value="">— nieprzypisane —</option>
                      {assignees.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <select name="priority" defaultValue={t.priority} className={INPUT_SM}>
                      {(Object.entries(TASK_PRIORITY_LABELS) as [MarketingTaskPriority, string][]).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <input type="date" name="due_date" defaultValue={t.due_date ?? ""} className={INPUT_SM} />
                    <select name="due_kind" defaultValue={t.due_kind} className={INPUT_SM}>
                      <option value="do">do dnia</option>
                      <option value="w_dniu">w dniu</option>
                    </select>
                    <select name="project_id" defaultValue={t.project_id ?? ""} className={INPUT_SM}>
                      <option value="">— bez projektu —</option>
                      {/* Projekt zadania mógł zostać zarchiwizowany od ostatniej
                          edycji — dokładamy go jako dodatkową opcję, żeby select
                          nie gubił cicho wartości. */}
                      {t.project_id && !activeProjects.some((p) => p.id === t.project_id) && (
                        <option value={t.project_id}>{t.project} (zarchiwizowany)</option>
                      )}
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {PROJECT_TYPE_ICONS[p.type]} {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Pola nagraniowe (Sprint D, D1) — domyślnie otwarte, gdy
                      zadanie już ma jakieś wypełnione, albo gdy przypisana
                      osoba to Oliwia; inaczej zwinięte, bo to rzadki
                      przypadek przy edycji istniejącego zadania (bez
                      interaktywnego śledzenia assignee na żywo, w
                      przeciwieństwie do AddTaskForm — przy edycji assignee
                      jest już znany). */}
                  <details open={!!(t.recording_format || t.recording_look_for || t.recording_mood) || t.assignee_employee_id === recordingAssigneeId}>
                    <summary className="cursor-pointer text-xs font-semibold text-zinc-500 marker:content-none">🎥 Pola nagraniowe (opcjonalne) ▾</summary>
                    <div className="mt-2 flex flex-col gap-2">
                      <select name="recording_format" defaultValue={t.recording_format ?? ""} className={INPUT_SM}>
                        <option value="">— format —</option>
                        {(Object.entries(RECORDING_FORMAT_LABELS) as [RecordingFormat, string][]).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                      <textarea
                        name="recording_look_for"
                        defaultValue={t.recording_look_for}
                        rows={2}
                        placeholder="Czego szukać (np. spokojne momenty, skupienie, uśmiech po ćwiczeniu)"
                        className={INPUT_SM}
                      />
                      <textarea
                        name="recording_mood"
                        defaultValue={t.recording_mood}
                        rows={2}
                        placeholder="Przekaz / nastrój (np. tu możesz się zatrzymać i odetchnąć)"
                        className={INPUT_SM}
                      />
                    </div>
                  </details>
                  <div className="flex items-center gap-2">
                    <SubmitButton className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-zinc-900 disabled:opacity-50">
                      Zapisz
                    </SubmitButton>
                    <ConfirmButton formAction={deleteTask} confirmText={`Usunąć zadanie "${t.title}"?`} className={BTN_GHOST_DANGER}>
                      Usuń
                    </ConfirmButton>
                  </div>
                </form>
              </details>
              {/* Archiwizacja — chowa zadanie z widoku bez usuwania (patrz
                  feedback z użycia: stare, historyczne zadania straszyły na
                  stałe czerwonym "zaległe"). Osobny przycisk od "Usuń", bo to
                  odwracalne i nie traci danych. */}
              <form action={setTaskArchived}>
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="archived" value={String(!t.archived)} />
                <button type="submit" className={`${BTN_GHOST} inline-flex min-h-11 items-center`}>
                  {t.archived ? "↩ Przywróć" : "🗄 Archiwizuj"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Grupowanie po projekcie wewnątrz każdej kolumny statusu (patrz
  // groupByProject w lib/marketing.ts) — bez nagłówka grupy, gdy wszystko i
  // tak ląduje w jednej grupie (np. nikt jeszcze nie przypisał projektów),
  // żeby nie pokazywać pustego "Bez projektu" nad każdą listą.
  function renderByWhen(list: Task[]) {
    const nextSunday = toDateKey(new Date(new Date(weekSunday + "T00:00:00").getTime() + 7 * 86400000));
    const buckets: Record<WhenBucket, Task[]> = { overdue: [], today: [], tomorrow: [], thisWeek: [], nextWeek: [], later: [], noDue: [] };
    for (const t of list) buckets[whenBucket(t.due_date, today, weekSunday, nextSunday)].push(t);
    return (
      <div className="flex flex-col gap-4">
        {WHEN_ORDER.map((b) => {
          const items = buckets[b];
          if (items.length === 0) return null;
          if (b === "later") {
            return (
              <details key={b}>
                <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-zinc-500 marker:content-none">
                  {WHEN_LABEL[b]} ({items.length}) ▾
                </summary>
                <div className="mt-2">{renderTaskList(items)}</div>
              </details>
            );
          }
          return (
            <div key={b}>
              <p className={`mb-1.5 text-xs font-bold uppercase tracking-wide ${b === "overdue" ? "text-red-600" : "text-zinc-500"}`}>
                {WHEN_LABEL[b]} ({items.length})
              </p>
              {renderTaskList(items)}
            </div>
          );
        })}
      </div>
    );
  }

  function renderTaskList(list: Task[]) {
    const groups = groupByProject(list, (t) => t.project);
    if (groups.length <= 1) {
      return <div className="flex flex-col gap-2">{list.map(renderTask)}</div>;
    }
    return (
      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <div key={g.project}>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-zinc-500">
              {g.label} <span className="normal-case">({g.items.length})</span>
            </p>
            <div className="flex flex-col gap-2">{g.items.map(renderTask)}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        {/* Szybkie dodawanie — sam tytuł wystarczy, Enter/przycisk od razu
            tworzy zadanie. Resztę (priorytet, osoba, termin, pola
            nagraniowe) da się uzupełnić później przez "Edytuj", albo od
            razu w rozwiniętych "Więcej opcji" poniżej. */}
        <AddTaskForm currentEmployeeId={currentEmployeeId} assignees={assignees} activeProjects={activeProjects} recordingAssigneeId={recordingAssigneeId} />
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {isWeekView ? (
          <Link href="/marketing?tab=zadania" className="font-semibold text-brand-blue hover:underline">← Wszystkie zadania (kanban)</Link>
        ) : (
          <Link href="/marketing?tab=zadania&widok=moj-tydzien" className="font-semibold text-brand-blue hover:underline">Tylko moje, ten tydzień →</Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-600">
        <span>Rolka {hasWeekFormat("rolka") ? "✓" : "–"}</span>
        <span>Post {hasWeekFormat("post", "karuzela") ? "✓" : "–"}</span>
        <span>Story {hasWeekFormat("story") ? "✓" : "–"}</span>
        <Link href="/marketing?tab=kalendarz" className="hover:underline">czeka na akceptację: {weekAwaiting}</Link>
        <Link href="/marketing?tab=zadania&filtr=po_terminie" className={`hover:underline ${overdueCountAll > 0 ? "text-red-600" : ""}`}>
          po terminie: {overdueCountAll}
        </Link>
      </div>

      <>
          {/* Filtr po osobie — domyślnie (bez parametru w URL) zawężony do
          zalogowanej osoby: "jak Oliwia się loguje, widzi najpierw swoje
          zadania, nie przeszkadzają jej cudze" — patrz ALL/effectiveFilter
          wyżej. Linki, nie przyciski JS (ten sam wzorzec co
          prevLink/nextLink w kalendarzu treści) — stan filtra żyje w URL,
          więc działa bez JS i da się wysłać komuś link "zobacz zadania
          Oliwii". Dokładamy &zakres, gdy user jest w widoku "wszystkie",
          żeby przełączenie osoby nie resetowało go po cichu z powrotem na
          zawężony. */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* "Mój tydzień" — od audytu UX (F1) domyślny widok (patrz
            isWeekView). Każdy INNY chip dokłada &widok=pelny, żeby
            przełączenie filtra wyszło z widoku tygodnia do pełnego —
            inaczej kliknięcie "Wszyscy" czy innej osoby nie dawałoby
            żadnego efektu (tydzień z definicji pokazuje tylko moje). */}
        <Link
          href="/marketing?tab=zadania"
          className={`inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold ${isWeekView ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 hover:bg-violet-100"}`}
        >
          📅 Mój tydzień ({myWeekTasks.length})
        </Link>
        {(() => {
          const myCount = allTasks.filter((t) => t.assignee_employee_id === currentEmployeeId).length;
          return (
            <Link
              href={`/marketing?tab=zadania&widok=${FULL_VIEW}${showAll ? "&zakres=wszystkie" : ""}`}
              className={`inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold ${!isWeekView && effectiveFilter === currentEmployeeId ? "bg-brand-orange-cta text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
            >
              Moje zadania ({myCount})
            </Link>
          );
        })()}
        <Link
          href={`/marketing?tab=zadania&widok=${FULL_VIEW}&osoba=${ALL}${showAll ? "&zakres=wszystkie" : ""}`}
          className={`inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold ${!isWeekView && effectiveFilter === ALL ? "bg-zinc-800 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
        >
          Wszyscy ({allTasks.length})
        </Link>
        {assignees
          .filter((a) => a.id !== currentEmployeeId)
          .map((a) => {
            const count = allTasks.filter((t) => t.assignee_employee_id === a.id).length;
            return (
              <Link
                key={a.id}
                href={`/marketing?tab=zadania&widok=${FULL_VIEW}&osoba=${a.id}${showAll ? "&zakres=wszystkie" : ""}`}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  !isWeekView && effectiveFilter === a.id ? "bg-zinc-800 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                <ColorDot color={a.color_hex} />
                {a.name} ({count})
              </Link>
            );
          })}
        {(() => {
          const unassignedCount = allTasks.filter((t) => !t.assignee_employee_id).length;
          return unassignedCount > 0 ? (
            <Link
              href={`/marketing?tab=zadania&widok=${FULL_VIEW}&osoba=${UNASSIGNED}${showAll ? "&zakres=wszystkie" : ""}`}
              className={`inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold ${
                !isWeekView && effectiveFilter === UNASSIGNED ? "bg-zinc-800 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              Nieprzypisane ({unassignedCount})
            </Link>
          ) : null;
        })()}
      </div>

      {isWeekView ? (
        <Card>
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-zinc-900">
            📅 Mój tydzień
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-500">{myWeekTasks.length}</span>
          </h2>
          <p className="mb-3 text-xs text-zinc-500">
            {new Date(weekMonday + "T00:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} –{" "}
            {new Date(weekSunday + "T00:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} — Twoje zadania z terminem w tym tygodniu,
            niezależnie od projektu.
          </p>
          {myWeekTasks.length === 0 ? (
            <p className="text-sm text-zinc-500">Brak Twoich zadań z terminem w tym tygodniu.</p>
          ) : (
            <div className="flex flex-col gap-2">{myWeekTasks.map(renderTask)}</div>
          )}
          {/* Mitygacja ryzyka z audytu UX: "Mój tydzień" z definicji nie
              pokazuje zadań bez terminu — bez tej wskazówki łatwo by umknęły
              na stałe, dopóki ktoś by się nie domyślił kliknąć "Moje
              zadania". */}
          {myNoDueDateCount > 0 && (
            <Link
              href={`/marketing?tab=zadania&widok=${FULL_VIEW}`}
              className="mt-3 block rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100"
            >
              + masz jeszcze {myNoDueDateCount} {myNoDueDateCount === 1 ? "zadanie bez terminu" : "zadań bez terminu"} — nie pokazuje ich ten widok, zobacz
              „Moje zadania” →
            </Link>
          )}
        </Card>
      ) : (
        <>
          {overdueCount > 0 && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">
              ⚠ {overdueCount} {overdueCount === 1 ? "zaległe zadanie" : "zaległych zadań"} — termin już minął.
            </p>
          )}

          {/* Domyślnie pokazujemy tylko zaległe + najbliższe UPCOMING_DAYS dni +
              zadania bez terminu — reszta jest tu, jeden klik dalej, nie
              usunięta. Bez tego "Wszyscy" na co dzień to ściana zadań z całego
              roku naraz (patrz feedback z użycia). */}
          {!showAll && hiddenByScopeCount > 0 && (
            <Link
              href={`/marketing?tab=zadania&widok=${FULL_VIEW}${assigneeFilter ? `&osoba=${assigneeFilter}` : ""}&zakres=wszystkie`}
              className="rounded-xl bg-zinc-50 px-3 py-2 text-sm font-semibold text-zinc-500 hover:bg-zinc-100"
            >
              Pokazuję zaległe + najbliższe {UPCOMING_DAYS} dni. Ukryto {hiddenByScopeCount} {hiddenByScopeCount === 1 ? "dalsze zadanie" : "dalszych zadań"} — pokaż wszystkie →
            </Link>
          )}
          {showAll && (
            <Link
              href={`/marketing?tab=zadania&widok=${FULL_VIEW}${assigneeFilter ? `&osoba=${assigneeFilter}` : ""}`}
              className="self-start rounded-xl bg-zinc-50 px-3 py-2 text-sm font-semibold text-zinc-500 hover:bg-zinc-100"
            >
              ← Pokazujesz wszystkie zadania — zawęź do zaległych + najbliższych {UPCOMING_DAYS} dni
            </Link>
          )}

          {TASK_STATUS_ORDER.filter((status) => status !== "done").map((status) => {
            const list = byStatus[status];
            return (
              <Card key={status}>
                <h2 className="mb-3 flex items-center gap-2 font-semibold text-zinc-900">
                  {TASK_STATUS_LABELS[status]}
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-500">{list.length}</span>
                </h2>
                {list.length === 0 ? <p className="text-sm text-zinc-500">Brak zadań.</p> : renderByWhen(list)}
              </Card>
            );
          })}

          {/* Zrobione: zwinięta lista "Wykonane" — nie zaśmieca kanbanu. */}
          <details className="rounded-2xl border border-zinc-200 bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold text-zinc-700 marker:content-none">
              ✅ Wykonane ({byStatus.done.length}) ▾
            </summary>
            <div className="mt-3">
              {byStatus.done.length === 0 ? <p className="text-sm text-zinc-500">Brak wykonanych zadań.</p> : renderTaskList(byStatus.done)}
            </div>
          </details>

          {archivedTasks.length > 0 && (
            <details className="rounded-2xl border border-dashed border-zinc-300 p-3">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-zinc-500 marker:content-none">
                <span>Pokaż zarchiwizowane ({archivedTasks.length})</span>
              </summary>
              <div className="mt-3 flex flex-col gap-2">{archivedTasks.map(renderTask)}</div>
            </details>
          )}
        </>
      )}
      </>
    </div>
  );
}
