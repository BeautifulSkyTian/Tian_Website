import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "./database.mjs";

const db = await database();
const owner = randomUUID(),
  other = randomUUID(),
  id = randomUUID(),
  image = randomUUID(),
  inline = randomUUID();
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (...args) => Object.values((await q(...args))[0])[0];
const role = async (uid) => {
  await db.exec("reset role");
  await one("select set_config('request.jwt.claim.sub',$1,false)", [uid || ""]);
  await db.exec(uid ? "set role authenticated" : "set role anon");
};
const change = (
  action,
  revision,
  payload = {},
  refs = [],
  confirm = false,
  entry = id,
  resource = "projects",
) =>
  one("select edit_entry($1,$2,$3,$4,$5,$6,$7)", [
    resource,
    action,
    entry,
    revision,
    JSON.stringify(payload),
    refs,
    confirm,
  ]);
const asset = (action, key = image) =>
  one("select edit_asset($1,$2,234,true)", [action, key]);
const draft = {
  slug: "test",
  title: "Test",
  description: "Published copy",
  thumbnail_asset_id: image,
  has_detail_page: false,
  content_markdown: "![hidden](/media/" + inline + ")",
};
const count = (table) => one("select count(*)::int from " + table);
const publicList = () => one("select read_entries('projects')");
const rejects = async (fn, code) => assert.rejects(fn, (e) => e.code === code);

try {
  await q("insert into auth.users(id) values ($1),($2)", [owner, other]);
  await q("insert into admin_users(user_id) values($1)", [owner]);
  await role(owner);
  assert.equal(await count("entry_versions"), 10);
  for (const key of [image, inline]) {
    await asset("reserve", key);
    await q("insert into storage.objects values('portfolio-media',$1)", [
      "images/" + key + ".webp",
    ]);
    await asset("complete", key);
  }
  await change("create", 0, draft, [inline]);
  await rejects(() => change("delete", 1, {}, [], true), "PT409");
  await change("publish", 1);
  await change(
    "save",
    2,
    {
      ...draft,
      title: "Secret change",
      thumbnail_asset_id: null,
      has_detail_page: true,
    },
    [inline],
  );
  await rejects(() => change("publish", 2), "PT409");
  await rejects(() => asset("archive"), "PT409");
  for (const uid of [null, other]) {
    await role(uid);
    assert.equal(await count("entry_versions"), 6);
    assert.equal(await count("version_media"), 0);
    assert.equal(await count("media_assets"), 1);
    assert.equal(await count("storage.objects"), 1);
    assert.equal(
      await one("select title from entry_versions where entry_id=$1", [id]),
      "Test",
    );
    assert.equal(
      await one(
        "select content_markdown from entry_versions where entry_id=$1",
        [id],
      ),
      "",
    );
    assert.equal((await publicList()).length, 5);
    assert.deepEqual(await one("select read_entries('projects',true)"), []);
    await rejects(() => change("publish", 3), "42501");
    await rejects(() => asset("archive"), "42501");
    await rejects(() => q("delete from entries"), "42501");
    await rejects(
      () => q("insert into storage.objects values('portfolio-media','test')"),
      "42501",
    );
    await q("delete from storage.objects");
    assert.equal(await count("storage.objects"), 1);
  }
  await role(owner);
  await change("publish", 3);
  assert.equal(
    await one("select archived_at is not null from media_assets where id=$1", [
      image,
    ]),
    true,
  );
  await role(null);
  assert.equal(await count("version_media"), 1);
  assert.equal(await one("select id from media_assets"), inline);
  assert.equal(
    await one("select name from storage.objects"),
    "images/" + inline + ".webp",
  );
  await role(owner);
  await change("unpublish", 4);
  assert.equal((await publicList()).length, 4);
  await change("archive", 5);
  await rejects(() => change("save", 6, draft), "PT409");
  await rejects(() => asset("archive", inline), "PT409");
  await change("restore", 6);
  assert.equal((await publicList()).length, 4);
  await change("archive", 7);
  const job = randomUUID();
  await change(
    "create",
    0,
    { organization: "Test", role: "Job", logo_asset_id: inline },
    [],
    false,
    job,
    "experiences",
  );
  await rejects(
    () => change("publish", 1, {}, [], false, job, "experiences"),
    "23514",
  );
  await rejects(() => change("delete", 8), "PT409");
  await change("delete", 8, {}, [], true);
  await rejects(() => asset("archive", inline), "PT409");
  await change("archive", 1, {}, [], false, job, "experiences");
  await change("delete", 2, {}, [], true, job, "experiences");
  await asset("remove");
  await rejects(() => asset("finish"), "PT409");
  await rejects(() => change("create", 0, draft), "PT422");
  await q("delete from storage.objects where name=$1", [
    "images/" + image + ".webp",
  ]);
  await asset("finish");
  assert.equal(await count("media_assets"), 1);
  console.log(
    "PASS: seed, RLS, storage, visibility, revision conflicts, transitions, shared images and cleanup",
  );
} catch (e) {
  console.error(e.code, e.message, e.where, e.stack?.slice(0, 450));
  process.exitCode = 1;
} finally {
  await db.close();
}
