import { reconcile } from "../line/reconcile.js";
import { check } from "../line/service.js";
import { ticket, amend, label } from "../waybill.js";
import { assess, occupancy } from "../line/hold.js";
import { manifest, dispatch, transfer } from "./transfer.js";
import { isDeepStrictEqual } from "node:util";
export class Trip {
  #bills = new Map();
  #receipts = new Map();
  #route;
  #history = [];
  #write;
  constructor(route, events = [], write = () => {}) {
    this.#route = structuredClone(route);
    for (const event of events) {
      const receipt = this.run(event.action);
      check(
        isDeepStrictEqual(receipt, event.receipt) &&
          this.#receipts.size === event.receipt.version,
        "流水损坏",
      );
    }
    check(events.length === this.#receipts.size, "重复流水");
    this.#write = write;
  }
  get cursor() {
    return this.#history.length;
  }
  get version() {
    return this.#receipts.size;
  }
  preview(input, edit = false) {
    const old = this.#bills.get(input.id);
    const bill = edit
      ? amend(
          this.get(input.id),
          input.changes,
          this.#route,
          this.cursor,
        )
      : ticket(input, this.#route, this.cursor);
    if (!edit) check(!old, "票号已使用");
    const spans = occupancy(
      this.#route,
      this.#bills.values(),
      edit ? bill.id : null,
    );
    return {
      version: this.version,
      bill,
      description: label(bill),
      ...assess(spans, bill),
    };
  }
  get(id) {
    const item = this.#bills.get(id);
    check(item, "未找到货票");
    return structuredClone(item);
  }
  view() {
    const bills = [...this.#bills.values()];
    const sheet = manifest(this.#route, this.cursor, bills);
    return structuredClone({
      version: this.version,
      cursor: this.cursor,
      calls: this.#route.calls,
      spans: occupancy(this.#route, bills),
      sheet,
      history: this.#history,
      bills,
    });
  }
  balance() {
    return reconcile(this.view());
  }
  trace(id) {
    const bill = this.get(id);
    const chain = [];
    for (const { receipt } of this.#receipts.values()) {
      if (
        receipt.bill?.id === id ||
        receipt.departure?.ids.includes(id)
      )
        chain.push(receipt);
    }
    return structuredClone({ bill, chain });
  }
  run(raw) {
    const action = structuredClone(raw);
    const { type, key, version, id } = action;
    check(
      typeof key === "string" &&
        key.length > 0 &&
        key.length <= 64,
      "无效流水",
    );
    const prev = this.#receipts.get(key);
    if (prev) {
      check(
        isDeepStrictEqual(prev.action, action),
        "流水内容不同",
      );
      return structuredClone(prev.receipt);
    }
    check(version === this.version, "班车记录已变更，请刷新核对");
    check(this.cursor < this.#route.calls.length, "本班已收车");
    const receipt = {
      type,
      key,
      version: version + 1,
      call: this.cursor,
    };
    if (type === "issue" || type === "edit") {
      const preview = this.preview(action, type === "edit");
      check(preview.fits, "剩余舱位不足");
      receipt.bill = { ...preview.bill, stage: "待装" };
    } else {
      const bills = [...this.#bills.values()];
      if (type === "go")
        receipt.departure = dispatch(
          this.#route,
          this.cursor,
          bills,
          occupancy(this.#route, bills),
        );
      else
        receipt.bill = transfer(
          this.get(id),
          action,
          manifest(this.#route, this.cursor, bills),
          this.cursor,
        );
    }
    const event = { action, receipt };
    this.#write?.(structuredClone(event));
    if (receipt.bill) this.#bills.set(id, receipt.bill);
    else this.#history.push(receipt.departure);
    this.#receipts.set(key, event);
    return structuredClone(receipt);
  }
}
