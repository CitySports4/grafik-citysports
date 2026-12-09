# Vouchery w Grafiku — specyfikacja (wersja 3, 9.12.2026)

Cel: recepcja sprzedaje voucher prezentowy przy kliencie w ok. 1–2 min i od razu go wręcza (wydruk A4). **Aktywację kodu** w eFitness (fitness) albo PlayMore (korty) robi później, gdy klient wyjdzie. Grafik prowadzi krok po kroku, zależnie od typu vouchera.

Pliki dołączone do tej specyfikacji:
- `vouchery-szablon-fitness.html`, `vouchery-szablon-korty.html` — szablony wydruku (kopie 1:1 szablonu z eFitness, zmieniona tylko treść),
- `voucher-logo-ciemne.png` — logo na ciemne tło.

## 0. Przebieg
1. **Typ:** Fitness albo Korty.
2. **Sprzedaż (przy kliencie):** Grafik mówi, co nabić w eFitness (kasa „Sprzedaż → Bar”). Pracownik potwierdza „Klient zapłacił”.
3. **Voucher (przy kliencie):** Grafik **sam nadaje kod** i drukuje voucher. Pracownik wręcza.
4. **Aktywacja (po wyjściu klienta):** voucher ma status **„Do aktywacji”**. Pracownik otwiera go i przechodzi kroki, które zakładają **ten sam kod** w eFitness albo PlayMore (oba systemy przyjmują własny tekst kodu). Klika „Aktywowany”.

## 1. Gdzie w Grafiku
- Nowa zakładka **„Vouchery”**, role: recepcja i admin (nie w /marketing).
- Widoki: **„Sprzedaj voucher”** (kreator) i **„Lista voucherów”**.
- **Badge „Do aktywacji”** przy zakładce (liczba), baner na liście; voucher nieaktywowany > 24 h wyróżniony.

## 2. Kreator „Sprzedaj voucher”
**Krok 1 — typ i wariant**
- Fitness: karnet z katalogu (tabela `voucher_types`, 8 pozycji — seed niżej).
- Korty: sport (Badminton / Squash / Tenis stołowy) + kwota (50 / 100 / 150 / 200 / 250 / 300 zł).

**Krok 2 — sprzedaż w eFitness** (checkboxy; „Dalej” po odhaczeniu)
- Fitness: „eFitness → Sprzedaż → Bar → kategoria **VOUCHERY** → **{artykul}** ({cena} zł), bez rabatu → Zapłać.”
- Korty: „eFitness → Sprzedaż → Bar → kategoria **VOUCHERY** → **VOUCHER NA KORTY** (300 zł) → w koszyku rozwiń pozycję → **Rabat kwotowy: {rabat} zł** (= 300 − kwota) → sprawdź „Razem” = {kwota} zł → Zapłać.”
- Ostatni checkbox: „Klient zapłacił”.

**Krok 3 — voucher do ręki**
- Kod generuje Grafik, unikalny w `vouchers`, bez znaków mylących (bez 0, O, 1, I, L):
  - Fitness: `F` + skrót karnetu + 5 znaków, np. `FO30K7MPX`. Skróty: Open na Start `ONS`, 4 wejścia `4W`, Open 30 dni `O30`, Open 90 dni `O90`, Open 180 dni `O180`, Senior 4 wejścia `S4W`, Senior Open poranki `SPO`, Senior Open cały dzień `SOC`.
  - Korty: skrót sportu + kwota + 4 znaki, np. `BAD100XK7P` (`BAD`, `SQ`, `TS`).
- Data ważności = dziś + 3 miesiące (format DD.MM.RRRR).
- Wydruk z szablonu (pkt 4), przycisk „Drukuj” (`window.print()`).
- „Wydrukowane i wręczone” → zapis w `vouchers` ze statusem `do_aktywacji`; komunikat „Aktywuj kod, gdy klient wyjdzie” + przycisk „Aktywuj teraz”.

## 3. Aktywacja (po wyjściu klienta)
Lista → voucher `do_aktywacji` → **„Aktywuj”** → kroki z podstawionymi danymi; kod z przyciskiem „Kopiuj”.

