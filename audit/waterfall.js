import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(
  "/opt/ccusr/browser-runtime/package.json",
);
export async function launch() {
  assert.equal(
    require("playwright/package.json").version,
    "1.56.1",
  );
  return require("playwright").chromium.launch();
}
export async function handset(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 40,
    downloadThroughput: 320000,
    uploadThroughput: 128000,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 3 });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(2000);
    window.moves = [];
    const observer = new PerformanceObserver((records) => {
      for (const item of records.getEntries()) {
        if (!item.hadRecentInput)
          window.moves.push({
            at: item.startTime,
            value: item.value,
          });
      }
    });
    observer.observe({ type: "layout-shift", buffered: true });
  });
  return page;
}
export async function mark(page) {
  return page.evaluate(() => performance.now());
}
export async function snapshot(page, start) {
  return page.evaluate(async (start) => {
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    const timing = performance.getEntriesByType("resource");
    const list = timing
      .filter((e) => e.name.endsWith(".js"))
      .map((e) => ({
        name: new URL(e.name).pathname.slice(1),
        encoded: e.encodedBodySize,
        decoded: e.decodedBodySize,
        at: e.startTime,
        duration: e.duration,
      }));
    const shift = window.moves
      .filter((s) => s.at >= start)
      .reduce((n, s) => n + s.value, 0);
    const content = document.querySelector("main").innerText;
    return {
      elapsed: performance.now() - start,
      shift,
      list,
      heading: document.querySelector("h1").innerText,
      content,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  }, start);
}
export class Measure {
  constructor(out) {
    this.files = JSON.parse(readFileSync(out + "/release.json"));
    this.offset = 0;
    this.stages = [];
  }
  accept(point, reading, script, budget) {
    const { list, ...rest } = reading;
    const requests = list.slice(this.offset);
    const seen = requests.map((x) => x.name);
    assert.deepEqual(
      seen,
      script ? [script] : [],
      point + " 视图加载越界",
    );
    let bytes = 0;
    for (const file of requests) {
      assert.equal(file.encoded, this.files[file.name].br);
      assert.equal(file.decoded, this.files[file.name].decoded);
      bytes += file.encoded;
    }
    assert.ok(bytes <= budget, point + " 脚本传输超出 " + budget);
    assert.ok(rest.overflow <= 0, point + " 手机视口溢出");
    assert.ok(rest.content, point + " 结果为空");
    this.offset = list.length;
    this.stages.push({ point, ...rest, bytes, requests });
  }
}
export function summary(runs) {
  assert.ok(runs.length);
  return runs[0].map((sample, k) => {
    const data = runs.map((run) => run[k]);
    for (const row of data) {
      assert.equal(row.point, sample.point);
      assert.equal(row.bytes, sample.bytes);
    }
    const ms = data
      .map((r) => Math.round(r.elapsed))
      .sort((a, b) => a - b);
    return {
      point: sample.point,
      bytes: sample.bytes,
      slowest: ms.at(-1),
      median: ms[Math.floor(ms.length / 2)],
      maxShift: Math.max(...data.map((d) => d.shift)),
    };
  });
}
