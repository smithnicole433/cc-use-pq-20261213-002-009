import { check } from "../line/service.js";
import { verifyLoad } from "../line/hold.js";
export function manifest(route, cursor, bills) {
  const here = route.calls[cursor];
  const off = [],
    on = [],
    through = [];
  for (const bill of bills) {
    if (bill.stage === "在途") {
      check(bill.to >= cursor, "漏卸");
      if (bill.to === cursor) off.push(bill);
      else through.push(bill);
    }
    if (bill.stage === "待装" && bill.from === cursor)
      on.push(bill);
  }
  return {
    here,
    off,
    on,
    through,
    canDepart: !off.length && !on.length && !!here,
  };
}
export function transfer(ticket, action, manifest, cursor) {
  const { type } = action;
  check(ticket, "票号不存在");
  if (type === "cancel") {
    check(ticket.stage === "待装", "已办理不可撤销");
    return { ...ticket, stage: "撤票", cancelledAt: cursor };
  }
  if (type === "receive") {
    check(
      ticket.stage === "在途" && ticket.to === cursor,
      "不是本站应卸货物",
    );
    check(action.contact === ticket.contact, "收件代号不一致");
    return { ...ticket, stage: "签收", receivedAt: cursor };
  }
  check(type === "load" || type === "absent", "未知交接动作");
  check(
    ticket.stage === "待装" && ticket.from === cursor,
    "不是本站待装货物",
  );
  if (type === "absent")
    return { ...ticket, stage: "缺席", missedAt: cursor };
  check(!manifest.off.length, "请先完成卸货");
  check(
    action.kg === ticket.kg && action.boxes === ticket.boxes,
    "实测不符，请先办理改票",
  );
  return { ...ticket, stage: "在途", loadedAt: cursor };
}
export function dispatch(route, cursor, items, spans) {
  const sheet = manifest(route, cursor, items);
  check(sheet.here, "全程已结束");
  check(sheet.canDepart, "本站仍有待处理票据");
  if (cursor === route.spans.length) {
    check(!sheet.through.length, "末站仍有在途货物");
    return {
      index: cursor,
      terminal: true,
      ids: [],
      kg: 0,
      boxes: 0,
    };
  }
  return {
    index: cursor,
    terminal: false,
    ...verifyLoad(spans[cursor], items),
  };
}
