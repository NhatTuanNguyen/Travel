WITH expected_tables(tbl) AS (
  VALUES ('public.trips'), ('vivu.profiles'), ('vivu.trips'), ('vivu.trip_members'), ('vivu.activities'), ('vivu.expense_categories'), ('vivu.expenses'), ('vivu.expense_shares'), ('vivu.settlements'), ('vivu.trip_invites'), ('vivu.favorite_trips'), ('vivu.trip_sync'), ('vivu.packing_items')
),
expected_functions(signature, body_hash) AS (
  VALUES
    ('public.travel(text,jsonb)', '76cd09868a9ff5e451c38a76760dd905'),
    ('vivu.assert_expense_total(uuid,text)', '12133282b6fce9dc4a18cad9202a2daf'),
    ('vivu.check_expense_total()', '3c1cede00b662b946484ef981a5a79c9'),
    ('vivu.assert_trip_rules(uuid)', '88a72fc4a4f67a29ad23bb6094d76333'),
    ('vivu.check_trip_rules()', 'bf6dfab9bb9708723da4348cbfd9588f'),
    ('vivu.sync_trip(uuid,jsonb,uuid,timestamptz)', '90061e293515fb1433848a5c288f0be8'),
    ('vivu.sync_legacy_trip()', 'f5eabbaec41079f86d19a7b075cd7def'),
    ('vivu.is_active_member(uuid)', '0e6f69f6911a95d0b8d32e03c48e149d'),
    ('vivu.is_owner(uuid)', '5ddf47cf2cccc9d7db9faf2ae71aab9a'),
    ('vivu.can_settle(uuid,text,text,numeric)', '1f55cda4d0465cd24852d817941d687b'),
    ('vivu.sync_trip_revision()', 'a786e86381ccc8db3d3006aa12b2e7a3'),
    ('vivu.album_trip_id(text)', 'b7a2eceaa3b8080d1eaf5b17f43f72b5'),
    ('vivu.album_can_upload(text)', 'd557d0aac879d052f4a2e50307d802a6'),
    ('vivu.require_empty_album()', '2206c7648666597042b4a43e9c0cf05a'),
    ('public.packing(text,uuid,jsonb)', 'cdff1965a219e2831cd714fede9ef31b'),
    ('vivu.assert_money_exposure(jsonb)', 'a3193255287f75cd2494fe253ca08eb9'),
    ('vivu.guard_trip_money()', '149cdacb1f01dce23856f7305f5d0861')
),
expected_triggers(tbl, trigger_name) AS (
  VALUES
    ('vivu.expenses', 'expense_total_from_expense'),
    ('vivu.expense_shares', 'expense_total_from_shares'),
    ('vivu.trips', 'trip_rules_from_trip'),
    ('vivu.trip_members', 'trip_rules_from_members'),
    ('vivu.activities', 'trip_rules_from_activities'),
    ('public.trips', 'vivu_sync_legacy'),
    ('vivu.trips', 'trip_revision_signal'),
    ('public.trips', 'trip_album_delete_guard'),
    ('public.trips', 'trip_money_guard')
),
expected_policies(sch, tbl, policy_name, mode) AS (
  VALUES
    ('vivu', 'profiles', 'own_profile', 'PERMISSIVE'),
    ('vivu', 'trips', 'trip_read', 'PERMISSIVE'),
    ('vivu', 'trip_members', 'members_read', 'PERMISSIVE'),
    ('vivu', 'activities', 'activities_read', 'PERMISSIVE'),
    ('vivu', 'expense_categories', 'categories_read', 'PERMISSIVE'),
    ('vivu', 'expenses', 'expenses_read', 'PERMISSIVE'),
    ('vivu', 'expense_shares', 'shares_read', 'PERMISSIVE'),
    ('vivu', 'settlements', 'settlements_read', 'PERMISSIVE'),
    ('vivu', 'trip_invites', 'invites_owner_read', 'PERMISSIVE'),
    ('vivu', 'favorite_trips', 'favorites_read', 'PERMISSIVE'),
    ('vivu', 'trip_sync', 'trip_sync_member_read', 'PERMISSIVE'),
    ('storage', 'objects', 'vivu_album_member_read', 'PERMISSIVE'),
    ('storage', 'objects', 'vivu_album_member_upload', 'PERMISSIVE'),
    ('storage', 'objects', 'vivu_album_uploader_or_owner_delete', 'PERMISSIVE'),
    ('vivu', 'packing_items', 'packing_private_read', 'PERMISSIVE'),
    ('storage', 'objects', 'vivu_album_guard_anon', 'RESTRICTIVE'),
    ('storage', 'objects', 'vivu_album_guard_select', 'RESTRICTIVE'),
    ('storage', 'objects', 'vivu_album_guard_insert', 'RESTRICTIVE'),
    ('storage', 'objects', 'vivu_album_guard_delete', 'RESTRICTIVE'),
    ('storage', 'objects', 'vivu_album_guard_update', 'RESTRICTIVE')
)
SELECT 'Tables with RLS' AS check_name, 13 AS expected,
       count(*) FILTER (WHERE c.relrowsecurity)::int AS actual
FROM expected_tables e LEFT JOIN pg_catalog.pg_class c ON c.oid = to_regclass(e.tbl)
UNION ALL
SELECT 'Function bodies match Git', 17,
       count(*) FILTER (WHERE md5(replace(p.prosrc, chr(13), '')) = e.body_hash)::int
FROM expected_functions e LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(e.signature)
UNION ALL
SELECT 'Enabled triggers', 9,
       count(*) FILTER (WHERE t.tgenabled IN ('O','A'))::int
FROM expected_triggers e LEFT JOIN pg_catalog.pg_trigger t
  ON t.tgrelid = to_regclass(e.tbl) AND t.tgname = e.trigger_name
UNION ALL
SELECT 'RLS policies', 20, count(p.policyname)::int
FROM expected_policies e LEFT JOIN pg_catalog.pg_policies p
  ON p.schemaname = e.sch AND p.tablename = e.tbl
  AND p.policyname = e.policy_name AND p.permissive = e.mode
UNION ALL
SELECT 'Private album bucket', 1, count(*)::int
FROM storage.buckets
WHERE id = 'vivu-trip-photos' AND public = false
  AND file_size_limit = 25*1024*1024
UNION ALL
SELECT 'Realtime publication', 1, count(*)::int
FROM pg_catalog.pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'vivu' AND tablename = 'trip_sync'
UNION ALL
SELECT 'Migration history table absent', 1,
       CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN 1 ELSE 0 END;
