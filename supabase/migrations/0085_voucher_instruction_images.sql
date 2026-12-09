-- Zrzuty ekranu przy krokach instrukcji vouchery (tylko ścieżki do public/vouchers/steps/).
alter table voucher_instructions
  add column if not exists images text[] not null default '{}';

update voucher_instructions set images = array['/vouchers/steps/sprzedaz-bar-vouchery.jpg']
  where kind = 'fitness' and stage = 'sprzedaz' and step_no = 1;
update voucher_instructions set images = array['/vouchers/steps/sprzedaz-bar-vouchery.jpg', '/vouchers/steps/korty-sprzedaz-koszyk-rabat.jpg']
  where kind = 'korty' and stage = 'sprzedaz' and step_no = 1;
update voucher_instructions set images = array['/vouchers/steps/fitness-aktywacja-2a.jpg', '/vouchers/steps/fitness-aktywacja-2b.jpg']
  where kind = 'fitness' and stage = 'aktywacja' and step_no = 2;
update voucher_instructions set images = array['/vouchers/steps/fitness-aktywacja-3.jpg']
  where kind = 'fitness' and stage = 'aktywacja' and step_no = 3;
update voucher_instructions set images = array['/vouchers/steps/korty-aktywacja-' || step_no || '.jpg']
  where kind = 'korty' and stage = 'aktywacja' and step_no between 1 and 5;