**Fitness (eFitness):**
1. Marketing → Promocje sprzedaży → **Promocje karnetów**.
2. Przy promocji **„{promocja}”** kliknij ⚙ → **Kody promocyjne** → **„+”** (prawy górny róg).
3. **Typ: Własny** · **Kod: {kod}** · **Liczba użyć w ramach jednego kodu: 1** · prefiks pusty → **Zapisz**.
4. Sprawdź, że kod jest na liście kodów tej promocji.

**Korty (PlayMore Manager):**
1. **Kody rabatowe** → **„+ Dodaj kod rabatowy”**.
2. **Kod rabatowy: {kod}** · Typ rabatu: **Kwota (zł)** · Wartość: **{kwota}** · zaznacz **„Tryb voucher (pojemnościowy)”**.
3. Grupa cennikowa: **{sport} od 16.11** · Cennik: **Standard**. Nie zaznaczaj „Kod na karnety”.
4. **Kod ważny do: {data_waznosci} 23:59**. Limit użyć pusty; **nie** zaznaczaj „Jednorazowego użytku” ani „Limit na osobę”.
5. Sprawdź podgląd → **„Utwórz kod rabatowy”**.

Ostatni checkbox „Kod założony” → status `aktywny`, zapis `activated_at`, `activated_by`.

## 4. Wydruk
- Szablony: `vouchery-szablon-fitness.html` i `vouchery-szablon-korty.html` — **wygląd 1:1, nie przerabiać**. Podstawić: `{KARNET}` (fitness, np. „OPEN 30 DNI”), `{SPORT}` (np. „BADMINTON”), `{SPORT_MALE}` (np. „badmintona”, „squasha”, „tenisa stołowego”), `{KWOTA}`, `{KOD}`, `{DATA_WAZNOSCI}`.
- Rozmiary w szablonach są ×1,42 (generator PDF eFitness pomniejsza stronę do ~0,705). W druku z przeglądarki: kontener z `zoom: 0.70`, `@page { size: A4; margin: 0 }`, `print-color-adjust: exact` — całość musi zmieścić się na **1 stronie A4** (zgięcie na środku).
- Logo: plik `voucher-logo-ciemne.png` → `public/`, podmienić `src` logo w obu szablonach (zamiast adresu statics.efitness.com.pl).

## 5. Lista voucherów
- Kolumny: data sprzedaży, typ, karnet/sport, kwota, kod, ważny do, sprzedał, status, aktywował.
- Statusy: `do_aktywacji` → `aktywny` → `wykorzystany` (ręcznie) / `wygasł` (auto po dacie) / `anulowany` (zwrot, z powodem; przypomnienie: usuń kod w eFitness/PlayMore).
- Filtry: „Do aktywacji”, „Wygasa w 14 dni”. Akcje: „Drukuj ponownie”, „Wymień sport” (korty, status `aktywny`, przed użyciem: nowy kod z Grafiku + instrukcja: usuń stary kod w PlayMore, załóż nowy na tę samą kwotę i datę).
- Podsumowanie miesiąca: liczba i suma sprzedanych (tylko agregaty).

## 6. Baza (Supabase) — migracja + RLS od razu
- `voucher_types`: typ (`fitness`/`korty`), nazwa, skrót do kodu, artykuł w eFitness, cena, promocja w eFitness, aktywny, kolejność.
  Seed fitness (nazwa → artykuł eFitness → cena → promocja eFitness):
  - Open na Start → VOUCHER FITNESS – OPEN NA START → 159 → VOUCHER - OPEN NA START
  - 4 wejścia → VOUCHER FITNESS – 4 WEJŚCIA → 119 → VOUCHER - 4 WEJŚCIA
  - Open 30 dni → VOUCHER FITNESS – OPEN 30 DNI → 229 → VOUCHER - OPEN 30 DNI
  - Open 90 dni → VOUCHER FITNESS – OPEN 90 DNI → 569 → VOUCHER - OPEN 90 DNI
  - Open 180 dni → VOUCHER FITNESS – OPEN 180 DNI → 1050 → VOUCHER - OPEN 180 DNI
  - Senior 60+ 4 wejścia → VOUCHER FITNESS – SENIOR 60+ 4 WEJŚCIA → 89 → VOUCHER - SENIOR 60+ 4 WEJŚCIA
  - Senior 60+ Open poranki → VOUCHER FITNESS – SENIOR 60+ OPEN PORANKI → 125 → VOUCHER - SENIOR 60+ OPEN PORANKI
  - Senior 60+ Open cały dzień → VOUCHER FITNESS – SENIOR 60+ OPEN CAŁY DZIEŃ → 159 → VOUCHER - SENIOR 60+ OPEN CAŁY DZIEŃ
  Korty: artykuł VOUCHER NA KORTY (300 zł, rabat kwotowy do kwoty), kwoty 50–300 co 50; grupy PlayMore: „Badminton od 16.11”, „Squash od 16.11”, „Tenis stołowy od 16.11”, cennik „Standard”.
