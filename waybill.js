import { check, units } from "./line/service.js";
export function ticket(raw, route, cursor) {
  check(raw && typeof raw === "object", "缺少委托");
  const { id, from, to, kg, boxes, cargo, contact } = raw;
  check(
    typeof id === "string" && /^[A-Z][A-Z0-9-]{1,19}$/.test(id),
    "票号为二至二十位大写字母、数字或短横线，字母开头",
  );
  units(from, route.calls.length - 2, "上车站次", 0);
  units(to, route.calls.length - 1, "收货站次", from + 1);
  check(from >= cursor, "已驶离发货站");
  const origin = route.calls[from];
  const target = route.calls[to];
  check(origin.village !== target.village, "同村不可托运");
  check(["百货", "果蔬", "空箱"].includes(cargo), "类别未知");
  check(
    origin.accepts.includes(cargo) &&
      target.accepts.includes(cargo),
    "站点不能交接此类货物",
  );
  units(kg, 4000, "整公斤重量");
  units(boxes, 300, "箱数");
  check(
    typeof contact === "string" &&
      contact.trim() &&
      contact.length <= 32,
    "收件代号无效",
  );
  const duration = target.at - origin.at;
  check(
    cargo !== "果蔬" || duration <= 150,
    "果蔬在途超过150分钟",
  );
  return {
    id,
    from,
    to,
    kg,
    boxes,
    cargo,
    contact: contact.trim(),
    duration,
    origin: origin.label,
    target: target.label,
  };
}
export function amend(item, changes, route, cursor) {
  check(item.stage === "待装", "仅待装货物可变更");
  check(
    Object.keys(changes).every((k) =>
      ["to", "kg", "boxes", "contact"].includes(k),
    ),
    "不得更换始发站、票号或货类",
  );
  return ticket({ ...item, ...changes }, route, cursor);
}
export function label(item) {
  return [
    item.id,
    item.origin + " → " + item.target,
    item.cargo,
    item.kg + "公斤",
    item.boxes + "箱",
    item.contact,
  ].join(" / ");
}
export function seed(route) {
  const result = [];
  for (let i = 0; i < route.calls.length - 1; i++) {
    for (let z = 0; z < 6; z++) {
      result.push({
        id: "J" + (100 + i * 6 + z),
        from: i,
        to: i + 1,
        kg: 4 + z,
        boxes: 1,
        cargo: z === 5 ? "空箱" : "百货",
        contact: "店" + (100 + i * 6 + z),
      });
    }
  }
  return result;
}
