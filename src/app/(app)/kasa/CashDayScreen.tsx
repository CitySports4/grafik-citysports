import Link from "next/link";
import { Card } from "@/components/Card";
import { SubmitButton } from "@/components/SubmitButton";
import type { SessionEmployee } from "@/lib/session";
import { CASH_COUNT_SLOT_LABELS, CASH_COUNT_SLOT_ORDER, DOC_STATUS_ICONS, DOC_STATUS_LABELS, DOC_TYPE_LABELS, expectedCashBalance, type CashCountSlot, type DocType } from "@/lib/kasa";
import { getCashDay, getDayTransactions, computeDayTotals, getDayCounts, getDayDocLinks, getEmployeesOnShift, resolveOpeningBalance, getDayManualKwEntries, getKwLinkCandidates, type CashCount } from "./data";
import { saveCashCount, closeCashDay, bulkSetDocType, refreshKasaFromEfitness, addManualKw, linkManualKw } from "./actions";
import { createServerSupabaseClient } from "@/lib/supabase";
import { cookies } from "next/headers";
import { autoRefreshKasaFromDataLake } from "@/app/(app)/admin/kasa/actions";
import { RefreshOnMount } from "./RefreshOnMount";

const INPUT =
  "w-full rounded-xl border-[1.5px] border-zinc-300 px-3.5 py-2.5 text-base outline-none transition-colors focus:border-brand-blue focus:shadow-[0_0_0_3px_rgba(35,78,147,0.15)]";
const LABEL = "text-sm font-semibold text-brand-navy";

// Typy, które można ustawić hurtowo: paragon i faktura spoza KSeF wymagają
// skanu, a ten zawsze dodaje się pojedynczo w karcie dokumentu.
const BULK_DOC_TYPES: { value: DocType; label: string }[] = (
  ["ksef_invoice", "client_correction", "wallet_operation", "other"] as DocType[]
).map((value) => ({ value, label: DOC_TYPE_LABELS[value] }));

function money(n: number): string {
  return n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " zł";
}

// Tailwind "capitalize" wielkie litery daje KAŻDEMU słowu ("5 Listopada"),
// co po polsku jest błędne — tylko pierwsza litera całego ciągu.
function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function dayLink(basePath: string, date: string): string {
  return `${basePath}?date=${date}`;
}

