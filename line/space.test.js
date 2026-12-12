import test from "node:test";
import assert from "node:assert/strict";
import { market, route, clock } from "./service.js";
import { occupancy, assess, verifyLoad } from "./hold.js";
import { ticket, amend, seed, label } from "../waybill.js";
const path = market();
const base = {
  id: "AA",
  kg: 25,
  boxes: 3,
  cargo: "百货",
  contact: " 浩 ",
  from: 0,
  to: 2,
};
const sample = (changes = {}, cursor = 0) =>
  ticket({ ...base, ...changes }, path, cursor);
test("区分两次停靠和转向时刻", () => {
  assert.equal(path.calls.length, 15);
  assert.equal(path.calls[0].village, path.calls[14].village);
  assert.notEqual(path.calls[1].label, path.calls[13].label);
  assert.equal(clock(390), "06:30");
  assert.equal(clock(1439), "23:59");
  assert.equal(path.calls[7].at - path.calls[6].at, 89);
  assert.equal(path.spans[3].kg, 90);
  assert.equal(path.spans[9].boxes, 9);
  const times = structuredClone(path.calls);
  times[1].at = times[0].at;
  assert.throws(() => route(times, path.spans), /递增/);
  assert.throws(() => route(path.calls, []), /区段/);
});
test("同村不同班次也不能办理自发自收", () => {
  assert.throws(() => sample({ to: 14 }), /同村/);
  assert.throws(() => sample({ from: 1, to: 13 }), /同村/);
  assert.throws(() => sample({ from: 2, to: 1 }), /站次/);
  assert.throws(() => sample({ from: 0 }, 1), /驶离/);
  assert.equal(sample({ from: 1, to: 2 }, 1).duration, 24);
  assert.equal(sample({ from: 12, to: 14 }, 12).duration, 48);
});
test("果蔬按实际在途分钟判定，市场停留也计入", () => {
  const cargo = "果蔬";
  assert.equal(sample({ cargo, to: 6 }).duration, 144);
  assert.equal(sample({ cargo, from: 4, to: 7 }).duration, 137);
  assert.throws(() => sample({ cargo, from: 4, to: 8 }), /150/);
  assert.throws(() => sample({ cargo, to: 3 }), /站点/);
  assert.throws(
    () => sample({ cargo, from: 11, to: 12 }),
    /站点/,
  );
  assert.equal(sample({ cargo, from: 2, to: 4 }).duration, 48);
});
test("受理拒绝隐式类型变换和未知货类", () => {
  assert.throws(() => sample({ kg: 2.2 }), /重量/);
  assert.throws(() => sample({ kg: "3" }), /重量/);
  assert.throws(() => sample({ boxes: 0 }), /箱数/);
  assert.throws(() => sample({ id: "货号" }), /票号/);
  assert.throws(() => sample({ cargo: "未知" }), /类别/);
  assert.throws(() => sample({ contact: " " }), /代号/);
  const t = sample();
  assert.equal(t.contact, "浩");
  assert.match(label(t), /茶坡/);
});
test("改票不能改变发货人所选的交接站次及货类", () => {
  const t = { ...sample(), stage: "待装" };
  const next = amend(t, { to: 4, kg: 40 }, path, 0);
  assert.equal(next.kg, 40);
  assert.equal(next.duration, 96);
  assert.equal(t.kg, 25);
  assert.throws(() => amend(t, { from: 1 }, path, 0), /更换/);
  assert.throws(
    () => amend(t, { cargo: "果蔬" }, path, 0),
    /更换/,
  );
  assert.throws(
    () => amend({ ...t, stage: "在途" }, { kg: 3 }, path, 0),
    /待装/,
  );
});
test("核舱同时返回各窄段两种缺口", () => {
  const spans = occupancy(path, seed(path));
  const quote = assess(
    spans,
    sample({ to: 12, kg: 130, boxes: 8 }),
  );
  assert.equal(quote.fits, false);
  assert.equal(quote.maxKg, 51);
  assert.equal(quote.maxBoxes, 3);
  const weight = quote.conflicts.find((x) => x.index === 3);
  const space = quote.conflicts.find((x) => x.index === 9);
  assert.equal(weight.kg, 79);
  assert.equal(weight.boxes, 0);
  assert.equal(space.boxes, 5);
  assert.equal(space.kg, 0);
  assert.equal(
    assess(spans, sample({ to: 12, kg: 51, boxes: 3 })).fits,
    true,
  );
});
test("遍历各起点终点，核对半开区段的票号和已释放占用", () => {
  for (let from = 0; from < 14; from++) {
    for (let to = from + 1; to < 15; to++) {
      if (path.calls[from].village === path.calls[to].village)
        continue;
      const item = sample({ from, to });
      const used = occupancy(path, [
        item,
        { ...item, id: "AB", stage: "撤票" },
      ]);
      for (const segment of used) {
        const contains =
          segment.index >= from && segment.index < to;
        assert.equal(segment.usedKg, contains ? 25 : 0);
        assert.equal(segment.usedBoxes, contains ? 3 : 0);
        assert.equal(segment.ids.includes(item.id), contains);
      }
      assert.deepEqual(
        occupancy(path, [item], "AA"),
        occupancy(path, []),
      );
    }
  }
});
test("实际装车必须与货单身份和两维载荷完全相同", () => {
  const item = { ...sample(), stage: "在途" };
  const [s] = occupancy(path, [item]);
  assert.deepEqual(verifyLoad(s, [item]), {
    kg: 25,
    boxes: 3,
    ids: ["AA"],
  });
  assert.throws(
    () => verifyLoad(s, [{ ...item, id: "BB" }]),
    /不一致/,
  );
  assert.throws(
    () => verifyLoad(s, [{ ...item, boxes: 4 }]),
    /不符/,
  );
});
