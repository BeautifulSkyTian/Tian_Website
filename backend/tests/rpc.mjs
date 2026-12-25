// Test process only. Maps the RPCs used by the API to an in-memory PostgreSQL instance.
import readline from "node:readline";
import { database } from "./database.mjs";
const pg = await database();
const admin = "7d4b7da3-12c5-4a92-bcf5-9410b9a7f26c";
await pg.query("insert into auth.users(id) values ($1)", [admin]);
await pg.query("insert into admin_users(user_id) values ($1)", [admin]);
for await (const line of readline.createInterface({ input: process.stdin })) {
  const { name, args, authenticated } = JSON.parse(line);
  try {
    await pg.exec("reset role");
    if (name === "ingest") {
      await pg.exec("set role portfolio_writer");
      await pg.query("select portfolio_monitoring.ingest($1,$2,$3)", [
        args.batch_id,
        args.events,
        args.analytics,
      ]);
      console.log(JSON.stringify({ result: true }));
      continue;
    }
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      authenticated ? admin : "",
    ]);
    await pg.exec(authenticated ? "set role authenticated" : "set role anon");
    if (
      ![
        "edit_entry",
        "read_entries",
        "portfolio_admin",
        "monitoring_report",
      ].includes(name)
    )
      throw Error("Unexpected RPC");
    const params = Object.keys(args).map((key, i) => {
      if (!/^[a-z_]+$/.test(key)) throw Error("Unexpected parameter");
      return key + " => $" + (i + 1);
    });
    const values = Object.entries(args).map(([k, v]) =>
      k === "payload" ? JSON.stringify(v) : v,
    );
    const r = await pg.query(
      "select " + name + "(" + params.join(",") + ") as result",
      values,
    );
    console.log(JSON.stringify(r.rows[0]));
  } catch (e) {
    console.log(JSON.stringify({ error: e.code || "unexpected" }));
  }
}
await pg.close();
