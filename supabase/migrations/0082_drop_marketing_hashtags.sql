-- Usunięcie pola Hashtagi (decyzja 3.12: hashtagi na końcu treści FB/IG).
-- NIE stosować, dopóki kod z main nie przestanie czytać kolumny (po scaleniu gałęzi i wdrożeniu).
alter table marketing_content drop column if exists hashtags;
