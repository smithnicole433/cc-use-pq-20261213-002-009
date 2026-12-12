export async function show(
  { state, main, ui, open, notify, live, api, submit, create },
  initial,
) {
  const find = ui("input", "", {
    value: initial ?? "",
    placeholder: "票号或收件代号",
    ariaLabel: "查询",
  });
  const summary = ui("div");
  const list = ui("div");
  const report = ui("button", "发车对账");
  const stats = ui("div");
  report.onclick = async () => {
    try {
      const result = await api("/balance");
      if (!live()) return;
      const box = ui("section");
      box.append(
        ui("h2", "已发车 " + result.stations.length + " 站"),
        ui(
          "p",
          "当前签收 " +
            result.settled +
            " 票 · 缺席 " +
            result.omitted +
            " 票",
        ),
      );
      for (const s of result.stations) {
        const details = ui("details");
        details.append(
          ui(
            "summary",
            state.calls[s.index].label +
              " 发车 " +
              s.kg +
              " 公斤 " +
              s.boxes +
              " 箱",
          ),
          ui(
            "p",
            "装入 " + s.adds + " 公斤 · " + s.loaded.join("、"),
          ),
          ui(
            "p",
            "卸下 " +
              s.drops +
              " 公斤 · " +
              s.unloaded.join("、"),
          ),
        );
        box.append(details);
      }
      stats.replaceChildren(box);
    } catch (error) {
      notify(error.message);
    }
  };
  main.append(find, report, stats, summary, list);
  let version = 0;
  async function trace(id) {
    const n = ++version;
    summary.replaceChildren();
    try {
      const data = await api("/trace/" + encodeURIComponent(id));
      if (!live() || n !== version) return;
      if (data.chain.at(-1).version > state.version) {
        notify("有新交接，请重新查票");
        return;
      }
      const box = ui("section");
      const { bill } = data;
      box.append(
        ui("h2", bill.id + " · " + bill.stage),
        ui("p", bill.origin + " → " + bill.target),
        ui(
          "p",
          bill.cargo +
            " · " +
            bill.kg +
            " 公斤 / " +
            bill.boxes +
            " 箱 · 收件 " +
            bill.contact,
        ),
      );
      for (const event of data.chain) {
        const title = {
          issue: "出票",
          edit: "改票",
          cancel: "撤票",
          load: "装车",
          absent: "缺席",
          receive: "签收",
          go: "发车",
        }[event.type];
        const t = event.bill;
        const detail = t
          ? " · " +
            t.target +
            " " +
            t.kg +
            "公斤 " +
            t.boxes +
            "箱"
          : "";
        box.append(
          ui(
            "p",
            event.version +
              " · " +
              state.calls[event.call].label +
              " " +
              title +
              detail,
          ),
        );
      }
      if (bill.stage === "待装") {
        const cancel = create("cancel", { id });
        box.append(
          ui("button", "改票", {
            onclick: () => open("booking", id),
          }),
          ui("button", "撤票", {
            className: "warn",
            onclick: () => submit(cancel, "lookup", id),
          }),
        );
      }
      summary.append(box);
    } catch (error) {
      if (n === version) notify(error.message);
    }
  }
  function search() {
    version++;
    summary.replaceChildren();
    const query = find.value.trim().toUpperCase();
    const matches = state.bills.filter(
      (t) =>
        t.id.includes(query) ||
        t.contact.toUpperCase().includes(query),
    );
    list.replaceChildren(
      ui("p", "找到 " + matches.length + " 票"),
    );
    let limit = 0;
    const more = ui("button", "继续显示");
    function chunk() {
      more.remove();
      for (const t of matches.slice(limit, limit + 12)) {
        list.append(
          ui("button", t.id + " · " + t.stage, {
            onclick: () => trace(t.id),
          }),
        );
      }
      limit += 12;
      if (limit < matches.length) list.append(more);
    }
    more.onclick = chunk;
    chunk();
  }
  find.oninput = search;
  search();
  if (initial) await trace(initial);
}
