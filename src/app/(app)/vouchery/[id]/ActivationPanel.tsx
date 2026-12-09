"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/components/Card";
import { Banner } from "@/components/Banner";
import { markActivated, markUsed, cancelVoucher, exchangeSport } from "../actions";
import { StepImages } from "../StepImages";

type Props = {
  voucherId: string;
  status: "do_aktywacji" | "aktywny" | "wykorzystany" | "wygasl" | "anulowany";
  code: string;
  kind: "fitness" | "korty";
  currentSport: string | null;
  steps: { text: string; images: string[] }[];
  sportOptions: { key: string; label: string }[];
};

export function ActivationPanel({ voucherId, status, code, kind, currentSport, steps, sportOptions, base }: Props & { base: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [codeCreated, setCodeCreated] = useState(false);
  const [cancelNote, setCancelNote] = useState("");
  const [newSport, setNewSport] = useState<string>(sportOptions.find((s) => s.key !== currentSport)?.key ?? "");

  function run(action: () => Promise<void>, ok: string) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        await action();
        setMessage(ok);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Nie udało się wykonać operacji.");
      }
    });
  }

  async function copyCode() {
    await navigator.clipboard.writeText(code);
    setCodeCopied(true);
  }

  const canExchange = kind === "korty" && status === "aktywny";

  return (
    <div className="flex flex-col gap-4">
      {error && <Banner variant="error">{error}</Banner>}
      {message && <Banner variant="success">{message}</Banner>}

      {status === "do_aktywacji" && (
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="font-bold text-brand-navy">Aktywacja kodu</h2>
            <p className="mt-1 text-sm text-zinc-600">
              Wykonaj kroki w {kind === "fitness" ? "eFitness" : "PlayMore Manager"} i zakończ, gdy kod jest założony.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-lg font-bold text-brand-navy">{code}</span>
            <button
              type="button"
              onClick={copyCode}
              className="min-h-11 rounded-xl bg-zinc-100 px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-200"
            >
              {codeCopied ? "Skopiowano" : "Kopiuj"}
            </button>
          </div>

          <ol className="flex flex-col gap-2 text-sm text-brand-navy">
            {steps.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-orange text-xs font-bold text-white">
                  {i + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>{step.text}</span>
                  <StepImages images={step.images} />
                </span>
              </li>
            ))}
          </ol>

          <label className="flex cursor-pointer items-start gap-3 text-sm text-brand-navy">
            <input
              type="checkbox"
              checked={codeCreated}
              onChange={(e) => setCodeCreated(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand-orange"
            />
            <span>Kod założony</span>
          </label>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!codeCreated || pending}
              onClick={() => run(() => markActivated(voucherId), "Voucher aktywowany.")}
              className="min-h-11 rounded-xl bg-brand-orange-cta px-6 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Aktywowany
            </button>
          </div>
        </Card>
      )}

      {status === "aktywny" && (
        <Card className="flex flex-col gap-3">
          <p className="text-sm text-zinc-700">Voucher jest aktywny. Oznacz jako wykorzystany, gdy klient go użyje.</p>
          <div>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => markUsed(voucherId), "Oznaczono jako wykorzystany.")}
              className="min-h-11 rounded-xl bg-zinc-100 px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-200 disabled:opacity-50"
            >
              Oznacz jako wykorzystany
            </button>
          </div>
        </Card>
      )}

      {canExchange && (
        <Card className="flex flex-col gap-3">
          <h2 className="font-bold text-brand-navy">Wymień sport</h2>
          <p className="text-sm text-zinc-600">
            Stary kod zostanie anulowany z notatką. Przed użyciem usuń stary kod w PlayMore i załóż nowy na tę samą kwotę i datę.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={newSport}
              onChange={(e) => setNewSport(e.target.value)}
              className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm"
            >
              {sportOptions
                .filter((s) => s.key !== currentSport)
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={pending || !newSport}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    const result = await exchangeSport(voucherId, newSport);
                    router.push(`${base}/${result.id}`);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Nie udało się wymienić sportu.");
                  }
                })
              }
              className="min-h-11 rounded-xl bg-zinc-100 px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-200 disabled:opacity-50"
            >
              Wymień
            </button>
          </div>
        </Card>
      )}

      {(status === "do_aktywacji" || status === "aktywny") && (
        <Card className="flex flex-col gap-3">
          <h2 className="font-bold text-brand-navy">Anuluj voucher</h2>
          <p className="text-sm text-zinc-600">Np. zwrot. Pamiętaj, żeby usunąć kod w eFitness albo PlayMore.</p>
          <input
            value={cancelNote}
            onChange={(e) => setCancelNote(e.target.value)}
            placeholder="Powód"
            className="min-h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <div>
            <button
              type="button"
              disabled={pending || !cancelNote.trim()}
              onClick={() => run(() => cancelVoucher(voucherId, cancelNote), "Voucher anulowany.")}
              className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Anuluj voucher
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
