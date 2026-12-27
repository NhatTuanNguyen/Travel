# ViVu — Financial integrity and album policy hardening

Apply `009_integrity_hardening.sql` after 008 on staging. No existing photo or payment is modified.

- PostgreSQL permissive policies are OR-ed. Add restrictive album-specific guards for authenticated/anon roles so a broad policy added for another feature cannot disclose/delete/overwrite private album files or allow someone to upload under another member's path. Other buckets are unaffected. Storage service-role access remains administrative and must never be used in the browser.
- Individual VND amounts already fit JS safe integers; their sum can still overflow. Add a source-document trigger that validates positive integer amounts and caps total **expenses + recorded repayments** at Number.MAX_SAFE_INTEGER, before the projection write. This is a safety range (~9 quadrillion VND), not a normal trip spending cap. Upgrade preflight aborts if historic data is out of range; it does not change money values. REST and demo save reject the same boundary before mutation.
- BigInt debt calculations retain exact rounding and a linear greedy walk through member order. Numeric legacy member IDs no longer reorder differently from SQL source order. Very large legacy debt values, if read before migration, are represented as safe chunks rather than silently rounded.
- Validate nested demo localStorage records (trip dates, membership, unique IDs, references, integer money, aggregate range). Invalid data is retained in the recovery key and the demo can show sample data instead of crashing.

## Verification

`node supabase/tests/integrity.mjs` exercises 009 with real PostgreSQL semantics in a disposable PGlite database, including deliberately broad storage policies, outsider/anon denial, no album updates, unchanged other bucket behavior, safe aggregate boundary, rejected overflow and source/projection rollback, and preflight abort for unsafe historical data. Unit tests exercise deterministic member order and exact legacy debt, REST validation, nested browser data. No real Supabase files/database touched.
