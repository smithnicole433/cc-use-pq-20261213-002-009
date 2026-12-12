import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kiosk } from "./kiosk.js";
import { depot } from "./journal.js";
import { build } from "../web/release.js";
async function run(t) {
  const out = mkdtempSync(join(tmpdir(), "depot-"));
  const depotHandle = depot(":memory:", false);
  build(out);
  const server = kiosk(depotHandle.trip, out).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
    depotHandle.close();
    rmSync(out, { recursive: true });
  });
  const url = "http://127.0.0.1:" + server.address().port;
  return async (endpoint, body) => {
    const response = await fetch(
      url + endpoint,
      body
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    return {
      status: response.status,
      value: await response.json(),
    };
  };
}
const issue = {
  id: "N20",
  type: "issue",
  key: "phone",
  version: 0,
  from: 0,
  to: 1,
  kg: 120,
  boxes: 8,
  cargo: "果蔬",
  contact: "柳",
};
test("两家村店核舱并发出票，再送达同一请求", async (t) => {
  const api = await run(t);
  const other = { ...issue, id: "N21", key: "kiosk" };
  const first = await api("/preview", issue);
  const second = await api("/preview", other);
  assert.equal(first.value.fits, true);
  assert.equal(second.value.fits, true);
  const replies = await Promise.all([
    api("/event", issue),
    api("/event", other),
  ]);
  assert.deepEqual(
    replies.map((r) => r.status).sort(),
    [200, 409],
  );
  const index = replies[0].status === 200 ? 0 : 1;
  const again = await api("/event", [issue, other][index]);
  assert.deepEqual(again, replies[index]);
  const remaining = await api("/preview", [other, issue][index]);
  assert.equal(remaining.value.fits, false);
  assert.equal(remaining.value.maxKg, 40);
  assert.equal(remaining.value.conflicts[0].kg, 80);
  const reread = await api("/trip");
  assert.equal(reread.value.sheet.on.length, 1);
  assert.equal(reread.value.version, 1);
});
test("交接顺序与对账在入口一致", async (t) => {
  const api = await run(t);
  const send = async (type, version, more = {}) =>
    api("/event", {
      type,
      key: "s" + version,
      version,
      id: "N20",
      ...more,
    });
  await api("/event", issue);
  const blocked = await send("go", 1);
  assert.equal(blocked.status, 409);
  assert.match(blocked.value.error, /待处理/);
  const mismatch = await send("load", 1, { kg: 110, boxes: 8 });
  assert.equal(mismatch.status, 409);
  const loaded = await send("load", 1, { kg: 120, boxes: 8 });
  assert.equal(loaded.value.bill.stage, "在途");
  const dep = await send("go", 2);
  assert.deepEqual(dep.value.departure.ids, ["N20"]);
  const due = await api("/trip");
  assert.equal(due.value.sheet.off.length, 1);
  const wrong = await send("receive", 3, { contact: "林" });
  assert.equal(wrong.status, 409);
  assert.equal((await api("/balance")).value.settled, 0);
  const accepted = await send("receive", 3, { contact: "柳" });
  assert.equal(accepted.status, 200);
  const left = await send("go", 4);
  assert.equal(left.value.departure.kg, 0);
  const report = await api("/balance");
  assert.equal(report.value.stations[0].adds, 120);
  assert.equal(report.value.stations[1].drops, 120);
  assert.equal(report.value.settled, 1);
  const trace = await api("/trace/N20");
  assert.deepEqual(
    trace.value.chain.map((x) => x.type),
    ["issue", "load", "go", "receive"],
  );
  assert.equal(trace.value.bill.contact, "柳");
});
test("非法请求不占用票号，改票拒绝后可沿用原票装车", async (t) => {
  const api = await run(t);
  assert.equal((await api("/trace/N20")).status, 409);
  assert.equal(
    (await api("/event", { ...issue, boxes: -1 })).status,
    409,
  );
  assert.equal((await api("/trip")).value.version, 0);
  assert.equal((await api("/event", issue)).status, 200);
  const change = {
    type: "edit",
    id: "N20",
    key: "revision",
    version: 1,
    changes: { kg: 161 },
  };
  const preview = await api("/preview", change);
  assert.equal(preview.value.maxKg, 160);
  assert.equal(preview.value.fits, false);
  const failed = await api("/event", change);
  assert.equal(failed.status, 409);
  const loaded = await api("/event", {
    type: "load",
    id: "N20",
    version: 1,
    key: "check",
    kg: 120,
    boxes: 8,
  });
  assert.equal(loaded.value.bill.stage, "在途");
  assert.equal((await api("/trace/N20")).value.chain.length, 2);
  assert.equal((await api("/counter/trip.js")).status, 404);
});
