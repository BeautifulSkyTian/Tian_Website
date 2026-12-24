import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";

export async function database() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema auth,storage to anon,authenticated;
    grant select,insert,delete on storage.objects to anon,authenticated;
  `);
  for (const file of (await readdir("supabase/migrations")).sort()) {
    await pg.exec(await readFile("supabase/migrations/" + file, "utf8"));
  }
  const seed = await readFile("supabase/seed.sql", "utf8");
  await pg.exec(seed);
  await pg.exec(seed);
  return pg;
}
