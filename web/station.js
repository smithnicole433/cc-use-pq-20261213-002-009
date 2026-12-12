const get = (q) => document.querySelector(q);
const main = get("main");
let turn = 0;
let busy = false;
function ui(tag, text = "", props = {}) {
  const el = document.createElement(tag);
  el.textContent = text;
  Object.assign(el, props);
  return el;
}
function message(text) {
  get("#info").textContent = text;
}
async function api(path, data) {
  const response = await fetch(
    path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const body = await response.json();
  if (!response.ok) throw Error(body.error);
  return body;
}
function station({ state, main, ui }) {
  main.append(ui("h2", "沿途余舱"));
  for (const s of state.spans) {
    const box = ui("section");
    const ended = s.index < state.cursor;
    box.append(ui("strong", s.from + " → " + s.to));
    const line = ended
      ? "实载 " + s.usedKg + " 公斤 · " + s.usedBoxes + " 箱"
      : "余 " + s.freeKg + " 公斤 · " + s.freeBoxes + " 箱";
    box.append(ui("p", line));
    for (const [name, used, max] of [
      ["载重", s.usedKg, s.kg],
      ["箱位", s.usedBoxes, s.boxes],
    ]) {
      box.append(
        ui("meter", "", { value: used, max, ariaLabel: name }),
      );
    }
    main.append(box);
  }
}
const pages = {
  booking: () => import("./booking.js"),
  lookup: () => import("./lookup.js"),
  scan: () => import("./scan.js"),
  station: async () => ({ show: station }),
};
async function open(page = "station", arg, notice = "") {
  if (busy) return;
  const id = ++turn;
  const live = () => id === turn;
  main.replaceChildren();
  message("同步中…");
  for (const item of document.querySelectorAll("nav button"))
    item.setAttribute(
      "aria-current",
      String(item.dataset.page === page),
    );
  try {
    const [state, view] = await Promise.all([
      api("/trip"),
      pages[page](),
    ]);
    if (!live()) return;
    get("h1").textContent = state.sheet.here?.label ?? "已收车";
    get("#load").textContent =
      "待装 " +
      state.sheet.on.length +
      " · 应卸 " +
      state.sheet.off.length +
      " · 过站 " +
      state.sheet.through.length;
    const notify = (text) => {
      if (live()) message(text);
    };
    async function submit(action, next = page, detail) {
      if (!live() || busy) return;
      busy = true;
      try {
        const result = await api("/event", {
          ...action,
          version: state.version,
        });
        busy = false;
        await open(
          next,
          detail,
          "办理成功 · 流水 " + result.version,
        );
      } catch (error) {
        busy = false;
        notify(error.message);
      }
    }
    function create(type, fields = {}) {
      return { ...fields, type, key: crypto.randomUUID() };
    }
    message(notice);
    await view.show(
      {
        state,
        main,
        ui,
        open,
        live,
        notify,
        api,
        create,
        submit,
      },
      arg,
    );
    if (live()) performance.mark("view-" + page);
  } catch (error) {
    if (live()) {
      message(error.message);
      main.replaceChildren(
        ui("button", "刷新", { onclick: () => open(page, arg) }),
      );
    }
  }
}
for (const el of document.querySelectorAll("nav button"))
  el.onclick = () => open(el.dataset.page);
open();
