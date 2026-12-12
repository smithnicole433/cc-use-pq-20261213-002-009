import test from "node:test";
import assert from "node:assert/strict";
import { build } from "../web/release.js";
import { walk } from "./mobile.js";
import { summary, launch, Measure } from "./waterfall.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
function directory(t) {
  const name = mkdtempSync(join(tmpdir(), "handset-"));
  t.after(() => rmSync(name, { recursive: true }));
  return name;
}
test("手机从托运越限改站到签收，回查不重复加载", async (t) => {
  const out = directory(t);
  build(out);
  const browser = await launch();
  try {
    const stages = await walk(browser, out);
    assert.equal(stages.length, 6);
    assert.match(stages[2].content, /舱位不足/);
    assert.match(stages.at(-1).content, /签收/);
    assert.equal(stages.at(-1).bytes, 0);
    assert.equal(stages[4].requests[0].name, "scan.js");
  } finally {
    await browser.close();
  }
});
test("预算区分压缩与原始脚本，提前加载和视口溢出必须报告", (t) => {
  const out = directory(t);
  const files = build(out);
  const meter = new Measure(out);
  const name = "station.js";
  const reading = {
    content: "县城",
    overflow: 0,
    list: [
      {
        name,
        encoded: files[name].br,
        decoded: files[name].decoded,
      },
    ],
  };
  assert.throws(
    () => meter.accept("站序", reading, name, 10),
    /超出/,
  );
  assert.throws(
    () => meter.accept("站序", reading, null, 2000),
    /越界/,
  );
  assert.throws(
    () =>
      meter.accept(
        "站序",
        { ...reading, overflow: 30 },
        name,
        2000,
      ),
    /溢出/,
  );
  meter.accept("站序", reading, name, 2000);
  meter.accept("回看", reading, null, 0);
  assert.equal(meter.stages[1].bytes, 0);
});
test("三次独立会话区分中位、峰值与偏移", () => {
  const sample = (elapsed, shift) => [
    { point: "交接", bytes: 1060, elapsed, shift },
  ];
  const [result] = summary([
    sample(80, 0.05),
    sample(120, 0.1),
    sample(60, 0),
  ]);
  assert.equal(result.median, 80);
  assert.equal(result.slowest, 120);
  assert.equal(result.maxShift, 0.1);
  assert.throws(() => summary([]));
});
