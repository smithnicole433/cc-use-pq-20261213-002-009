import { once } from "node:events";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { depot } from "../counter/journal.js";
import { kiosk } from "../counter/kiosk.js";
import {
  handset,
  launch,
  mark,
  Measure,
  snapshot,
  summary,
} from "./waterfall.js";
export async function walk(browser, out = "public") {
  const store = depot(":memory:");
  const server = kiosk(store.trip, out).listen(0, "127.0.0.1");
  await once(server, "listening");
  const page = await handset(browser);
  const failed = [];
  page.on("pageerror", (error) => failed.push(error.message));
  const meter = new Measure(out);
  const tap = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const wait = (text) =>
    page.getByText(text, { exact: true }).first().waitFor();
  const field = (name) => page.locator('[name="' + name + '"]');
  try {
    const root = "http://127.0.0.1:" + server.address().port;
    await page.goto(root);
    await wait("沿途余舱");
    meter.accept(
      "站序",
      await snapshot(page, 0),
      "station.js",
      1800,
    );
    let start = await mark(page);
    await tap("托运");
    await wait("受理托运");
    meter.accept(
      "首次托运",
      await snapshot(page, start),
      "booking.js",
      2000,
    );
    await field("id").fill("N42");
    await field("kg").fill("110");
    await field("boxes").fill("2");
    await field("contact").fill("秋");
    await field("to").selectOption("4");
    start = await mark(page);
    await tap("核舱");
    await wait("舱位不足");
    assert.match(
      await page.locator("main").innerText(),
      /缺 59 公斤/,
    );
    meter.accept(
      "越过窄段",
      await snapshot(page, start),
      null,
      0,
    );
    await field("to").selectOption("1");
    await tap("核舱");
    await wait("舱位可用");
    start = await mark(page);
    await tap("出票");
    await wait("N42 · 待装");
    meter.accept(
      "出票查验",
      await snapshot(page, start),
      "lookup.js",
      1700,
    );
    start = await mark(page);
    await tap("交接");
    await page.locator("#bill-N42").waitFor();
    meter.accept(
      "首次交接",
      await snapshot(page, start),
      "scan.js",
      1600,
    );
    const card = page.locator("#bill-N42");
    await card.getByLabel("实重").fill("108");
    await card.getByRole("button", { name: "装车" }).click();
    await wait("实测不符，请先办理改票");
    await card.getByRole("button", { name: "改票" }).click();
    await field("kg").fill("108");
    await tap("核舱");
    await tap("确认改票");
    await wait("N42 · 待装");
    await tap("交接");
    start = await mark(page);
    await card.getByRole("button", { name: "装车" }).click();
    await card.waitFor({ state: "detached" });
    for (let i = 100; i < 106; i++) {
      const stop = page.locator("#bill-J" + i);
      await stop
        .getByRole("button", { name: "登记缺席" })
        .click();
      await stop.waitFor({ state: "detached" });
    }
    await tap("确认发车");
    await wait("枣园 06:54");
    await card.getByLabel("收件代号").fill("秋");
    await card.getByRole("button", { name: "签收" }).click();
    await card.waitFor({ state: "detached" });
    await tap("查票");
    await page.getByLabel("查询").fill("N42");
    await tap("N42 · 签收");
    await page.locator("main h2").waitFor();
    const detail = await page.locator("main section").innerText();
    for (const term of [
      "出票",
      "改票",
      "装车",
      "发车",
      "签收",
      "108公斤",
    ])
      assert.ok(detail.includes(term), term);
    meter.accept(
      "装运至签收",
      await snapshot(page, start),
      null,
      0,
    );
    assert.deepEqual(failed, []);
    return meter.stages;
  } finally {
    await page.context().close();
    server.close();
    server.closeAllConnections();
    store.close();
  }
}
if (process.argv[1] === resolve("audit/mobile.js")) {
  const browser = await launch();
  try {
    assert.equal(browser.version(), "141.0.7390.37");
    const runs = [];
    for (let n = 0; n < 3; n++) {
      const result = await walk(browser);
      console.log(JSON.stringify(result));
      runs.push(result);
    }
    console.table(summary(runs));
  } finally {
    await browser.close();
  }
}
