import { check } from "./service.js";
export function occupancy(route, bills, exclude = null) {
  const spans = route.spans.map((x) => ({
    ...x,
    usedKg: 0,
    usedBoxes: 0,
    ids: [],
  }));
  for (const item of bills) {
    if (
      item.id === exclude ||
      ["撤票", "缺席"].includes(item.stage)
    )
      continue;
    for (let i = item.from; i < item.to; i++) {
      const s = spans[i];
      s.usedKg += item.kg;
      s.usedBoxes += item.boxes;
      s.ids.push(item.id);
      check(
        s.usedKg <= s.kg && s.usedBoxes <= s.boxes,
        "舱位记录超限",
      );
    }
  }
  return spans.map((s) => ({
    ...s,
    freeKg: s.kg - s.usedKg,
    freeBoxes: s.boxes - s.usedBoxes,
  }));
}
export function assess(spans, ticket) {
  const covered = spans.slice(ticket.from, ticket.to);
  check(covered.length > 0, "无可用区段");
  const conflicts = [];
  for (const s of covered) {
    const kg = Math.max(0, ticket.kg - s.freeKg);
    const boxes = Math.max(0, ticket.boxes - s.freeBoxes);
    if (kg || boxes)
      conflicts.push({
        index: s.index,
        from: s.from,
        to: s.to,
        kg,
        boxes,
      });
  }
  return {
    fits: conflicts.length === 0,
    conflicts,
    maxKg: Math.min(...covered.map((s) => s.freeKg)),
    maxBoxes: Math.min(...covered.map((s) => s.freeBoxes)),
    covered,
  };
}
export function verifyLoad(span, items) {
  const onboard = items.filter((t) => t.stage === "在途");
  const kg = onboard.reduce((n, t) => n + t.kg, 0);
  const boxes = onboard.reduce((n, t) => n + t.boxes, 0);
  const ids = new Set(onboard.map((t) => t.id));
  check(
    ids.size === span.ids.length &&
      span.ids.every((id) => ids.has(id)),
    "装车清单与区段占用不一致",
  );
  check(
    kg === span.usedKg && boxes === span.usedBoxes,
    "实载与托运不符",
  );
  return { kg, boxes, ids: [...ids].sort() };
}
