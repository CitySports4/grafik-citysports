"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase";
import { requireEmployee, canAccessMarketing, isContentCreator } from "@/lib/session";
import { dbErrorMessage } from "@/lib/db-error";
import { toDateKey } from "@/lib/schedule-month";
import { isApprovalPending, contentTaskPlan, addDaysKey, type ProjectType } from "@/lib/marketing";
import { extractMarketingImport } from "@/lib/marketing-import";

// Bramka wspólna dla wszystkich akcji tego modułu — rola marketing albo
// admin (patrz canAccessMarketing), ta sama reguła co przy wejściu na samą
// stronę /marketing.
async function requireMarketingAccess() {
  const employee = await requireEmployee();
  if (!canAccessMarketing(employee)) {
    throw new Error("Brak uprawnień — ta sekcja jest dostępna tylko dla roli Marketing.");
  }
  return employee;
}

function revalidateMarketing() {
  revalidatePath("/marketing");
  // "layout" ogarnia całe poddrzewo /marketing/wydarzenia, łącznie z
  // dynamicznym /marketing/wydarzenia/[id] (tablica projektu) — bez tego
  // odhaczenie zadania na tamtej stronie zapisałoby się w bazie, ale UI
  // zostałby nieodświeżony do ręcznego przeładowania.
  revalidatePath("/marketing/wydarzenia", "layout");
}

// ---------- Projekty ----------

export type MarketingProjectOption = { id: string; name: string; color: string; type: ProjectType };

// Czytane przez useMarketingProjects() (hook, komponenty kliencie) — Server
// Action zamiast bezpośredniego zapytania do Supabase z przeglądarki: w tej
// bazie NIE MA RLS na większości tabel (autoryzacja jest wyłącznie na
// poziomie appki, patrz requireMarketingAccess; marketing_project/content/task
// mają już RLS od migracji 0075, ale to tylko domyka dostęp dla anon — appka
// i tak zawsze używa service_role, który RLS omija). Server Action trzyma
// zapytanie po stronie serwera, za tą samą bramką co reszta modułu, a dla
// przeglądarki wygląda jak zwykłe wywołanie funkcji.
//
// Wszystkie typy projektu naraz (migracja 0075 — dawny podział na /projekty
// "eventowe" i /marketing/projekty "marketingowe" to teraz jedna lista pod
// "Wydarzenia i kampanie"), żeby dropdown projektu w zadaniu/treści mógł
// wskazać na którykolwiek z nich.
export async function getActiveMarketingProjects(): Promise<MarketingProjectOption[]> {
  await requireMarketingAccess();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("marketing_project").select("id, name, color, type").eq("is_active", true).order("name");
  if (error) throw new Error(dbErrorMessage(error));
  return (data ?? []) as MarketingProjectOption[];
}

// project_id (klucz obcy, migracja 0075) zamiast dawnego dopasowania po
// tekście — "project" zostaje zapisywane RÓWNOLEGLE (nazwa projektu) na czas
// przejścia, bo kilka starszych widoków (tablice projektów, grupowanie w
// Kanbanie) wciąż czyta to pole tekstowe. Puste project_id = brak projektu
// ("Ogólne" ma swój wiersz w bazie, ale wybranie "— bez projektu —" w
// formularzu to świadomie inna rzecz niż przypisanie do "Ogólne").
async function resolveProjectFields(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  formData: FormData
): Promise<{ project: string; project_id: string | null }> {
  const project_id = String(formData.get("project_id") ?? "") || null;
  if (!project_id) return { project: "", project_id: null };
  const { data } = await supabase.from("marketing_project").select("name").eq("id", project_id).single();
  return { project: data?.name ?? "", project_id };
}

// ---------- Zadania ----------

// Pola nagraniowe (Sprint D, D1) — zawsze opcjonalne, nie blokują zapisu
// nawet gdy ktoś wypełni format bez treści czy odwrotnie (patrz brak walidacji
// poniżej poza samym check constraintem formatu w bazie).
function readRecordingFields(formData: FormData) {
  const recording_format = String(formData.get("recording_format") ?? "").trim() || null;
  const recording_look_for = String(formData.get("recording_look_for") ?? "").trim();
  const recording_mood = String(formData.get("recording_mood") ?? "").trim();
  return { recording_format, recording_look_for, recording_mood };
}

