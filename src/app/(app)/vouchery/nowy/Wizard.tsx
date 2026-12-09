"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Card } from "@/components/Card";
import { Banner } from "@/components/Banner";
import { KORTY_AMOUNTS, KORTY_ARTICLE_PRICE, KORTY_SPORTS, formatPlDate } from "@/lib/vouchers/codes";
import { fillVoucherTemplate, fillInstructionText, type VoucherKind } from "@/lib/vouchers/fill";
import type { InstructionRow, VoucherTypeRow } from "../data";
import { draftVoucher, saveVoucher, type VoucherDraft } from "../actions";
import { PrintSheet } from "../PrintSheet";
import { StepImages } from "../StepImages";

type Props = {
  types: VoucherTypeRow[];
  fitnessSteps: InstructionRow[];
  kortySteps: InstructionRow[];
};

type Step = 1 | 2 | 3 | 4;

// Ostatni checkbox kroku 2 jest stały (spec pkt 2): potwierdzenie płatności.
const PAID_CHECKBOX = "Klient zapłacił";

export function VoucherWizard({ types, fitnessSteps, kortySteps, base }: Props & { base: string }) {
  const [step, setStep] = useState<Step>(1);
  const [kind, setKind] = useState<VoucherKind>("fitness");
  const [typeId, setTypeId] = useState<string | null>(null);
  const [sportKey, setSportKey] = useState<string>(KORTY_SPORTS[0].key);
  const [amount, setAmount] = useState<number>(100);
  const [checks, setChecks] = useState<boolean[]>([]);
  const [draft, setDraft] = useState<VoucherDraft | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const fitnessTypes = types.filter((t) => t.kind === "fitness");
  const selectedType = fitnessTypes.find((t) => t.id === typeId) ?? null;
  const sport = KORTY_SPORTS.find((s) => s.key === sportKey) ?? KORTY_SPORTS[0];

  const saleSteps: { text: string; images: string[] }[] =
    kind === "fitness"
      ? fitnessSteps.map((s) => ({
          text: fillInstructionText(s.body, {
            artykul: selectedType?.efitness_article ?? "",
            cena: selectedType?.price ?? "",
          }),
          images: s.images ?? [],
        }))
      : kortySteps.map((s) => ({
          text: fillInstructionText(s.body, {
            rabat: KORTY_ARTICLE_PRICE - amount,
            kwota: amount,
          }),
          images: s.images ?? [],
        }));

  const checklist = [...saleSteps, { text: PAID_CHECKBOX, images: [] as string[] }];
  const allChecked = checklist.length > 0 && checks.length === checklist.length && checks.every(Boolean);

  function chooseKind(next: VoucherKind) {
    setKind(next);
    setTypeId(null);
    setError(null);
  }

  function goToSale() {
    setError(null);
    if (kind === "fitness" && !selectedType) {
      setError("Wybierz karnet.");
      return;
    }
    setChecks(new Array(kind === "fitness" ? fitnessSteps.length + 1 : kortySteps.length + 1).fill(false));
    setStep(2);
  }

  function toggle(index: number) {
    setChecks((prev) => prev.map((v, i) => (i === index ? !v : v)));
  }

  function goToVoucher() {
    setError(null);
    startTransition(async () => {
      try {
        const input =
          kind === "fitness" && selectedType
            ? { kind: "fitness" as const, typeId: selectedType.id }
            : { kind: "korty" as const, sportKey, amount };
        const result = await draftVoucher(input);
        setDraft(result);
        setStep(3);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Nie udało się przygotować vouchera.");
      }
    });
  }

  function markHandedOver() {
    if (!draft) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveVoucher(draft);
        if (result.ok) {
          setSavedId(result.id);
          setStep(4);
        } else {
          setError(result.error);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Nie udało się zapisać vouchera.");
      }
    });
  }

  function restart() {
    setStep(1);
    setTypeId(null);
    setChecks([]);
    setDraft(null);
    setSavedId(null);
    setError(null);
  }

  const printHtml = draft
    ? fillVoucherTemplate(kind, {
        KARNET: kind === "fitness" ? selectedType?.name.toUpperCase() : undefined,
        SPORT: kind === "korty" ? sport.label.toUpperCase() : undefined,
        SPORT_MALE: kind === "korty" ? sport.male : undefined,
        KWOTA: kind === "korty" ? String(amount) : undefined,
        KOD: draft.code,
        DATA_WAZNOSCI: formatPlDate(draft.expiresKey),
      })
    : "";

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-wrap gap-2 text-sm font-semibold text-zinc-500">
        {["Typ i wariant", "Sprzedaż w eFitness", "Voucher do ręki"].map((label, i) => (
          <li key={label} className={step === i + 1 ? "text-brand-navy" : ""}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {error && <Banner variant="error">{error}</Banner>}

      {step === 1 && (
        <Card className="flex flex-col gap-4">
          <div className="flex gap-2">
            {(["fitness", "korty"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => chooseKind(k)}
                className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${
                  kind === k ? "bg-brand-navy text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                }`}
              >
                {k === "fitness" ? "Fitness" : "Korty"}
              </button>
            ))}
          </div>

          {kind === "fitness" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {fitnessTypes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTypeId(t.id)}
                  className={`flex min-h-11 items-center justify-between rounded-xl border-2 px-4 py-3 text-left text-sm ${
                    typeId === t.id ? "border-brand-orange bg-orange-50" : "border-zinc-200 bg-white hover:border-zinc-300"
                  }`}
                >
                  <span className="font-semibold text-brand-navy">{t.name}</span>
                  <span className="font-bold text-zinc-700">{t.price} zł</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-zinc-600">Sport</p>
                <div className="flex flex-wrap gap-2">
                  {KORTY_SPORTS.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSportKey(s.key)}
                      className={`min-h-11 rounded-xl border-2 px-4 text-sm font-semibold ${
                        sportKey === s.key ? "border-brand-orange bg-orange-50 text-brand-navy" : "border-zinc-200 bg-white text-zinc-700"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-zinc-600">Kwota</p>
                <div className="flex flex-wrap gap-2">
                  {KORTY_AMOUNTS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAmount(a)}
                      className={`min-h-11 rounded-xl border-2 px-4 text-sm font-semibold ${
                        amount === a ? "border-brand-orange bg-orange-50 text-brand-navy" : "border-zinc-200 bg-white text-zinc-700"
                      }`}
                    >
                      {a} zł
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={goToSale}
              className="min-h-11 rounded-xl bg-brand-orange-cta px-6 text-sm font-bold text-white hover:opacity-90"
            >
              Dalej
            </button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm text-zinc-600">Wykonaj kroki w eFitness, zaznaczając każdy z nich.</p>
          <ul className="flex flex-col gap-2">
            {checklist.map((item, i) => (
              <li key={i}>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm text-brand-navy">
                  <input
                    type="checkbox"
                    checked={checks[i] ?? false}
                    onChange={() => toggle(i)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-brand-orange"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span>{item.text}</span>
                    <StepImages images={item.images} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-11 rounded-xl px-4 text-sm font-semibold text-zinc-600 hover:bg-zinc-100"
            >
              Wstecz
            </button>
            <button
              type="button"
              onClick={goToVoucher}
              disabled={!allChecked || pending}
              className="min-h-11 rounded-xl bg-brand-orange-cta px-6 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? "Przygotowuję…" : "Dalej"}
            </button>
          </div>
        </Card>
      )}

      {step === 3 && draft && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm text-zinc-600">
            Kod: <span className="font-mono font-bold text-brand-navy">{draft.code}</span> · ważny do {formatPlDate(draft.expiresKey)}
          </p>
          <PrintSheet html={printHtml} />
          <p className="text-sm text-zinc-600">Po wydrukowaniu i wręczeniu klientowi potwierdź poniżej.</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={markHandedOver}
              disabled={pending}
              className="min-h-11 rounded-xl bg-brand-orange-cta px-6 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              {pending ? "Zapisuję…" : "Wydrukowane i wręczone"}
            </button>
          </div>
        </Card>
      )}

      {step === 4 && savedId && (
        <Card className="flex flex-col gap-3">
          <Banner variant="success">Voucher zapisany. Aktywuj kod, gdy klient wyjdzie.</Banner>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={restart}
              className="min-h-11 rounded-xl px-4 text-sm font-semibold text-zinc-600 hover:bg-zinc-100"
            >
              Sprzedaj kolejny
            </button>
            <Link
              href={`${base}/${savedId}`}
              className="inline-flex min-h-11 items-center rounded-xl bg-brand-orange-cta px-6 text-sm font-bold text-white hover:opacity-90"
            >
              Aktywuj teraz
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
