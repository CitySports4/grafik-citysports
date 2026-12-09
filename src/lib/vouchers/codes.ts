// Kody i daty vouchera — spec docs/vouchery.md, pkt 2 (kreator) i 3.
// Alfabet bez znaków mylących (bez 0, O, 1, I, L), żeby kod dało się bez
// pomyłki przepisać z wydruku do eFitness/PlayMore.

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const FITNESS_PREFIX_BY_NAME: Record<string, string> = {
  "Open na Start": "ONS",
  "4 wejścia": "4W",
  "Open 30 dni": "O30",
  "Open 90 dni": "O90",
  "Open 180 dni": "O180",
  "Senior 60+ 4 wejścia": "S4W",
  "Senior 60+ Open poranki": "SPO",
  "Senior 60+ Open cały dzień": "SOC",
};

export const KORTY_SPORTS = [
  { key: "BAD", label: "Badminton", male: "badmintona", prefix: "BAD" },
  { key: "SQ", label: "Squash", male: "squasha", prefix: "SQ" },
  { key: "TS", label: "Tenis stołowy", male: "tenisa stołowego", prefix: "TS" },
] as const;

export const KORTY_AMOUNTS = [50, 100, 150, 200, 250, 300] as const;

/** Stała cena artykułu „VOUCHER NA KORTY” w eFitness — od niej liczy się rabat. */
export const KORTY_ARTICLE_PRICE = 300;

export function randomChars(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

/** Fitness: F + skrót karnetu + 5 znaków, np. FO30K7MPX. */
export function fitnessCode(prefix: string): string {
  return `F${prefix}${randomChars(5)}`;
}

/** Korty: skrót sportu + kwota + 4 znaki, np. BAD100XK7P. */
export function kortyCode(sportPrefix: string, amount: number): string {
  return `${sportPrefix}${amount}${randomChars(4)}`;
}

/** Dzisiejsza data (yyyy-mm-dd) + 3 miesiące; dzień obcinany do długości miesiąca. */
export function expiryKey(todayKey: string): string {
  const [y, m, d] = todayKey.split("-").map(Number);
  const targetMonthIndex = m - 1 + 3;
  const lastDay = new Date(Date.UTC(y, targetMonthIndex + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  const date = new Date(Date.UTC(y, targetMonthIndex, day));
  return date.toISOString().slice(0, 10);
}

/** yyyy-mm-dd → dd.mm.rrrr */
export function formatPlDate(key: string): string {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y}`;
}
