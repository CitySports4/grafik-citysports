-- Vouchery prezentowe (fitness i korty) — spec docs/vouchery.md, wersja 3.
-- Nowe tabele tylko; dostęp idzie przez service_role (lib/supabase.ts), więc
-- RLS włączone bez polityk — ten sam wzorzec co migracja 0076.

create table voucher_types (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fitness', 'korty')),
  name text not null,
  code_prefix text not null,
  efitness_article text not null,
  price numeric(8, 2),
  efitness_promo text,
  active boolean not null default true,
  sort_order integer not null default 0
);

create table voucher_instructions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fitness', 'korty')),
  stage text not null check (stage in ('sprzedaz', 'aktywacja')),
  step_no integer not null,
  body text not null,
  unique (kind, stage, step_no)
);

create table vouchers (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fitness', 'korty')),
  voucher_type_id uuid references voucher_types(id),
  sport text,
  amount numeric(8, 2),
  code text not null unique,
  sold_at timestamptz not null default now(),
  sold_by_employee_id uuid references employee(id) on delete set null,
  expires_at date not null,
  status text not null default 'do_aktywacji' check (status in ('do_aktywacji', 'aktywny', 'wykorzystany', 'wygasl', 'anulowany')),
  activated_at timestamptz,
  activated_by_employee_id uuid references employee(id) on delete set null,
  status_changed_at timestamptz not null default now(),
  note text not null default '',
  replaced_by_id uuid references vouchers(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'fitness' and voucher_type_id is not null) or (kind = 'korty' and sport is not null and amount is not null))
);
create index idx_vouchers_status on vouchers(status);

alter table voucher_types enable row level security;
alter table voucher_instructions enable row level security;
alter table vouchers enable row level security;

insert into voucher_types (kind, name, code_prefix, efitness_article, price, efitness_promo, sort_order) values
  ('fitness', 'Open na Start', 'ONS', 'VOUCHER FITNESS – OPEN NA START', 159, 'VOUCHER - OPEN NA START', 1),
  ('fitness', '4 wejścia', '4W', 'VOUCHER FITNESS – 4 WEJŚCIA', 119, 'VOUCHER - 4 WEJŚCIA', 2),
  ('fitness', 'Open 30 dni', 'O30', 'VOUCHER FITNESS – OPEN 30 DNI', 229, 'VOUCHER - OPEN 30 DNI', 3),
  ('fitness', 'Open 90 dni', 'O90', 'VOUCHER FITNESS – OPEN 90 DNI', 569, 'VOUCHER - OPEN 90 DNI', 4),
  ('fitness', 'Open 180 dni', 'O180', 'VOUCHER FITNESS – OPEN 180 DNI', 1050, 'VOUCHER - OPEN 180 DNI', 5),
  ('fitness', 'Senior 60+ 4 wejścia', 'S4W', 'VOUCHER FITNESS – SENIOR 60+ 4 WEJŚCIA', 89, 'VOUCHER - SENIOR 60+ 4 WEJŚCIA', 6),
  ('fitness', 'Senior 60+ Open poranki', 'SPO', 'VOUCHER FITNESS – SENIOR 60+ OPEN PORANKI', 125, 'VOUCHER - SENIOR 60+ OPEN PORANKI', 7),
  ('fitness', 'Senior 60+ Open cały dzień', 'SOC', 'VOUCHER FITNESS – SENIOR 60+ OPEN CAŁY DZIEŃ', 159, 'VOUCHER - SENIOR 60+ OPEN CAŁY DZIEŃ', 8),
  ('korty', 'Badminton', 'BAD', 'VOUCHER NA KORTY', null, null, 1),
  ('korty', 'Squash', 'SQ', 'VOUCHER NA KORTY', null, null, 2),
  ('korty', 'Tenis stołowy', 'TS', 'VOUCHER NA KORTY', null, null, 3);

insert into voucher_instructions (kind, stage, step_no, body) values
  ('fitness', 'sprzedaz', 1, 'eFitness → Sprzedaż → Bar → kategoria VOUCHERY → {artykul} ({cena} zł), bez rabatu → Zapłać.'),
  ('fitness', 'aktywacja', 1, 'Marketing → Promocje sprzedaży → Promocje karnetów.'),
  ('fitness', 'aktywacja', 2, 'Przy promocji „{promocja}” kliknij ⚙ → Kody promocyjne → „+” (prawy górny róg).'),
  ('fitness', 'aktywacja', 3, 'Typ: Własny · Kod: {kod} · Liczba użyć w ramach jednego kodu: 1 · prefiks pusty → Zapisz.'),
  ('fitness', 'aktywacja', 4, 'Sprawdź, że kod jest na liście kodów tej promocji.'),
  ('korty', 'sprzedaz', 1, 'eFitness → Sprzedaż → Bar → kategoria VOUCHERY → VOUCHER NA KORTY (300 zł) → w koszyku rozwiń pozycję → Rabat kwotowy: {rabat} zł (= 300 − kwota) → sprawdź „Razem” = {kwota} zł → Zapłać.'),
  ('korty', 'aktywacja', 1, 'Kody rabatowe → „+ Dodaj kod rabatowy”.'),
  ('korty', 'aktywacja', 2, 'Kod rabatowy: {kod} · Typ rabatu: Kwota (zł) · Wartość: {kwota} · zaznacz „Tryb voucher (pojemnościowy)”.'),
  ('korty', 'aktywacja', 3, 'Grupa cennikowa: {sport} od 16.11 · Cennik: Standard. Nie zaznaczaj „Kod na karnety”.'),
  ('korty', 'aktywacja', 4, 'Kod ważny do: {data_waznosci} 23:59. Limit użyć pusty; nie zaznaczaj „Jednorazowego użytku” ani „Limit na osobę”.'),
  ('korty', 'aktywacja', 5, 'Sprawdź podgląd → „Utwórz kod rabatowy”.');
