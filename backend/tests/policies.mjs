import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "./database.mjs";

const db = await database(true);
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
  for (const fn of [
    "public.monitoring_report(integer,integer,uuid,uuid)",
    "portfolio_internal.apply_entry(text,text,uuid,integer,jsonb,uuid[],boolean)",
  ]) {
    assert.equal(
      await one("select has_function_privilege('service_role',$1,'execute')", [
        fn,
      ]),
      false,
    );
  }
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
    await rejects(() => one("select monitoring_report(7)"), "42501");
    if (uid)
      assert.equal(await count("portfolio_monitoring.admin_audit_events"), 0);
    await rejects(
      () => q("delete from portfolio_monitoring.admin_audit_events"),
      "42501",
    );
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
  const report = (before = null) =>
    one("select monitoring_report(7,25,$1)", [before]);
  await rejects(() => one("select monitoring_report(8)"), "PT422");
  await rejects(() => one("select monitoring_report(1,null)"), "PT422");
  await rejects(() => q("select portfolio_monitoring.prune()"), "42501");
  await rejects(
    () =>
      q("select portfolio_internal.apply_entry('projects','save',$1,4)", [id]),
    "42501",
  );
  await rejects(
    () =>
      q("insert into portfolio_monitoring.admin_audit_events default values"),
    "42501",
  );
  await db.exec("reset role; set role portfolio_writer");
  for (const table of [
    "public.admin_users",
    "public.entries",
    "auth.users",
    "storage.objects",
    "portfolio_monitoring.admin_audit_events",
    "portfolio_monitoring.traffic_hourly",
  ]) {
    await rejects(() => count(table), "42501");
  }
  await rejects(() => one("select portfolio_monitoring.prune()"), "42501");
  const ingest = (events, batch = randomUUID()) =>
    one("select portfolio_monitoring.ingest($1,$2,true)", [
      batch,
      JSON.stringify(events),
    ]);
  const at = new Date().toISOString();
  const event = { at, type: "view", page: "/projects/test", id: randomUUID() };
  const metric = {
    at,
    type: "api",
    method: "GET",
    route: "/api/projects/{slug}",
    ms: 10,
    status: 200,
  };
  const batch = randomUUID();
  await ingest(
    [event, metric, metric, { ...metric, status: 504, ms: 100 }],
    batch,
  );
  await ingest([metric], batch);
  await ingest([
    event,
    { ...event, page: "/projects/hidden", id: randomUUID() },
    { ...event, page: "/", type: "resume", id: randomUUID() },
  ]);
  await rejects(
    () => ingest([{ ...metric, route: "/api/projects/secret" }]),
    "23514",
  );
  await role(owner);
  await rejects(() => ingest([metric]), "42501");
  const summary = await report();
  assert.equal(summary.daily.length, 7);
  assert.equal(summary.daily.at(-1).views, 1);
  assert.equal(summary.daily.at(-1).clicks, 1);
  assert.equal(summary.daily.at(-1).projects, 1);
  assert.equal(summary.daily[0].observed, false);
  assert.equal(summary.routes[0].requests, 3);
  assert.equal(summary.routes[0].duration_ms, 120);
  assert.equal(summary.errors[0].category, "upstream_timeout");
  assert.equal(summary.pages.length, 1);
  assert.equal(summary.entries.find((e) => e.kind === "projects").pending, 0);
  await db.exec("reset role; set role portfolio_writer");
  await rejects(() => ingest(Array(101).fill(metric)), "PT422");
  await ingest(Array(100).fill({ ...metric, status: 500 }));
  await role(owner);
  assert.equal(await count("portfolio_monitoring.recent_errors"), 100);
  const first = await one("select monitoring_report(1,1)");
  const next = await one("select monitoring_report(1,1,null,$1)", [
    first.errors[0].id,
  ]);
  assert.equal(first.errors[1].id, next.errors[0].id);
  await db.exec(`reset role;
    insert into portfolio_monitoring.telemetry_receipts
      select gen_random_uuid(), now()+interval '2 hours' from generate_series(1,12000);
    set role portfolio_writer;`);
  await rejects(() => ingest([event]), "PT429");
  await role(owner);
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
  await asset("remove");
  await rejects(() => asset("finish"), "PT409");
  await rejects(() => change("create", 0, draft), "PT422");
  await q("delete from storage.objects where name=$1", [
    "images/" + image + ".webp",
  ]);
  await asset("finish");
  assert.equal(await count("media_assets"), 1);
  const { activity } = await report();
  assert.deepEqual(
    activity
      .filter((r) => r.item_id === id)
      .map((r) => r.action)
      .reverse(),
    [
      "create",
      "publish",
      "save",
      "publish",
      "unpublish",
      "archive",
      "restore",
      "archive",
      "delete",
    ],
  );
  assert.deepEqual(
    activity
      .filter((r) => r.item_id === image)
      .map((r) => r.action)
      .reverse(),
    ["reserve", "complete", "archive", "remove", "finish"],
  );
  assert.deepEqual((await report(activity[0].id)).activity, activity.slice(1));
  await db.exec(
    "reset role; alter table portfolio_monitoring.admin_audit_events add constraint fail_audit check(false) not valid",
  );
  await role(owner);
  await rejects(() => change("create", 0, { slug: "rollback" }), "23514");
  assert.equal(
    await one("select count(*)::int from entries where id=$1", [id]),
    0,
  );
  await db.exec(`reset role;
    alter table portfolio_monitoring.admin_audit_events drop constraint fail_audit;
    update portfolio_monitoring.telemetry_receipts set expires_at=now()-interval '1 day';
    update portfolio_monitoring.recent_errors set occurred_at=now()-interval '31 days';
    update portfolio_monitoring.traffic_hourly set bucket_start=now()-interval '91 days';
    select portfolio_monitoring.prune();`);
  for (const table of ["telemetry_receipts", "recent_errors", "traffic_hourly"])
    assert.equal(await count("portfolio_monitoring." + table), 0);
  assert.equal(await count("entries"), 5);
  assert.equal(
    await count("portfolio_monitoring.admin_audit_events"),
    activity.length,
  );
  await db.exec(`set time zone 'America/Toronto';
    insert into portfolio_monitoring.coverage values
      (date_trunc('day',now(),'UTC')-interval '48 hours',true);
    insert into portfolio_monitoring.traffic_hourly values
      (date_trunc('day',now(),'UTC')-interval '144 hours','view','/',5),
      (date_trunc('day',now(),'UTC')-interval '145 hours','view','/',7);
    update portfolio_monitoring.admin_audit_events set occurred_at=now()-interval '181 days';
    update portfolio_monitoring.api_metrics_hourly set bucket_start=now()-interval '91 days';
    select portfolio_monitoring.prune();`);
  assert.equal(await count("portfolio_monitoring.api_metrics_hourly"), 0);
  assert.equal(await count("portfolio_monitoring.admin_audit_events"), 0);
  await role(owner);
  const week = await report();
  assert.equal(week.pages[0].views, 5);
  assert.equal(week.daily[0].views, 5);
  assert.equal(week.daily.at(-3).observed, true);
  assert.equal(week.daily.at(-3).views, 0);
  assert.equal((await one("select monitoring_report(1)")).daily.length, 1);
  await db.exec("reset role; delete from admin_users");
  await role(owner);
  await rejects(() => report(), "42501");
  assert.equal(await count("portfolio_monitoring.traffic_hourly"), 0);
  console.log(
    "PASS: private reports, writer grants, receipts, aggregates, pagination, transactional audit and pruning",
  );
  console.log(
    "PASS: seed, RLS, storage, visibility, revision conflicts, transitions, shared images and cleanup",
  );
} catch (e) {
  console.error(e.code, e.message, e.where, e.stack?.slice(0, 450));
  process.exitCode = 1;
} finally {
  await db.close();
}
