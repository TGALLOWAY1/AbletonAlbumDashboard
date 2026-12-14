-- Finish Five: close Storage to everyone but the signed-in owner.
--
-- Until now every bucket policy (0003, 0004, 0011, 0020) named `anon`: anyone
-- holding the project's public key — which ships in the page's JavaScript —
-- could list, download, upload, overwrite and delete bounces, covers and
-- PDFs. That was the only way uploads could work before sign-in existed,
-- since the browser sends a file straight to Storage.
--
-- Since the sign-in gate, the browser's Storage client carries the owner's
-- session (`getBrowserSupabase`). So the same four operations on the same
-- five buckets are now granted to that one account and to nobody else.
--
-- APPLY ONLY AFTER the gate is on (`OWNER_EMAIL` set) and every device is
-- signed in. A browser that is not signed in is the anonymous public as far
-- as Storage can tell, and from this migration on its uploads are refused.
-- An install that runs with no sign-in at all cannot upload after this —
-- that is the point of it. See "Sign-in" in README.md.
--
-- Who "the owner" is. The database is never told `OWNER_EMAIL`, and an
-- address has no business in a migration. So the rule is: the project's
-- OLDEST account. Setting the app up creates exactly one, and sign-ups are
-- then switched off. If sign-ups are ever left on, or anonymous sign-ins
-- enabled, a stranger's account is a later one and gets nothing — which is
-- why this is not simply `to authenticated`: Supabase hands that role to
-- anyone who can create an account.
--   - To hand the studio to a different login, delete the old account
--     rather than adding a second: the oldest one is the one Storage hears.
--   - Do not delete and re-create your own account while other accounts
--     exist; the oldest remaining one would become the owner.
--
-- What this does not change:
--   - The server. It talks to Storage with the service-role key, which
--     bypasses these policies: signed URLs for audio, deletes, and the
--     session-starter bucket (0037, never opened to the browser) work as
--     before.
--   - Public buckets stay public. `track-images`, `resource-files` and
--     `library-artwork` serve a file to anyone who has its exact address,
--     with no policy consulted — that is how a cover renders in an <img>.
--     The addresses carry a random UUID and can no longer be *listed*, but
--     they are not secret once shared. Making those buckets private means
--     signing every image and PDF address, which is its own change.
--
-- No data is touched: no object, bucket or row is altered or removed.

-- ---------------------------------------------------------------------------
-- The owner test.
--
-- In its own schema because `public` is served by the API as RPC, and this
-- is nobody's endpoint. SECURITY DEFINER because the `authenticated` role
-- cannot read `auth.users`; the function reads one id and answers yes or no.
-- ---------------------------------------------------------------------------
create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_studio_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and auth.uid() = (
       select u.id
         from auth.users u
        order by u.created_at asc nulls last, u.id asc
        limit 1
     );
$$;

revoke all on function private.is_studio_owner() from public;
grant execute on function private.is_studio_owner() to authenticated;

-- ---------------------------------------------------------------------------
-- Out with the twenty policies that named `anon`.
-- ---------------------------------------------------------------------------
drop policy if exists "anon read track-audio" on storage.objects;
drop policy if exists "anon insert track-audio" on storage.objects;
drop policy if exists "anon update track-audio" on storage.objects;
drop policy if exists "anon delete track-audio" on storage.objects;

drop policy if exists "anon read track-images" on storage.objects;
drop policy if exists "anon insert track-images" on storage.objects;
drop policy if exists "anon update track-images" on storage.objects;
drop policy if exists "anon delete track-images" on storage.objects;

drop policy if exists "anon read resource-files" on storage.objects;
drop policy if exists "anon insert resource-files" on storage.objects;
drop policy if exists "anon update resource-files" on storage.objects;
drop policy if exists "anon delete resource-files" on storage.objects;

drop policy if exists "anon read library-previews" on storage.objects;
drop policy if exists "anon insert library-previews" on storage.objects;
drop policy if exists "anon update library-previews" on storage.objects;
drop policy if exists "anon delete library-previews" on storage.objects;

drop policy if exists "anon read library-artwork" on storage.objects;
drop policy if exists "anon insert library-artwork" on storage.objects;
drop policy if exists "anon update library-artwork" on storage.objects;
drop policy if exists "anon delete library-artwork" on storage.objects;

-- ---------------------------------------------------------------------------
-- In with four: the same operations on the same five buckets, for the owner.
--
-- `(select …)` around the test makes Postgres evaluate it once per statement
-- rather than once per row.
-- ---------------------------------------------------------------------------
drop policy if exists "owner read studio files" on storage.objects;
create policy "owner read studio files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in (
      'track-audio', 'track-images', 'resource-files',
      'library-previews', 'library-artwork'
    )
    and (select private.is_studio_owner())
  );

drop policy if exists "owner insert studio files" on storage.objects;
create policy "owner insert studio files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in (
      'track-audio', 'track-images', 'resource-files',
      'library-previews', 'library-artwork'
    )
    and (select private.is_studio_owner())
  );

drop policy if exists "owner update studio files" on storage.objects;
create policy "owner update studio files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in (
      'track-audio', 'track-images', 'resource-files',
      'library-previews', 'library-artwork'
    )
    and (select private.is_studio_owner())
  )
  with check (
    bucket_id in (
      'track-audio', 'track-images', 'resource-files',
      'library-previews', 'library-artwork'
    )
    and (select private.is_studio_owner())
  );

drop policy if exists "owner delete studio files" on storage.objects;
create policy "owner delete studio files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in (
      'track-audio', 'track-images', 'resource-files',
      'library-previews', 'library-artwork'
    )
    and (select private.is_studio_owner())
  );