export async function createTask(formData: FormData) {
  const employee = await requireMarketingAccess();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const assignee_employee_id = String(formData.get("assignee_employee_id") ?? "") || null;
  const priority = String(formData.get("priority") ?? "normal");
  const due_date = String(formData.get("due_date") ?? "") || null;
  const due_kind = String(formData.get("due_kind") ?? "") === "w_dniu" ? "w_dniu" : "do";
  if (!title) throw new Error("Podaj tytuł zadania.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_task").insert({
    title,
    description,
    assignee_employee_id,
    priority,
    due_date,
    due_kind,
    created_by_employee_id: employee.id,
    ...(await resolveProjectFields(supabase, formData)),
    ...readRecordingFields(formData),
  });
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

export async function updateTask(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const assignee_employee_id = String(formData.get("assignee_employee_id") ?? "") || null;
  const priority = String(formData.get("priority") ?? "normal");
  const due_date = String(formData.get("due_date") ?? "") || null;
  const due_kind = String(formData.get("due_kind") ?? "") === "w_dniu" ? "w_dniu" : "do";
  if (!id || !title) throw new Error("Podaj tytuł zadania.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("marketing_task")
    .update({
      title,
      description,
      assignee_employee_id,
      priority,
      due_date,
      due_kind,
      updated_at: new Date().toISOString(),
      ...(await resolveProjectFields(supabase, formData)),
      ...readRecordingFields(formData),
    })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// Jedyna akcja z tego pliku, którą wolno wywołać osobie z samą rolą
// content_creator (Sprint A) — i tylko dla WŁASNEGO zadania, stąd osobna
// (nie requireMarketingAccess) bramka tutaj. Pełny zespół (marketing/admin)
// ma bez zmian dostęp do każdego zadania, jak dotąd.
// Zadania "pozostałe" = wszystko poza zadaniem publikacji. Gdy wszystkie pozostałe są
// zrobione (i jest ich co najmniej jedno), wpis dostaje "gotowe" (auto_status).
// "Opublikowane" ustawia tylko zadanie publikacji (albo ręcznie). Wpis, który ma tylko
// zadanie publikacji, nie ma etapu "gotowe".
const PUBLISH_KINDS_ALL = ["opublikowac", "nagrac_opublikowac"];

async function otherTasksState(supabase: ReturnType<typeof createServerSupabaseClient>, contentId: string) {
  const { data: tasks } = await supabase.from("marketing_task").select("status, kind").eq("content_id", contentId).eq("archived", false);
  const others = (tasks ?? []).filter((t) => !PUBLISH_KINDS_ALL.includes(t.kind ?? ""));
  return { count: others.length, allDone: others.length > 0 && others.every((t) => t.status === "done") };
}

async function syncAutoStatus(supabase: ReturnType<typeof createServerSupabaseClient>, contentId: string) {
  const { data: c } = await supabase.from("marketing_content").select("status").eq("id", contentId).single();
  if (!c || c.status === "opublikowane") return;
  const { count, allDone } = await otherTasksState(supabase, contentId);
  if (count === 0) return;
  if (allDone && (c.status === "pomysl" || c.status === "w_przygotowaniu")) {
    await supabase.from("marketing_content").update({ status: "gotowe", auto_status: true, updated_at: new Date().toISOString() }).eq("id", contentId);
  } else if (!allDone && c.status === "gotowe") {
    await supabase.from("marketing_content").update({ status: "w_przygotowaniu", auto_status: false, updated_at: new Date().toISOString() }).eq("id", contentId);
  }
}

// Zadania publikacji (rodzaj opublikowac / nagrac_opublikowac) synchronizują
// status wpisu kalendarza. Zmiana idzie jedną funkcją w bazie (jedna transakcja).
const PUBLISH_TASK_KINDS = ["opublikowac", "nagrac_opublikowac"];

export async function setTaskStatus(formData: FormData) {
  const employee = await requireEmployee();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) throw new Error("Brak danych.");

  const supabase = createServerSupabaseClient();
  const { data: task } = await supabase
    .from("marketing_task")
    .select("assignee_employee_id, status, kind, content_id")
    .eq("id", id)
    .single();
  if (!task) throw new Error("Nie znaleziono zadania.");
  if (!canAccessMarketing(employee)) {
    if (!isContentCreator(employee)) {
      throw new Error("Brak uprawnień — ta sekcja jest dostępna tylko dla roli Marketing.");
    }
    if (task.assignee_employee_id !== employee.id) {
      throw new Error("Możesz oznaczać jako zrobione tylko własne zadania.");
    }
  }

  const isPublishTask = !!task.content_id && PUBLISH_TASK_KINDS.includes(task.kind ?? "");
  if (isPublishTask && task.content_id) {
    const { data: content } = await supabase.from("marketing_content").select("status").eq("id", task.content_id).single();
    if (status === "done") {
      const warn = await checkPublish(supabase, employee, task.content_id, formData.get("force") === "1");
      if (warn) {
        await setFlash("warn", warn);
        revalidateMarketing();
        return;
      }
      const { data: contentFull } = await supabase.from("marketing_content").select("title, status").eq("id", task.content_id).single();
      const { data: others } = await supabase
        .from("marketing_task")
        .select("title")
        .eq("content_id", task.content_id)
        .eq("archived", false)
        .neq("status", "done")
        .neq("id", id);
      const { error } = await supabase.rpc("marketing_set_content_status_sync", {
        p_content_id: task.content_id,
        p_status: "opublikowane",
        p_task_id: id,
        p_task_status: "done",
      });
      if (error) throw new Error(dbErrorMessage(error));
      if (contentFull && contentFull.status !== "opublikowane") {
        await setFlash("ok", syncSummary(contentFull.title, "opublikowane", (others ?? []) as { title: string }[], "zrobione"));
      }
      revalidateMarketing();
      return;
    }
    if (task.status === "done" && content?.status === "opublikowane") {
      // Cofnięcie zadania publikacji: "gotowe", jeśli pozostałe zadania są zrobione; w innym razie "w przygotowaniu".
      const { data: contentBack } = await supabase.from("marketing_content").select("title").eq("id", task.content_id).single();
      const back = await otherTasksState(supabase, task.content_id);
      const { error } = await supabase.rpc("marketing_set_content_status_sync", {
        p_content_id: task.content_id,
        p_status: back.allDone ? "gotowe" : "w_przygotowaniu",
        p_task_id: id,
        p_task_status: status,
      });
      if (error) throw new Error(dbErrorMessage(error));
      if (contentBack) await setFlash("ok", `Zaznaczono też: wpis »${contentBack.title}« → ${back.allDone ? "gotowe" : "w przygotowaniu"}`);
      revalidateMarketing();
      return;
    }
  }

  const { error } = await supabase.from("marketing_task").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  if (task.content_id) await syncAutoStatus(supabase, task.content_id);
  revalidateMarketing();
}

export async function deleteTask(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_task").delete().eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// Chowa zadanie z bieżącego widoku i z licznika zaległych bez usuwania — np.
// stare, historyczne zadania z importu, które nie mają już znaczenia, ale
// szkoda kasować (patrz feedback z użycia: zaległe zadania z przesz łych dat
// straszyły czerwonym ostrzeżeniem na stałe).
export async function setTaskArchived(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") === "true";
  if (!id) throw new Error("Brak danych.");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_task").update({ archived }).eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// ---------- Kalendarz treści ----------

// Gotowe pola treści z przyciskiem "Kopiuj" w UI (propozycja Marketing ->
// Grafik, 18.11.2026, krok 2) — zawsze opcjonalne, jak notes.
function readContentFields(formData: FormData) {
  return {
    hook: String(formData.get("hook") ?? "").trim(),
    content_fb: String(formData.get("content_fb") ?? "").trim(),
    content_ig: String(formData.get("content_ig") ?? "").trim(),
    screen_captions: String(formData.get("screen_captions") ?? "").trim(),
    what_to_record: String(formData.get("what_to_record") ?? "").trim(),
    hashtags: String(formData.get("hashtags") ?? "").trim(),
    to_confirm: String(formData.get("to_confirm") ?? "").trim(),
    link_utm: String(formData.get("link_utm") ?? "").trim(),
  };
}

// Szybkie odznaczenie statusu jednym kliknięciem (patrz checkbox-przycisk w
// ContentCalendarSection) — bez otwierania pełnego formularza edycji.
// Dostępne też dla samej roli content_creator (Oliwia) — jej uproszczony
// widok (CreatorView) pokazuje teraz treści przypisane do niej wprost, nie
// tylko zadania (patrz CreatorContent), więc musi móc oznaczać JE jako
// gotowe/opublikowane — ten sam wzorzec ograniczenia "tylko własne", co
// setTaskStatus.
export async function setContentStatus(formData: FormData) {
  const employee = await requireEmployee();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) throw new Error("Brak danych.");

  const supabase = createServerSupabaseClient();
  if (!canAccessMarketing(employee)) {
    if (!isContentCreator(employee)) {
      throw new Error("Brak uprawnień — ta sekcja jest dostępna tylko dla roli Marketing.");
    }
    const { data: content } = await supabase.from("marketing_content").select("assignee_employee_id").eq("id", id).single();
    if (!content || content.assignee_employee_id !== employee.id) {
      throw new Error("Możesz oznaczać jako zrobione tylko własne treści.");
    }
  }
  if (status === "opublikowane") {
    const warn = await checkPublish(supabase, employee, id, formData.get("force") === "1");
    if (warn) {
      await setFlash("warn", warn);
      revalidateMarketing();
      return;
    }
  }
  const { data: contentNow } = await supabase.from("marketing_content").select("title, status").eq("id", id).single();
  const { data: openTasks } = await supabase
    .from("marketing_task")
    .select("title")
    .eq("content_id", id)
    .eq("archived", false)
    .neq("status", "done");
  const { error } = await supabase.rpc("marketing_set_content_status_sync", {
    p_content_id: id,
    p_status: status,
    p_task_id: null,
    p_task_status: null,
  });
  if (error) throw new Error(dbErrorMessage(error));
  if (contentNow && status === "opublikowane" && contentNow.status !== "opublikowane") {
    await setFlash("ok", syncSummary(contentNow.title, "opublikowane", (openTasks ?? []) as { title: string }[], "zrobione"));
  }
  revalidateMarketing();
}

// Blokada akceptacji dotyczy tylko treści oznaczonych needs_review i tylko
// DO DNIA publikacji — patrz isApprovalPending w lib/marketing.ts (tam jest
// cała reguła, w tym automatyczne zwolnienie w dniu scheduled_date, żeby
// zwłoka admina nie blokowała pracy w nieskończoność). Admin może opublikować
// zawsze — on sam jest osobą akceptującą.
// Blokada publikacji. "Wymaga poprawki" blokuje wszystkich, także administratora.
// "Czeka na akceptację" (dziś przed datą publikacji) blokuje, ale administrator
// może to obejść po potwierdzeniu w oknie (force). Dziś >= data publikacji = bez blokady.
async function publishBlock(supabase: ReturnType<typeof createServerSupabaseClient>, contentId: string): Promise<{ text: string; overridable: boolean } | null> {
  const { data: current } = await supabase
    .from("marketing_content")
    .select("needs_review, approved, reviewed_at, scheduled_date")
    .eq("id", contentId)
    .single();
  if (!current) return { text: "Treść już nie istnieje — odśwież stronę.", overridable: false };
  const today = toDateKey(new Date());
  if (current.needs_review && !current.approved && current.reviewed_at) {
    return { text: "Treść wymaga poprawki", overridable: false };
  }
  if (isApprovalPending(current, today)) {
    return { text: "Treść czeka na akceptację Krzysztofa", overridable: true };
  }
  return null;
}

// Zwraca tekst ostrzeżenia (null = można publikować). Przy obejściu przez
// administratora dopisuje notatkę do review_note.
async function checkPublish(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  employee: { name: string; roles: string[] },
  contentId: string,
  force: boolean
): Promise<string | null> {
  const block = await publishBlock(supabase, contentId);
  if (!block) return null;
  if (block.overridable && employee.roles.includes("admin") && force) {
    const { data: c } = await supabase.from("marketing_content").select("review_note").eq("id", contentId).single();
    const today = toDateKey(new Date());
    const note = `opublikowano przed akceptacją — ${employee.name}, ${today}`;
    const merged = [c?.review_note?.trim(), note].filter(Boolean).join("\n");
    await supabase.from("marketing_content").update({ review_note: merged }).eq("id", contentId);
    return null;
  }
  return block.text;
}

// Krótki komunikat po akcji (zielony / żółty), czytany przez baner na stronie.
// Cookie żyje 8 s — po odświeżeniu znika samo.
async function setFlash(kind: "ok" | "warn", text: string) {
  const jar = await cookies();
  jar.set("marketing_flash", encodeURIComponent(JSON.stringify({ kind, text })), { path: "/", maxAge: 8 });
}

// Lista tego, co zmieniło się automatycznie przy zmianie statusu.
function syncSummary(contentTitle: string, contentLabel: string, others: { title: string }[], othersLabel: string) {
  const parts = [`wpis »${contentTitle}« → ${contentLabel}`];
  if (others.length > 0) {
    const names = others.map((t) => `»${t.title.split(" — ")[0]}«`).join(", ");
    parts.push(`${names} → ${othersLabel}`);
  }
  return `Zaznaczono też: ${parts.join(", ")}`;
}

export async function createContent(formData: FormData) {
  const employee = await requireMarketingAccess();
  const title = String(formData.get("title") ?? "").trim();
  const platform = String(formData.get("platform") ?? "inne");
  const scheduled_date = String(formData.get("scheduled_date") ?? "");
  const status = String(formData.get("status") ?? "pomysl");
  const purpose = String(formData.get("purpose") ?? "relacja");
  const format = String(formData.get("format") ?? "post");
  const needs_review = formData.get("needs_review") === "on";
  const notes = String(formData.get("notes") ?? "").trim();
  const assignee_employee_id = String(formData.get("assignee_employee_id") ?? "") || null;
  if (!title || !scheduled_date) throw new Error("Podaj tytuł i datę publikacji.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_content").insert({
    title,
    platform,
    scheduled_date,
    status,
    purpose,
    format,
    needs_review,
    notes,
    assignee_employee_id,
    created_by_employee_id: employee.id,
    ...(await resolveProjectFields(supabase, formData)),
    ...readContentFields(formData),
  });
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// Pola tekstowe wpisu, które updateContent zapisuje TYLKO gdy są w formularzu.
// Brak pola = "nie ruszaj" (nie "wyczyść") — formularz wysyła tylko pola
// zmienione przez użytkownika, a zwinięta/nieobecna sekcja nie może już
// skasować treści (wpis 368dd994…, 18.11 i 19.11.2026).
const PARTIAL_TEXT_FIELDS = [
  "notes",
  "hook",
  "content_fb",
  "content_ig",
  "screen_captions",
  "what_to_record",
  "hashtags",
  "to_confirm",
  "link_utm",
] as const;

function readPresentTextFields(formData: FormData) {
  const out: Partial<Record<(typeof PARTIAL_TEXT_FIELDS)[number], string>> = {};
  for (const key of PARTIAL_TEXT_FIELDS) {
    if (formData.has(key)) out[key] = String(formData.get(key) ?? "").trim();
  }
  return out;
}

export async function updateContent(formData: FormData): Promise<{ warning: string } | undefined> {
  const employee = await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const platform = String(formData.get("platform") ?? "inne");
  const scheduled_date = String(formData.get("scheduled_date") ?? "");
  const status = String(formData.get("status") ?? "pomysl");
  const purpose = String(formData.get("purpose") ?? "relacja");
  const format = String(formData.get("format") ?? "post");
  const needs_review = formData.get("needs_review") === "on";
  const assignee_employee_id = String(formData.get("assignee_employee_id") ?? "") || null;
  if (!id || !title || !scheduled_date) throw new Error("Podaj tytuł i datę publikacji.");

  const supabase = createServerSupabaseClient();
  if (status === "opublikowane") {
    const warn = await checkPublish(supabase, employee, id, formData.get("force") === "1");
    if (warn) return { warning: warn };
  }
  const { data: prevContent } = await supabase.from("marketing_content").select("status").eq("id", id).single();
  if (prevContent && prevContent.status !== status) {
    const { error: syncError } = await supabase.rpc("marketing_set_content_status_sync", {
      p_content_id: id,
      p_status: status,
      p_task_id: null,
      p_task_status: null,
    });
    if (syncError) throw new Error(dbErrorMessage(syncError));
  }
  const { error } = await supabase
    .from("marketing_content")
    .update({
      title,
      platform,
      scheduled_date,
      status,
      purpose,
      format,
      needs_review,
      assignee_employee_id,
      updated_at: new Date().toISOString(),
      ...(formData.has("project_id") ? await resolveProjectFields(supabase, formData) : {}),
      ...readPresentTextFields(formData),
    })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

export async function deleteContent(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_content").delete().eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// Akceptacja/uwaga Krzysztofa (kwestionariusz, październik 2026) — tylko
// admin, bo to on jest osobą akceptującą. Jeden formularz robi oba naraz:
// zostawienie uwagi (approved zostaje false, treść wraca do autora) albo
// zaakceptowanie (approved=true, uwaga opcjonalna przy okazji).
export async function reviewContent(formData: FormData) {
  const employee = await requireMarketingAccess();
  if (!employee.roles.includes("admin")) throw new Error("Tylko admin może akceptować treści.");
  const id = String(formData.get("id") ?? "");
  const approved = formData.get("approved") === "true";
  const review_note = String(formData.get("review_note") ?? "").trim();
  if (!id) throw new Error("Brak danych.");
  // Odrzucenie bez uwagi niczego by nie mówiło autorowi, co poprawić —
  // "Zostaw uwagę" (propozycja Marketing -> Grafik, 18.11.2026, krok 3) ma
  // sens tylko z treścią uwagi, inaczej to po prostu "jeszcze nie patrzyłem".
  if (!approved && !review_note) throw new Error("Przy uwadze do poprawki napisz, co poprawić.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("marketing_content")
    .update({
      approved,
      review_note,
      reviewed_by_employee_id: employee.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));

  // Uwaga do poprawki cofa wpis z "Gotowe" do "W przygotowaniu" — żeby lista
  // "gotowych do publikacji" naprawdę znaczyła gotowe, nie "gotowe, ale z
  // uwagą czekającą na poprawkę". Nie rusza "Opublikowane" (nikt nie
  // zostawia uwagi na czymś, co już wyszło) ani "Pomysł" (nie ma z czego
  // cofać).
  if (!approved) {
    await supabase.from("marketing_content").update({ status: "w_przygotowaniu" }).eq("id", id).eq("status", "gotowe");
  }
  revalidateMarketing();
}

// Licznik dla Krzysztofa (propozycja Marketing -> Grafik, 18.11.2026, krok
// 3) — ile treści naprawdę czeka na JEGO pierwsze spojrzenie: needs_review,
// jeszcze nie zaakceptowane ani nie odrzucone (reviewed_at puste) i termin
// jeszcze nie minął (po terminie i tak przechodzi automatycznie, patrz
// isApprovalPending — to już nie jest "czeka na niego"). Treści z uwagą do
// poprawki (needs_changes) świadomie pominięte: piłka jest wtedy po stronie
// autora, nie Krzysztofa, dopóki ktoś nie poprawi i nie zmieni statusu.
export async function getPendingApprovalCount(): Promise<{ count: number; nearestDate: string | null }> {
  const supabase = createServerSupabaseClient();
  const today = toDateKey(new Date());
  const { data } = await supabase
    .from("marketing_content")
    .select("scheduled_date")
    .eq("needs_review", true)
    .eq("approved", false)
    .is("reviewed_at", null)
    .gt("scheduled_date", today)
    .order("scheduled_date", { ascending: true });
  const rows = data ?? [];
  return { count: rows.length, nearestDate: rows[0]?.scheduled_date ?? null };
}

// ---------- Strategie i plany ----------

export async function createPlan(formData: FormData) {
  const employee = await requireMarketingAccess();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "");
  const type = String(formData.get("type") ?? "plan");
  if (!title) throw new Error("Podaj tytuł.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_plan").insert({ title, body, type, created_by_employee_id: employee.id });
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

export async function updatePlan(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "");
  const type = String(formData.get("type") ?? "plan");
  if (!id || !title) throw new Error("Podaj tytuł.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("marketing_plan")
    .update({ title, body, type, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

export async function setPlanArchived(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") === "true";
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_plan").update({ archived }).eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

export async function deletePlan(formData: FormData) {
  await requireMarketingAccess();
  const id = String(formData.get("id") ?? "");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("marketing_plan").delete().eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// ---------- Import z pliku ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ImportResult = {
  tasksCount: number;
  contentCount: number;
  contentSkipped: number;
  plansCount: number;
  unmatchedNames: string[];
};

// Wrzucony plik (patrz IMPORT_TEMPLATE) trafia od razu do systemu — bez
// osobnego ekranu "zatwierdź podgląd" (świadoma decyzja: wszystko i tak da
// się potem poprawić przez zwykłe Edytuj, plik ma tylko przyspieszyć
// pierwsze wpisanie, nie być jedynym źródłem prawdy). Nazwa osoby z pliku
// dopasowywana jest do rzeczywistych kont z rolą marketing PO TEKŚCIE
// (dokładne dopasowanie, bez rozróżniania wielkości liter) — bez trafienia
// wpis zostaje nieprzypisany, nigdy nie zgaduje "najbliższej" osoby.
export async function importMarketingFile(formData: FormData): Promise<ImportResult> {
  const employee = await requireMarketingAccess();
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Wybierz plik.");
  const text = await file.text();
  if (!text.trim()) throw new Error("Plik jest pusty.");

  const supabase = createServerSupabaseClient();
  const { data: assigneesRaw } = await supabase
    .from("employee")
    .select("id, name, employee_role!inner(role)")
    .eq("active", true)
    .in("employee_role.role", ["marketing", "content_creator"]);
  const assignees = (assigneesRaw ?? []) as { id: string; name: string }[];

  const extracted = await extractMarketingImport(text);

  const unmatchedNames = new Set<string>();
  function resolveAssignee(name: string | undefined): string | null {
    const trimmed = name?.trim();
    if (!trimmed) return null;
    const match = assignees.find((a) => a.name.toLowerCase() === trimmed.toLowerCase());
    if (match) return match.id;
    unmatchedNames.add(trimmed);
    return null;
  }

  let tasksCount = 0;
  for (const t of extracted.tasks) {
    if (!t.title?.trim()) continue;
    const { error } = await supabase.from("marketing_task").insert({
      title: t.title.trim(),
      description: t.description?.trim() ?? "",
      priority: t.priority ?? "normal",
      due_date: t.due_date && DATE_RE.test(t.due_date) ? t.due_date : null,
      assignee_employee_id: resolveAssignee(t.assignee_name),
      created_by_employee_id: employee.id,
    });
    if (!error) tasksCount++;
  }

  let contentCount = 0;
  let contentSkipped = 0;
  for (const c of extracted.content) {
    if (!c.title?.trim() || !c.scheduled_date || !DATE_RE.test(c.scheduled_date)) {
      contentSkipped++;
      continue;
    }
    const assignee_employee_id = resolveAssignee(c.assignee_name);
    const { error } = await supabase.from("marketing_content").insert({
      title: c.title.trim(),
      platform: c.platform ?? "inne",
      purpose: c.purpose ?? "relacja",
      format: c.format ?? "post",
      scheduled_date: c.scheduled_date,
      status: c.status ?? "pomysl",
      notes: c.notes?.trim() ?? "",
      assignee_employee_id,
      created_by_employee_id: employee.id,
    });
    if (error) {
      contentSkipped++;
      continue;
    }
    contentCount++;
  }

  let plansCount = 0;
  for (const p of extracted.plans) {
    if (!p.title?.trim()) continue;
    const { error } = await supabase.from("marketing_plan").insert({
      title: p.title.trim(),
      body: p.body?.trim() ?? "",
      type: p.type ?? "plan",
      created_by_employee_id: employee.id,
    });
    if (!error) plansCount++;
  }

  revalidateMarketing();
  return { tasksCount, contentCount, contentSkipped, plansCount, unmatchedNames: Array.from(unmatchedNames) };
}

// Zadania przy wpisie kalendarza — tylko na wyraźne kliknięcie, nic nie
// powstaje samo. Rolka: "Nagrać" (4 dni przed publikacją, nagrywający) i
// "Opublikować" (w dniu publikacji, publikujący — zwykle Sasza). Relacja (cel):
// jedno zadanie "Nagrać i opublikować" dla nagrywającego, w dniu publikacji.

export async function addContentTasks(formData: FormData) {
  await requireMarketingAccess();
  const employee = await requireEmployee();
  const contentId = String(formData.get("content_id") ?? "");
  const kind = String(formData.get("kind") ?? "");
  if (!contentId) throw new Error("Brak wpisu kalendarza.");
  if (kind !== "film" && kind !== "animacja" && kind !== "foto") throw new Error("Wybierz rodzaj materiału.");

  const supabase = createServerSupabaseClient();
  const { data: content } = await supabase
    .from("marketing_content")
    .select("id, title, format, scheduled_date, project_id")
    .eq("id", contentId)
    .single();
  if (!content) throw new Error("Nie znaleziono wpisu kalendarza.");

  const { count } = await supabase
    .from("marketing_task")
    .select("id", { count: "exact", head: true })
    .eq("content_id", contentId)
    .eq("archived", false);
  if (count && count > 0) throw new Error("Do tej publikacji są już zadania.");

  const plan = contentTaskPlan(kind, content.format);
  const KIND_OF: Record<string, string> = {
    nagrac: "nagrac",
    zmontowac: "zmontowac",
    opublikowac: "opublikowac",
    nagrac_opublikowac: "nagrac_opublikowac",
    przygotowac: "przygotowac",
    animacja: "przygotowac",
  };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const rows = plan.map((def) => {
    const field = def.who === "recorder" ? "recorder_id" : def.who === "publisher" ? "publisher_id" : "maker_id";
    const personId = String(formData.get(field) ?? "");
    if (!personId) throw new Error(`Wybierz osobę: ${def.who === "recorder" ? "nagrywa" : def.who === "publisher" ? "publikuje" : "robi"}.`);
    const givenDue = String(formData.get(`due_${def.key}`) ?? "");
    const due = DATE_RE.test(givenDue) ? givenDue : addDaysKey(content.scheduled_date, def.offset);
    return {
      title: `${def.title} — ${content.title}`,
      description: "",
      priority: "normal",
      assignee_employee_id: personId,
      due_date: due,
      due_kind: def.dueKind,
      content_id: contentId,
      project_id: content.project_id ?? null,
      created_by_employee_id: employee.id,
      kind: KIND_OF[def.key] ?? null,
    };
  });

  const { error } = await supabase.from("marketing_task").insert(rows);
  if (error) throw new Error(dbErrorMessage(error));
  revalidateMarketing();
}

// Zrobione starsze niż 7 dni chowamy automatycznie. Idempotentne: wywoływane
// przy wczytaniu listy zadań, nie wymaga crona.
export async function archiveOldDoneTasks() {
  const supabase = createServerSupabaseClient();
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
  await supabase.from("marketing_task").update({ archived: true }).eq("status", "done").eq("archived", false).lt("updated_at", cutoff);
}
