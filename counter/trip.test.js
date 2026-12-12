import test from "node:test";
import assert from "node:assert/strict";
import { market } from "../line/service.js";
import { Trip } from "./trip.js";
import { reconcile } from "../line/reconcile.js";
import { depot } from "./journal.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const order = {
  id: "X1",
  from: 0,
  to: 1,
  kg: 80,
  boxes: 8,
  cargo: "百货",
  contact: "王",
};
function action(trip, type, data = {}) {
  return {
    key: "T" + trip.version,
    version: trip.version,
    type,
    ...data,
  };
}
function next(trip, type, data) {
  return trip.run(action(trip, type, data));
}
test("改票跨窄段后交接，途中卸货不改历史实载", () => {
  const trip = new Trip(market());
  next(trip, "issue", order);
  const edit = { id: "X1", changes: { to: 4, kg: 90 } };
  assert.equal(trip.preview(edit, true).maxKg, 90);
  next(trip, "edit", edit);
  assert.equal(trip.view().spans[3].freeKg, 0);
  assert.throws(() => next(trip, "load", order), /实测/);
  next(trip, "load", { ...order, kg: 90 });
  assert.throws(() => next(trip, "cancel", order), /撤销/);
  next(trip, "go");
  assert.equal(trip.view().sheet.through.length, 1);
  assert.throws(() => next(trip, "receive", order), /本站/);
  for (let i = 1; i < 4; i++) next(trip, "go");
  assert.equal(trip.view().sheet.off[0].id, "X1");
  assert.throws(() => next(trip, "go"), /待处理/);
  assert.throws(
    () => next(trip, "receive", { ...order, contact: "张" }),
    /代号/,
  );
  next(trip, "receive", order);
  next(trip, "go");
  assert.equal(trip.view().history[3].kg, 90);
  assert.equal(trip.view().history[4].kg, 0);
  assert.equal(trip.balance().stations[4].drops, 90);
  assert.deepEqual(
    trip.trace("X1").chain.map((x) => x.type),
    ["issue", "edit", "load", "go", "go", "go", "go", "receive"],
  );
});
test("同站卸后再装，缺席归还所有后续区段", () => {
  const trip = new Trip(market());
  const back = { ...order, id: "Y2", from: 1, to: 4 };
  next(trip, "issue", order);
  next(trip, "issue", back);
  assert.throws(() => next(trip, "go"), /待处理/);
  assert.throws(() => next(trip, "absent", back), /本站/);
  next(trip, "load", order);
  next(trip, "go");
  assert.throws(() => next(trip, "load", back), /先完成卸货/);
  next(trip, "receive", order);
  next(trip, "absent", back);
  assert.equal(trip.view().spans[3].freeKg, 90);
  assert.equal(trip.view().spans[1].freeBoxes, 16);
  assert.equal(trip.balance().omitted, 1);
  next(trip, "go");
  assert.equal(trip.balance().kg, 0);
  assert.throws(() => next(trip, "issue", order), /驶离/);
});
test("改票失败维持原重量与箱数，撤票后票号仍保留", () => {
  const trip = new Trip(market());
  next(trip, "issue", order);
  const original = trip.view();
  assert.throws(
    () =>
      next(trip, "edit", {
        id: order.id,
        changes: { to: 4, kg: 91 },
      }),
    /不足/,
  );
  assert.deepEqual(trip.view(), original);
  next(trip, "cancel", order);
  assert.equal(trip.get(order.id).stage, "撤票");
  assert.equal(trip.view().spans[0].freeKg, 160);
  assert.throws(() => next(trip, "issue", order), /票号已使用/);
});
test("并发受理只兑现一次，原请求重发取回回执", () => {
  const trip = new Trip(market());
  const first = action(trip, "issue", order);
  const other = { ...first, id: "Y3", key: "other" };
  const r = trip.run(first);
  r.bill.kg = 0;
  assert.equal(trip.run(first).bill.kg, 80);
  assert.throws(() => trip.run(other), /变更/);
  assert.throws(() => trip.run({ ...first, kg: 20 }), /流水内容/);
  trip.run({ ...other, version: 1 });
  assert.equal(trip.view().spans[0].freeKg, 0);
  assert.equal(trip.version, 2);
});
test("全程办完，末站收车且历史仍可追踪", () => {
  const trip = new Trip(market());
  const item = { ...order, from: 13, to: 14 };
  next(trip, "issue", item);
  for (let n = 0; n < 13; n++) next(trip, "go");
  next(trip, "load", item);
  next(trip, "go");
  assert.throws(() => next(trip, "go"), /待处理/);
  next(trip, "receive", item);
  const final = next(trip, "go");
  assert.equal(final.departure.terminal, true);
  assert.equal(trip.balance().settled, 1);
  assert.equal(trip.view().sheet.here, undefined);
  assert.throws(() => next(trip, "go"), /收车/);
  const changed = trip.view();
  changed.history[13].ids = [];
  assert.throws(() => reconcile(changed), /货票/);
  assert.deepEqual(trip.view().history[13].ids, ["X1"]);
});
test("持久化写入失败不生效，损坏记录拒绝恢复", () => {
  const log = [];
  let failed = true;
  const trip = new Trip(market(), [], (event) => {
    if (failed) throw Error("满");
    log.push(event);
  });
  assert.throws(() => next(trip, "issue", order), /满/);
  assert.equal(trip.version, 0);
  assert.equal(trip.view().bills.length, 0);
  failed = false;
  next(trip, "issue", order);
  next(trip, "load", order);
  const recovered = new Trip(market(), log);
  assert.deepEqual(recovered.view(), trip.view());
  log[0].receipt.bill.stage = "签收";
  assert.throws(() => new Trip(market(), log), /损坏/);
});
test("文件重开后继续同票签收，不重复导入样本", (t) => {
  const root = mkdtempSync(join(tmpdir(), "route-"));
  t.after(() => rmSync(root, { recursive: true }));
  const file = join(root, "trip.db");
  const a = depot(file, false);
  const issue = action(a.trip, "issue", order);
  a.trip.run(issue);
  next(a.trip, "load", order);
  next(a.trip, "go");
  a.close();
  const b = depot(file);
  assert.equal(b.trip.version, 3);
  assert.equal(b.trip.run(issue).version, 1);
  assert.equal(b.trip.view().bills.length, 1);
  next(b.trip, "receive", order);
  b.close();
  const c = depot(file);
  assert.equal(c.trip.get("X1").stage, "签收");
  c.close();
});
