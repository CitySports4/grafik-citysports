-- Wpis ustawiony automatycznie przez regułę "wszystkie zadania zrobione" (gotowe).
alter table marketing_content add column if not exists auto_status boolean not null default false;

-- Rodzaj zadań z wpisem, które nie miały go po tytule/formie (zakres: tytuł + format).
update marketing_task t set kind = x.kind
from (
  select t2.id,
    case
      when t2.title ilike '%nagra%' and t2.title ilike '%opublik%' then 'nagrac_opublikowac'
      when t2.title ilike '%nagra%' and c.format = 'story' then 'nagrac_opublikowac'
      when t2.title ilike '%nagra%' then 'nagrac'
      when t2.title ilike '%opublik%' or t2.title ilike 'wyślij%' then 'opublikowac'
      when t2.title ilike '%zmontow%' or t2.title ilike '%zmontuj%' then 'zmontowac'
      when t2.title ilike '%przygotow%' or t2.title ilike '%przygotuj%' then 'przygotowac'
      else null
    end as kind
  from marketing_task t2
  join marketing_content c on c.id = t2.content_id
  where t2.kind is null and t2.content_id is not null
) x
where x.id = t.id and x.kind is not null;
