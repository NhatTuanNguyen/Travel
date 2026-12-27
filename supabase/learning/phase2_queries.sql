-- Run as DB owner against a local/test database after 001, 002, 003 and the seed.
-- 1. Trips by member (PK/FK join)
select t.id,t.name,m.display_name,
  case when m.member_key=t.owner_key then 'owner' else 'member' end as role
from vivu.trips t join vivu.trip_members m on m.trip_id=t.id
where t.id='00000000-0000-4000-8000-000000000101' and not m.is_removed
order by m.source_order;

-- 2. Expense total vs trip budget (pre-aggregate before joining)
select t.name,t.budget_vnd,coalesce(s.spent,0) as spent_vnd,
  t.budget_vnd-coalesce(s.spent,0) as remaining_vnd
from vivu.trips t left join (
  select trip_id,sum(amount_vnd) spent from vivu.expenses group by trip_id
) s on s.trip_id=t.id
where t.id='00000000-0000-4000-8000-000000000101';

-- 3. GROUP BY category, including categories with zero spend
select c.label,count(e.expense_key) as expense_count,coalesce(sum(e.amount_vnd),0) as spent_vnd
from vivu.expense_categories c left join vivu.expenses e
  on e.category_code=c.code and e.trip_id='00000000-0000-4000-8000-000000000101'
group by c.code,c.label order by spent_vnd desc,c.code;

-- 4. Balance: positive should receive, negative owes; include removed members.
-- Aggregate each stream independently to avoid multiplying rows via joins.
with movements as (
  select trip_id,payer_key as member_key,amount_vnd as delta from vivu.expenses
  union all select trip_id,member_key,-amount_vnd from vivu.expense_shares
  union all select trip_id,from_key,amount_vnd from vivu.settlements
  union all select trip_id,to_key,-amount_vnd from vivu.settlements
), net as (
  select trip_id,member_key,sum(delta) as balance from movements group by trip_id,member_key
)
select m.display_name,coalesce(net.balance,0) as net_vnd
from vivu.trip_members m
left join net on net.trip_id=m.trip_id and net.member_key=m.member_key
where m.trip_id='00000000-0000-4000-8000-000000000101'
order by m.source_order;

-- 5. Day itinerary; untimed events last
select name,activity_time,place,note from vivu.activities
where trip_id='00000000-0000-4000-8000-000000000101' and activity_date='2027-01-10'
order by activity_time nulls last,source_order;

-- 6. Reconciliation: JSON vs normalized totals, record counts and versions
select t.id, (t.doc->>'version')::integer as legacy_version, n.version,
  jsonb_array_length(t.doc->'members') as legacy_members,
  (select count(*) from vivu.trip_members m where m.trip_id=t.id) as projected_members,
  jsonb_array_length(t.doc->'events') as legacy_activities,
  (select count(*) from vivu.activities a where a.trip_id=t.id) as projected_activities,
  jsonb_array_length(t.doc->'expenses') as legacy_expenses,
  (select count(*) from vivu.expenses e where e.trip_id=t.id) as projected_expenses,
  coalesce((select sum((e->>'amount')::bigint) from jsonb_array_elements(t.doc->'expenses') e),0) as legacy_spent,
  coalesce((select sum(amount_vnd) from vivu.expenses e where e.trip_id=t.id),0) as projected_spent,
  jsonb_array_length(t.doc->'payments') as legacy_payments,
  (select count(*) from vivu.settlements s where s.trip_id=t.id) as projected_payments
from public.trips t left join vivu.trips n on t.id=n.id;
