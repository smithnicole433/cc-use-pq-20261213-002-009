import { brotliCompressSync } from "node:zlib";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
export function build(out = "public") {
  mkdirSync(out, { recursive: true });
  const report = {};
  for (const file of [
    "station.js",
    "booking.js",
    "scan.js",
    "lookup.js",
    "index.html",
    "mobile.css",
  ]) {
    const script = file.endsWith(".js");
    const path = "web/" + file;
    if (script) execFileSync(process.execPath, ["--check", path]);
    const buffer = readFileSync(path);
    const body = brotliCompressSync(buffer);
    writeFileSync(out + "/" + file, buffer);
    writeFileSync(out + "/" + file + ".br", body);
    report[file] = {
      decoded: buffer.length,
      br: body.length,
      type: script
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : "text/html",
    };
  }
  writeFileSync(
    out + "/release.json",
    JSON.stringify(report, null, 2),
  );
  return report;
}
if (process.argv[1] === resolve("web/release.js"))
  console.table(build());
