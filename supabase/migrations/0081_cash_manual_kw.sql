-- KW ręczne: wpis z kwotą (czekamy na fakturę), dopięty do transakcji z eFitness po jej pojawieniu się.
create table if not exists cash_manual_kw (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  amount numeric(10, 2) not null check (amount > 0),
  note text not null default '',
  linked_transaction_id uuid null references efitness_transactions(id) on delete set null,
  created_by_employee_id uuid null references employee(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table cash_manual_kw enable row level security;
