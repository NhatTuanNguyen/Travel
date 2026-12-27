-- Local/test database only, as database owner. Do not seed production.
-- Fixed IDs make reruns safe; never overwrite an existing trip.
insert into public.trips(id,doc)
values (
 '00000000-0000-4000-8000-000000000101',
 '{
  "id":"00000000-0000-4000-8000-000000000101",
  "name":"ViVu phase 2 demo","place":"Đà Lạt","start":"2027-01-10","end":"2027-01-12",
  "owner":"Lan","budget":2000000,"version":0,
  "members":[{"id":"Lan","name":"Lan"},{"id":"Minh","name":"Minh"},{"id":"Vy","name":"Vy"},{"id":"An","name":"An"}],
  "events":[{"id":"breakfast","name":"Ăn sáng","date":"2027-01-10","time":"07:30","place":"Đà Lạt","note":""},
            {"id":"coffee","name":"Cà phê","date":"2027-01-10","time":"","place":"","note":""}],
  "expenses":[{"id":"meal","author":"Lan","category":"Ăn uống","name":"Bữa ăn","date":"2027-01-10","amount":600000,"payer":"Lan","people":["Lan","Minh","Vy"]},
              {"id":"taxi","author":"Lan","category":"Di chuyển","name":"Taxi","date":"2027-01-10","amount":400000,"payer":"Lan","people":["Lan","Minh","Vy","An"]}],
  "payments":[]
 }'::jsonb
) on conflict(id) do nothing;

-- The shadow trigger also projects the seed when run after migration 003.
-- Text member IDs deliberately demonstrate historical non-UUID IDs.
-- No auth accounts are created and the synthetic trip isn't visible via RLS.
