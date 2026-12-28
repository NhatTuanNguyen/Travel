-- READ-ONLY staging helper, before migration 009. Not a migration.
-- Returns ONLY trip IDs with an invalid financial array/amount or an aggregate
-- over the JS safe integer limit. Zero rows = this preflight passes.
-- Do not automatically rewrite historical amounts; investigate any returned ID.
with documents as (
  select id,
    doc->'expenses' as expenses,
    doc->'payments' as payments
  from public.trips
),
entries as (
  select id, entry
  from documents
  cross join lateral jsonb_array_elements(
    (case when jsonb_typeof(expenses)='array' then expenses else '[]'::jsonb end)
    ||
    (case when jsonb_typeof(payments)='array' then payments else '[]'::jsonb end)
  ) as entry
),
totals as (
  select id,
    coalesce(bool_or(case when jsonb_typeof(entry->'amount')='number'
      then (entry->>'amount')::numeric not between 1 and 9007199254740991
        or trunc((entry->>'amount')::numeric)<>(entry->>'amount')::numeric
      else true end),false) as invalid_amount,
    sum(case when jsonb_typeof(entry->'amount')='number'
      then (entry->>'amount')::numeric else 0 end) as exposure
  from entries
  group by id
)
select d.id as trip_id,
  case
    when jsonb_typeof(d.expenses) is distinct from 'array'
      or jsonb_typeof(d.payments) is distinct from 'array' then 'invalid financial array'
    when t.invalid_amount then 'invalid amount'
    else 'aggregate exceeds safe integer'
  end as reason
from documents d
left join totals t using (id)
where jsonb_typeof(d.expenses) is distinct from 'array'
  or jsonb_typeof(d.payments) is distinct from 'array'
  or coalesce(t.invalid_amount,false)
  or coalesce(t.exposure,0)>9007199254740991
order by d.id;