- `voucher_instructions`: typ, etap (`sprzedaz` / `aktywacja`), nr kroku, treść z placeholderami `{artykul}`, `{cena}`, `{kwota}`, `{rabat}`, `{sport}`, `{promocja}`, `{kod}`, `{data_waznosci}` — seed = kroki z pkt 2–3; **edycja przez admina w Grafiku** (bez wdrożenia).
- `vouchers`: voucher_type_id, sport, kwota, kod (unique), sold_at, sold_by, expires_at, status, activated_at, activated_by, status_changed_at, notatka. **Bez danych kupującego i obdarowanego** (pola Dla/Od na wydruku zostają puste, do długopisu).
- RLS: recepcja/admin — `vouchers` odczyt i zapis; `voucher_types`, `voucher_instructions` — edycja tylko admin.

## 7. Poza zakresem
- Automatyczne zakładanie kodów w eFitness/PlayMore (brak API do tego) — robi pracownik wg kroków.
- Sprzedaż online — aplikacja eFitness (vouchery w aplikacji, niezależnie od Grafiku).

## 8. Odbiór
- Kreator sprzedaży: kroki 1–3 bez przeszkód; wydruk 1 strona A4 z logo, kodem i datą.
- Aktywacja fitness i korty przechodzi do końca; badge znika po aktywacji.
- Admin zmienia treść kroku bez wdrożenia.
- Brak danych osobowych w bazie; RLS na nowych tabelach.

---

## Status wdrożenia (dev)

Zrobione w kodzie:
- `supabase/migrations/0084_vouchers.sql` — tabele `voucher_types`, `voucher_instructions`, `vouchers`, RLS włączone, seed (8 karnetów fitness, 3 sporty na korty, kroki sprzedaży i aktywacji). Zastosowana w bazie (projekt onengeomhjlitaeedcfe): 11 typów, 11 kroków, RLS włączone, `vouchers` puste.
- `src/lib/vouchers/` — kody i daty (`codes.ts`), podstawianie szablonów i kroków (`fill.ts`), szablony wydruku jako moduł TS (`templates.ts`, logo z `public/`), rola (`access.ts`: recepcja i admin).
- `src/app/(app)/vouchery/` — lista z filtrami i podsumowaniem miesiąca, kreator „Sprzedaj voucher” (`nowy/`), aktywacja i akcje (`[id]/`), ponowny wydruk (`[id]/wydruk`), akcje serwerowe (`actions.ts`).
- Nawigacja: zakładka „Vouchery” z liczbą vouchery do aktywacji (recepcja i admin).

Decyzje w kodzie:
- Statusy w bazie bez polskich znaków; w interfejsie po polsku.
- „Wygasł” wyliczany z daty ważności (nie zapisywany w bazie).
- „Wymień sport”: stary kod → `anulowany` z notatką „wymieniony na {kod}”, nowy kod to osobny rekord.
- Szablony HTML z `src/lib/vouchers/templates/` zastąpione modułem `templates.ts` (pliki `.html` usunięte z repo).

Nie zrobione:
- Ekran edycji kroków instrukcji dla admina (kroki edytowalne w bazie, UI jeszcze nie ma).
- Test na żywo w przeglądarce (lokalnie, `npm run dev`, logowanie przez użytkownika).
- Testowe kody nie są zakładane w eFitness/PlayMore — kroki aktywacji tylko do przeklikania w Grafiku.

Podsumowanie do tablicy statusu:
> Vouchery: kod i UI gotowe na dev (kreator, lista, aktywacja, wydruk), migracja 0084 czeka na zastosowanie i test lokalny.