export async function CashDayScreen({
  date,
  basePath,
  historiaHref,
  employee,
}: {
  date: string;
  basePath: string;
  historiaHref?: string;
  employee: SessionEmployee | null;
}) {
  // Zawsze świeże dane (pkt 1 spec: "przed każdym liczeniem"), ale NIE
  // czekamy na CAŁĄ synchronizację przed renderem — tylko na throttling
  // (jedno szybkie zapytanie), żeby wiedzieć, czy się odbędzie. Faktyczny
  // fetch z Data Lake + upsert (wolna część, potrafi trwać sekundy) leci w
  // after() w środku autoRefreshKasaFromDataLake, już po wysłaniu
  // odpowiedzi — to właśnie blokowało przełączanie między dniami. Gdy
  // synchronizacja faktycznie wystartowała, RefreshOnMount dogania ją chwilę
  // później samym odświeżeniem ekranu (bez klikania), żeby recepcja nie
  // została z danymi z przed chwili do następnego przejścia na inny dzień.
  const willSync = await autoRefreshKasaFromDataLake();

  const day = await getCashDay(date);
  const [transactions, counts, docLinks, shiftEmployees, manualKwEntries, kwCandidates] = await Promise.all([
    getDayTransactions(date),
    getDayCounts(day?.id ?? null),
    getDayDocLinks(date),
    employee ? Promise.resolve([]) : getEmployeesOnShift(date),
    getDayManualKwEntries(date),
    getKwLinkCandidates(),
  ]);
  const totals = computeDayTotals(transactions);
  // Ręczne KW jeszcze niepołączone z eFitness zmniejszają gotówkę dnia (jak KW z eFitness).
  const manualKwOpen = manualKwEntries.filter((m) => !m.linked_transaction_id).reduce((s, m) => s + m.amount, 0);
  const { data: syncSettings } = await createServerSupabaseClient().from("kasa_settings").select("last_api_sync_at").eq("id", 1).maybeSingle();
  const flashRaw = (await cookies()).get("kasa_flash")?.value;
  const flash = flashRaw ? decodeURIComponent(flashRaw) : null;
  const lastSync = syncSettings?.last_api_sync_at
    ? new Date(syncSettings.last_api_sync_at).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
  const openingBalance = day?.opening_balance ?? (await resolveOpeningBalance(date));
  const countsBySlot = new Map(counts.map((c) => [c.slot, c]));
  const closeCounted = countsBySlot.get("close");
  const isClosed = day?.status === "closed";

  // Ile ma być TERAZ w kasetce, zanim ktokolwiek policzy — recepcja ma to
  // widzieć PRZED wpisaniem swojej kwoty (nie dopiero po zapisaniu), żeby
  // liczenie było sprawdzeniem, nie zgadywaniem, w KAŻDYM z trzech liczeń.
  // "open": samo saldo otwarcia (żadny ruch dnia jeszcze nie wchodzi,
  // zgodnie z saveCashCount). "shift"/"close": saldo otwarcia + ruchy dnia
  // do tej pory, bez podziału kaucji na gotówkę/kartę — ten podział wymaga
  // terminal_total, który recepcja wpisuje dopiero w formularzu "close", więc
  // tu to tylko orientacyjny szacunek (patrz ostrzeżenie w CountCard); dokładna
  // wartość z uwzględnieniem kaucji liczy się i zapisuje po zapisaniu "close".
  const expectedShift = expectedCashBalance({ openingBalance, cashFiscal: totals.cashFiscal, depositsCash: 0, kp: totals.manualKp, kw: totals.kw + manualKwOpen });
  const expectedBySlot: Record<CashCountSlot, number | null> = { open: openingBalance, shift: expectedShift, close: expectedShift };

  const stanKasy = closeCounted ? closeCounted.counted : expectedShift;

  const prevDate = shiftDate(date, -1);
  const nextDate = shiftDate(date, 1);
  const dateLabel = capitalizeFirst(
    new Date(date + "T00:00:00").toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
  );

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 pb-8">
      {willSync && <RefreshOnMount />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link href={dayLink(basePath, prevDate)} className="rounded-lg px-2 py-1 text-sm font-semibold text-zinc-500 hover:bg-zinc-100">
            ←
          </Link>
          <div>
            <p className="text-base font-bold text-brand-navy">{dateLabel}</p>
            {isClosed && day?.rd_number && <p className="text-xs font-semibold text-zinc-500">RD {day.rd_number} — zamknięty</p>}
          </div>
          <Link href={dayLink(basePath, nextDate)} className="rounded-lg px-2 py-1 text-sm font-semibold text-zinc-500 hover:bg-zinc-100">
            →
          </Link>
        </div>
        {historiaHref && (
          <Link href={historiaHref} className="text-sm font-semibold text-zinc-500 hover:text-brand-navy">
            Historia →
          </Link>
        )}
      </div>

      {flash && (
        <p role="status" className={`rounded-xl border px-3 py-2 text-sm font-semibold ${flash.startsWith("✓") ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
          {flash}
        </p>
      )}
      <form action={refreshKasaFromEfitness} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="date" value={date} />
        <SubmitButton className="rounded-xl border-[1.5px] border-brand-navy bg-white px-3.5 py-2 text-sm font-bold text-brand-navy hover:bg-blue-50 disabled:opacity-50">
          Pobierz z eFitness
        </SubmitButton>
        <span className="text-xs text-zinc-500">{lastSync ? `Ostatnio pobrano: ${lastSync}` : "Nie pobrano jeszcze z eFitness"}</span>
      </form>

      <Card className="border-l-4 border-brand-orange">
        <p className="text-sm font-semibold text-zinc-500">Stan kasy {isClosed ? "(policzony)" : "(wyliczony)"}</p>
        <p className="mt-1 text-4xl font-black tracking-tight text-brand-navy">{money(stanKasy)}</p>
      </Card>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          { label: "Gotówka dziś", value: totals.cashFiscal },
          { label: "Karta dziś", value: totals.card },
          { label: "Kaucje dziś", value: totals.nonfiscal },
          { label: "KW dziś", value: totals.kw },
          { label: "KP dziś", value: totals.manualKp },
        ].map((t) => (
          <Card key={t.label} className="bg-zinc-50 !p-3">
            <p className="text-xs font-semibold text-zinc-500">{t.label}</p>
            <p className="mt-0.5 text-lg font-bold text-brand-navy">{money(t.value)}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        {CASH_COUNT_SLOT_ORDER.map((slot) => (
          <CountCard
            key={slot}
            slot={slot}
            date={date}
            count={countsBySlot.get(slot)}
            expected={expectedBySlot[slot]}
            isClosed={isClosed}
            employee={employee}
            shiftEmployees={shiftEmployees}
          />
        ))}
      </div>

      <Card>
        <h2 className="mb-1 font-semibold text-brand-navy">
          KW / KP dziś <span className="font-normal text-zinc-500">({docLinks.length})</span>
        </h2>
        {docLinks.length === 0 ? (
          <p className="text-sm text-zinc-500">Brak KW/KP dzisiaj.</p>
        ) : (
          <form action={bulkSetDocType} className="mt-2 flex flex-col gap-3">
            <div className="flex flex-col divide-y divide-zinc-100">
              {docLinks.map((d) => (
                <div key={d.id} className="flex items-center gap-3 py-2.5">
                  <input
                    type="checkbox"
                    name="link_id"
                    value={d.id}
                    aria-label={`Zaznacz dokument ${d.full_number}`}
                    className="h-6 w-6 shrink-0 accent-brand-blue"
                  />
                  <Link href={`${basePath === "/recepcja/kasa" ? "/recepcja/kasa" : "/kasa"}/dokument/${d.id}`} className="flex min-w-0 flex-1 items-center gap-3 hover:bg-zinc-50">
                    <span className="text-lg" aria-hidden>
                      {DOC_STATUS_ICONS[d.status]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-brand-navy">{d.contractor || d.full_number}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {d.full_number}
                        {d.description ? ` · ${d.description}` : ""} · {DOC_STATUS_LABELS[d.status]}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-bold ${d.value < 0 ? "text-red-600" : "text-brand-navy"}`}>{money(Math.abs(d.value))}</span>
                  </Link>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 p-3">
              <p className="w-full text-xs text-zinc-500">
                Zaznacz dokumenty i ustaw im wspólny typ. Notatka, numer faktury i skan ustawiasz pojedynczo, w karcie dokumentu. Paragon i faktura spoza KSeF wymagają skanu, więc ich nie ustawisz hurtowo.
              </p>
              <select name="doc_type" required defaultValue="" className={`${INPUT} !w-auto flex-1`}>
                <option value="" disabled>
                  Wybierz typ…
                </option>
                {BULK_DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <SubmitButton className="rounded-xl bg-brand-orange-cta px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-orange-dark disabled:opacity-50">
                Ustaw dla zaznaczonych
              </SubmitButton>
            </div>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold text-brand-navy">KW ręczne — czekamy na fakturę</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Gdy wypłacasz KW, a jeszcze nie ma jej w eFitness, wpisz kwotę tutaj. Dopóki nie połączysz wpisu z KW z eFitness, zmniejsza on gotówkę dnia.
        </p>
        {manualKwEntries.length === 0 ? (
          <p className="text-sm text-zinc-500">Brak wpisów.</p>
        ) : (
          <div className="flex flex-col divide-y divide-zinc-100">
            {manualKwEntries.map((m) => {
              const matching = kwCandidates.filter((c) => Math.abs(Math.abs(c.value) - m.amount) < 0.005);
              return (
                <div key={m.id} className="flex flex-col gap-2 py-2.5">
                  <p className="text-sm font-semibold text-brand-navy">
                    {money(m.amount)}
                    {m.note ? <span className="font-normal text-zinc-500"> · {m.note}</span> : null}
                  </p>
                  {m.linked_transaction_id ? (
                    <p className="text-xs font-semibold text-emerald-700">✓ połączono z KW z eFitness</p>
                  ) : matching.length === 0 ? (
                    <p className="text-xs font-semibold text-amber-700">Czeka na fakturę — gdy KW pojawi się w eFitness o tej kwocie, połączysz ją tutaj.</p>
                  ) : (
                    <form action={linkManualKw} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="date" value={date} />
                      <select name="transaction_id" required defaultValue="" className={`${INPUT} !w-auto flex-1`}>
                        <option value="" disabled>
                          Wybierz KW z eFitness…
                        </option>
                        {matching.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.transaction_date} · {c.full_number} · {money(Math.abs(c.value))}
                          </option>
                        ))}
                      </select>
                      <SubmitButton className="rounded-xl bg-brand-orange-cta px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-orange-dark disabled:opacity-50">
                        Połącz
                      </SubmitButton>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <form action={addManualKw} className="mt-3 flex flex-col gap-2 rounded-xl bg-zinc-50 p-3">
          <input type="hidden" name="date" value={date} />
          <input type="number" step="0.01" min="0.01" name="amount" required inputMode="decimal" placeholder="Kwota KW (zł)" className={INPUT} />
          <input type="text" name="note" placeholder="Za co / kto (opcjonalnie)" className={INPUT} />
          <SubmitButton className="self-start rounded-xl bg-brand-orange-cta px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-orange-dark disabled:opacity-50">
            Dodaj KW — czekamy na fakturę
          </SubmitButton>
        </form>
      </Card>

      {isClosed ? (
        <Card className="bg-emerald-50 text-center">
          <p className="font-semibold text-emerald-700">Dzień zamknięty — RD {day?.rd_number}</p>
        </Card>
      ) : closeCounted ? (
        <form action={closeCashDay}>
          <input type="hidden" name="date" value={date} />
          {!employee && <EmployeePicker shiftEmployees={shiftEmployees} />}
          <SubmitButton className="w-full rounded-xl bg-brand-orange-cta px-4 py-3 text-sm font-bold text-white hover:bg-brand-orange-dark disabled:opacity-50">
            Zamknij dzień
          </SubmitButton>
        </form>
      ) : (
        <p className="text-center text-sm text-zinc-500">Zapisz liczenie na zamknięcie, żeby móc zamknąć dzień.</p>
      )}
    </div>
  );
}

function EmployeePicker({ shiftEmployees }: { shiftEmployees: { id: string; name: string }[] }) {
  return (
    <select name="employee_id" required defaultValue="" className={`${INPUT} mb-2`}>
      <option value="" disabled>
        Kto liczy?
      </option>
      {shiftEmployees.map((e) => (
        <option key={e.id} value={e.id}>
          {e.name}
        </option>
      ))}
    </select>
  );
}

function CountCard({
  slot,
  date,
  count,
  expected,
  isClosed,
  employee,
  shiftEmployees,
}: {
  slot: CashCountSlot;
  date: string;
  count: CashCount | undefined;
  expected: number | null;
  isClosed: boolean;
  employee: SessionEmployee | null;
  shiftEmployees: { id: string; name: string }[];
}) {
  if (count) {
    const ok = count.difference === 0;
    return (
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={LABEL}>{CASH_COUNT_SLOT_LABELS[slot]}</p>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
            {ok ? "zgadza się" : `różnica ${count.difference > 0 ? "+" : ""}${money(count.difference)}`}
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-500">
          policzono <span className="font-semibold text-brand-navy">{money(count.counted)}</span> · oczekiwano{" "}
          <span className="font-semibold text-brand-navy">{money(count.expected)}</span>
        </p>
        {count.explanation && <p className="mt-1 text-sm text-zinc-700">„{count.explanation}”</p>}
      </Card>
    );
  }

  if (isClosed) return null;

  return (
    <Card>
      <p className={`${LABEL} mb-2`}>{CASH_COUNT_SLOT_LABELS[slot]}</p>
      {expected !== null && (
        <div className="mb-2.5 rounded-xl bg-blue-50 px-3.5 py-2.5 text-center">
          <p className="text-xs font-semibold text-brand-navy">Powinno być teraz w kasetce</p>
          <p className="text-xl font-black text-brand-navy">{money(expected)}</p>
          {slot === "close" && (
            <p className="mt-1 text-[11px] text-brand-navy">Orientacyjnie — dokładną kwotę z kaucjami zobaczysz po wpisaniu sumy z terminala niżej.</p>
          )}
        </div>
      )}
      <form action={saveCashCount} className="flex flex-col gap-2.5">
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="slot" value={slot} />
        {slot !== "close" && (
          <>
            <p className="text-xs text-zinc-500">Policz gotówkę w kasie. Jeśli zgadza się z kwotą powyżej, potwierdź jednym kliknięciem.</p>
            <button
              type="submit"
              name="confirm"
              value="1"
              className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
            >
              ✓ Zgadza się — {money(expected ?? 0)}
            </button>
            <details className="rounded-xl border border-zinc-200 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-700">Nie zgadza się — wpisz policzoną kwotę</summary>
              <div className="mt-2.5 flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-700">Gotówka w szufladzie</label>
                <input type="number" step="0.01" name="counted" inputMode="decimal" className={INPUT} />
              </div>
            </details>
          </>
        )}
        {slot === "close" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-zinc-700">Gotówka w szufladzie</label>
          <p className="text-xs text-zinc-500">Policz fizycznie banknoty i monety w kasie, i wpisz ile faktycznie naliczyłaś/eś.</p>
          <input type="number" step="0.01" name="counted" required inputMode="decimal" className={INPUT} />
        </div>
        )}
        {slot === "close" && (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-700">Suma z wydruku terminala</label>
              <p className="text-xs text-zinc-500">
                Kwota &quot;SUMA&quot; z raportu dobowego terminala płatniczego (wszystkie płatności kartą dziś, łącznie z kaucjami za butelki płaconymi
                kartą).
              </p>
              <input type="number" step="0.01" name="terminal_total" required inputMode="decimal" className={INPUT} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-700">Suma z raportu fiskalnego dobowego (opcjonalnie)</label>
              <p className="text-xs text-zinc-500">Kwota sprzedaży z wydruku dobowego z kasy fiskalnej (FAWAG BOX) — do porównania z systemem.</p>
              <input type="number" step="0.01" name="fiscal_daily_total" inputMode="decimal" className={INPUT} />
            </div>
          </>
        )}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-zinc-700">Wyjaśnienie</label>
          <p className="text-xs text-zinc-500">Tylko jeśli policzona kwota nie zgadza się z oczekiwaną — inaczej zostaw puste.</p>
          <input type="text" name="explanation" placeholder="np. KW czeka na wpis w eFitness" className={INPUT} />
        </div>
        {!employee && <EmployeePicker shiftEmployees={shiftEmployees} />}
        <SubmitButton className="self-start rounded-xl bg-brand-orange-cta px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-orange-dark disabled:opacity-50">
          Zapisz
        </SubmitButton>
      </form>
    </Card>
  );
}

function shiftDate(date: string, days: number): string {
  const d = new Date(date + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
