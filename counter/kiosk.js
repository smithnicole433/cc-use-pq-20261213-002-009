import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { depot } from "./journal.js";
import { check } from "../line/service.js";
export function kiosk(trip, out = "public") {
  const releases = JSON.parse(
    readFileSync(out + "/release.json"),
  );
  return createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://127.0.0.1");
    res.setHeader("Cache-Control", "no-store");
    function json(status, value) {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(value));
    }
    try {
      if (req.method === "GET") {
        if (pathname === "/balance")
          return json(200, trip.balance());
        if (pathname === "/trip") return json(200, trip.view());
        if (pathname.startsWith("/trace/"))
          return json(200, trip.trace(pathname.slice(7)));
        const name =
          pathname === "/" ? "index.html" : pathname.slice(1);
        if (!Object.hasOwn(releases, name))
          return json(404, { error: "页面不存在" });
        const br = /\bbr\b/.test(
          req.headers["accept-encoding"] ?? "",
        );
        const body = readFileSync(
          out + "/" + name + (br ? ".br" : ""),
        );
        if (br) res.setHeader("Content-Encoding", "br");
        res.setHeader(
          "Content-Type",
          releases[name].type + "; charset=utf-8",
        );
        res.setHeader("Vary", "Accept-Encoding");
        return res.end(body);
      }
      check(
        req.method === "POST" &&
          req.headers["content-type"] === "application/json",
        "请提交 JSON",
      );
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        check(raw.length < 12000, "内容太长");
      }
      const data = JSON.parse(raw);
      if (pathname === "/preview")
        return json(
          200,
          trip.preview(data, data.type === "edit"),
        );
      if (pathname === "/event") return json(200, trip.run(data));
      json(404, { error: "无此操作" });
    } catch (error) {
      if (
        error instanceof RangeError ||
        error instanceof SyntaxError ||
        error instanceof TypeError
      )
        return json(409, { error: error.message });
      console.error(error);
      json(500, { error: "存档失败，请核对当前班车" });
    }
  });
}
if (process.argv[1] === resolve("counter/kiosk.js")) {
  const handle = depot("day.db");
  const server = kiosk(handle.trip);
  server.on("close", handle.close);
  server.listen(4250, "127.0.0.1", () =>
    console.log("http://127.0.0.1:4250"),
  );
}
