-- Trening próbny (0 zł) dla nowego klienta — promocja. Stawka w snapshot = 0,
-- więc taki trening nie wchodzi do kwoty do rozliczenia; flaga służy do
-- oznaczenia w widoku.
alter table personal_training_session add column is_trial boolean not null default false;
