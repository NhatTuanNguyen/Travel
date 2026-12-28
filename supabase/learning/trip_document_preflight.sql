-- READ ONLY. Run in Supabase SQL Editor before deploying trip_document_guard.
-- Returns counts only (no trip IDs, member IDs, emails, names or documents).
-- Nonzero counts are legacy fields the new guard would reject if written
-- again. Do not delete/rewrite rows based on these counts; investigate first.
with items as (
  select t.id as trip_id, 'trip'::text as scope, t.doc as item
  from public.trips t
  union all
  select t.id, c.scope, a.item
  from public.trips t
  cross join (values ('members'),('events'),('expenses'),('payments')) c(scope)
  cross join lateral jsonb_array_elements(case
    when jsonb_typeof(t.doc->c.scope)='array' then t.doc->c.scope
    else '[]'::jsonb end) a(item)
),
-- Contract shared by the DB guard and REST validation. Null/missing is
-- allowed only for fields historically optional. Date casts/range, financial
-- relationships and duplicate primary keys are already checked by 003/009.
rules(scope, field, kind, optional, max_length, nonblank, pattern) as (
  values
    ('trip','id','string',false,36,true,null::text),
    ('trip','owner','string',false,100,true,null),
    ('trip','name','string',false,90,true,null),
    ('trip','place','string',false,120,false,null),
    ('trip','start','string',false,10,true,'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    ('trip','end','string',false,10,true,'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    ('trip','budget','number',true,0,false,null),
    ('trip','cover','string',true,50,false,null),
    ('trip','version','number',false,0,false,null),
    ('trip','members','array',false,0,false,null),
    ('trip','events','array',false,0,false,null),
    ('trip','expenses','array',false,0,false,null),
    ('trip','payments','array',false,0,false,null),
    ('members','id','string',false,100,true,'^[A-Za-z0-9_-]+$'),
    ('members','name','string',false,60,true,null),
    ('members','removed','boolean',true,0,false,null),
    ('events','id','string',false,100,true,'^[A-Za-z0-9_-]+$'),
    ('events','name','string',false,90,true,null),
    ('events','date','string',false,10,true,'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    ('events','time','string',true,5,false,'^$|^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    ('events','place','string',true,200,false,null),
    ('events','placeName','string',true,120,false,null),
    ('events','note','string',true,2000,false,null),
    ('expenses','id','string',false,100,true,'^[A-Za-z0-9_-]+$'),
    ('expenses','name','string',false,90,true,null),
    ('expenses','date','string',false,10,true,'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    ('expenses','amount','number',false,0,false,null),
    ('expenses','payer','string',false,100,true,null),
    ('expenses','author','string',false,100,true,null),
    ('expenses','category','string',true,80,false,null),
    ('expenses','people','array',false,0,false,null),
    ('payments','from','string',false,100,true,null),
    ('payments','to','string',false,100,true,null),
    ('payments','amount','number',false,0,false,null)
),
violations as (
  select i.trip_id, i.scope||'.'||r.field as issue
  from items i join rules r using(scope)
  where case
    when r.optional and (i.item->r.field is null or jsonb_typeof(i.item->r.field)='null') then false
    when jsonb_typeof(i.item->r.field) is distinct from r.kind then true
    when r.kind='string' then
      (r.max_length>0 and char_length(i.item->>r.field)>r.max_length)
      or (r.nonblank and btrim(i.item->>r.field)='')
      or (r.pattern is not null and (i.item->>r.field) !~ r.pattern)
    when r.kind='number' then
      (i.item->>r.field)::numeric not between 0 and 9007199254740991
      or (i.item->>r.field)::numeric <> trunc((i.item->>r.field)::numeric)
    else false end
  union all
  select i.trip_id, i.scope||'.item_shape'
  from items i where jsonb_typeof(i.item) is distinct from 'object'
  union all
  select i.trip_id, 'expenses.people_entries'
  from items i
  where i.scope='expenses' and case
    when jsonb_typeof(i.item->'people')='array' then
      jsonb_array_length(i.item->'people') not between 1 and 200
      or exists(select from jsonb_array_elements(i.item->'people') p(value)
        where jsonb_typeof(p.value) is distinct from 'string'
          or btrim(p.value#>>'{}')='' or char_length(p.value#>>'{}')>100)
    else false end
)
select issue, count(distinct trip_id) as affected_trips, count(*) as invalid_occurrences
from violations group by issue order by issue;
-- Zero result rows = no incompatible historical fields detected by this scan.
