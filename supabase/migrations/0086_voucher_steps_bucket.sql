-- Bucket na zrzuty kroków instrukcji vouchery (odczyt publiczny, zapis tylko z serwera).
insert into storage.buckets (id, name, public)
values ('voucher-steps', 'voucher-steps', true)
on conflict (id) do nothing;
