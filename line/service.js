export function check(condition, why) {
  if (!condition) throw new RangeError(why);
}
export function units(value, max, label, min = 1) {
  check(
    Number.isSafeInteger(value) && value >= min && value <= max,
    label + "无效",
  );
  return value;
}
export function route(stops, limits) {
  check(
    Array.isArray(stops) &&
      stops.length >= 3 &&
      stops.length <= 80,
    "停靠表不完整",
  );
  check(limits.length === stops.length - 1, "区段与站点不符");
  const calls = stops.map(({ village, at, accepts }, index) => {
    check(
      typeof village === "string" && village.trim(),
      "站名为空",
    );
    units(at, 1439, "时刻", 0);
    if (index)
      check(at > stops[index - 1].at, "到站必须依次递增");
    check(
      Array.isArray(accepts) && accepts.length,
      "缺少服务类别",
    );
    return {
      index,
      village,
      at,
      accepts: [...new Set(accepts)],
      label: village + " " + clock(at),
    };
  });
  const spans = limits.map(({ kg, boxes }, i) => ({
    index: i,
    from: calls[i].label,
    to: calls[i + 1].label,
    kg: units(kg, 4000, "载重"),
    boxes: units(boxes, 300, "箱位"),
  }));
  return { calls, spans };
}
export function clock(at) {
  return (
    String(Math.floor(at / 60)).padStart(2, "0") +
    ":" +
    String(at % 60).padStart(2, "0")
  );
}
export function market() {
  const names = [
    "县集散中心",
    "枣园",
    "茶坡",
    "南湾",
    "石桥",
    "荷塘",
    "竹溪",
    "东集",
  ];
  const calls = names
    .concat(names.slice(0, -1).reverse())
    .map((village, i) => ({
      village,
      at: 390 + 24 * i + (i >= 7 ? 65 : 0),
      accepts:
        village === "南湾"
          ? ["百货", "空箱"]
          : ["百货", "果蔬", "空箱"],
    }));
  return route(
    calls,
    calls.slice(1).map((_, index) => ({
      kg: index === 3 ? 90 : index < 7 ? 160 : 200,
      boxes: index === 9 ? 9 : 16,
    })),
  );
}
