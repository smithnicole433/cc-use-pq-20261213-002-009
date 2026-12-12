import { check } from "./service.js";
export function reconcile(view) {
  const { history, bills, cursor, spans } = view;
  check(history.length === cursor, "行程进度与发车记录不符");
  const movements = new Map();
  const stations = [];
  let kg = 0,
    boxes = 0;
  for (const dep of history) {
    const { index, ids } = dep;
    check(index === stations.length, "发车站次错位");
    const picked = bills.filter((t) => t.loadedAt === index);
    const handed = bills.filter((t) => t.receivedAt === index);
    const adds = picked.reduce((v, t) => v + t.kg, 0);
    const drops = handed.reduce((v, t) => v + t.kg, 0);
    for (const item of handed) {
      check(
        movements.has(item.id) && item.to === index,
        "签收链断开",
      );
      movements.delete(item.id);
      boxes -= item.boxes;
    }
    for (const item of picked) {
      check(
        !movements.has(item.id) && item.from === index,
        "装车链重复",
      );
      movements.set(item.id, item);
      boxes += item.boxes;
    }
    kg += adds - drops;
    check(kg === dep.kg && boxes === dep.boxes, "区段实载不平");
    check(
      movements.size === ids.length &&
        [...movements.keys()].every((id) => ids.includes(id)),
      "发车货票不符",
    );
    const span = spans[index];
    if (span)
      check(
        span.usedKg === kg && span.usedBoxes === boxes,
        "发车后货量变化",
      );
    else
      check(
        dep.terminal && kg === 0 && boxes === 0,
        "收车有遗留",
      );
    stations.push({
      index,
      adds,
      drops,
      kg,
      boxes,
      loaded: picked.map((x) => x.id),
      unloaded: handed.map((x) => x.id),
    });
  }
  const settled = bills.filter((t) => t.stage === "签收");
  const omitted = bills.filter((t) => t.stage === "缺席");
  return {
    stations,
    settled: settled.length,
    omitted: omitted.length,
    carried: [...movements.keys()],
    kg,
    boxes,
  };
}
