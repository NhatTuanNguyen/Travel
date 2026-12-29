// Generate a reproducible TypeScript snapshot from migrations using PGlite.
// Requires the same isolated test dependency as supabase/tests/phase2.mjs.
// On a real Supabase project, regenerate with the official CLI (see docs).
import { readFile, writeFile } from "node:fs/promises";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const testRoot = process.env.VIVU_PG_TEST_ROOT || ".";
const require = createRequire(resolve(testRoot, "package.json"));
const { PGlite } = require("@electric-sql/pglite");
const db = new PGlite();
const types = {
  void: "undefined",
  uuid: "string",
  text: "string",
  boolean: "boolean",
  integer: "number",
  bigint: "number",
  date: "string",
  "time without time zone": "string",
  "timestamp with time zone": "string",
  jsonb: "Json",
};
const quote = (text) => JSON.stringify(text);
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    -- The hosted Storage schema is managed by Supabase; a local shim allows
    -- replay of album policies and guards without simulating the file service.
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  `);
  for (const file of await listMigrationFiles()) {
    await db.exec(await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  const { rows: columns } = await db.query(`
    select table_schema, table_name, column_name, data_type, is_nullable,
           column_default, ordinal_position
    from information_schema.columns
    where table_schema in ('public','vivu')
    order by table_schema, table_name, ordinal_position
  `);
  const { rows: foreignKeys } = await db.query(`
    select ns.nspname as table_schema, rel.relname as table_name,
      c.conname as name, ref.relname as referenced_relation,
      array(select a.attname from unnest(c.conkey) with ordinality k(n,i)
            join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.n order by k.i) as columns,
      array(select a.attname from unnest(c.confkey) with ordinality k(n,i)
            join pg_attribute a on a.attrelid=c.confrelid and a.attnum=k.n order by k.i) as referenced_columns,
      exists(select 1 from pg_constraint u where u.conrelid=c.conrelid
        and u.contype in ('p','u') and u.conkey @> c.conkey and c.conkey @> u.conkey) as one_to_one
    from pg_constraint c
    join pg_class rel on rel.oid=c.conrelid
    join pg_namespace ns on ns.oid=rel.relnamespace
    join pg_class ref on ref.oid=c.confrelid
    join pg_namespace ref_ns on ref_ns.oid=ref.relnamespace
    where c.contype='f' and ns.nspname in ('public','vivu') and ns.nspname=ref_ns.nspname
    order by ns.nspname,rel.relname,c.conname
  `);
  const { rows: routines } = await db.query(`
    select n.nspname as schema_name, p.proname as function_name,
      p.proargnames as arg_names,
      array(select format_type(x,null)
            from unnest(p.proargtypes::oid[]) with ordinality a(x,i) order by i) as arg_types,
      format_type(p.prorettype,null) as return_type
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname in ('travel','packing','trip_membership','is_vivu_admin','require_vivu_admin','vivu_feature_enabled','vivu_admin','demo_trip','feedback'))
      or (n.nspname='vivu' and p.proname in ('is_active_member','is_owner'))
    order by n.nspname,p.proname
  `);
  function typeOf(t) {
    if (!types[t]) throw new Error("Unhandled PostgreSQL data type: " + t);
    return types[t];
  }
  const lines = [
    "// Generated from ViVu migrations by supabase/learning/generate-local-types.mjs.",
    "// Regenerate with the Supabase CLI against the deployed staging schema when available.",
    "// Foreign-key metadata includes same-schema relations; grants, RLS and cross-schema FKs remain SQL authority.",
    "export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];",
    "export type Database = {",
  ];
  for (const schema of ["public", "vivu"]) {
    lines.push(`  ${schema}: {`, "    Tables: {");
    const tableNames = [...new Set(columns.filter(c=>c.table_schema===schema).map(c=>c.table_name))];
    for (const table of tableNames) {
      lines.push(`      ${quote(table)}: {`);
      const tableColumns = columns.filter(c=>c.table_schema===schema&&c.table_name===table);
      for (const shape of ["Row","Insert","Update"]) {
        lines.push(`        ${shape}: {`);
        for (const col of tableColumns) {
          const optional = shape==="Update"||(shape==="Insert"&&(col.column_default!==null||col.is_nullable==="YES"));
          lines.push(`          ${quote(col.column_name)}${optional?"?":""}: ${typeOf(col.data_type)}${col.is_nullable==="YES"?" | null":""};`);
        }
        lines.push("        };");
      }
      const rels=foreignKeys.filter(f=>f.table_schema===schema&&f.table_name===table);
      lines.push("        Relationships: [");
      for (const f of rels) {
        lines.push(`          { foreignKeyName: ${quote(f.name)}; columns: ${JSON.stringify(f.columns)}; isOneToOne: ${f.one_to_one}; referencedRelation: ${quote(f.referenced_relation)}; referencedColumns: ${JSON.stringify(f.referenced_columns)} },`);
      }
      lines.push("        ];","      };");
    }
    lines.push("    };","    Views: Record<never, never>;","    Functions: {");
    for (const f of routines.filter(r=>r.schema_name===schema)) {
      const args=(f.arg_names??[]).map((name,i)=>`${name}: ${typeOf(f.arg_types[i])}`).join("; ");
      lines.push(`      ${f.function_name}: { Args: ${args ? "{ " + args + " }" : "Record<PropertyKey, never>"}; Returns: ${typeOf(f.return_type)} };`);
    }
    lines.push("    };","    Enums: Record<never, never>;","    CompositeTypes: Record<never, never>;","  };");
  }
  lines.push("};","");
  const result=lines.join("\n");
  const target=new URL("../../app/lib/supabase/database.types.ts",import.meta.url);
  if(process.argv.includes("--check")){
    if (result!==await readFile(target,"utf8")) throw new Error("Generated database types are stale");
    console.log("Database types match migrations");
  } else {
    await writeFile(target,result);
    console.log("Generated app/lib/supabase/database.types.ts");
  }
} finally {
  await db.close();
}
