export function show({
  state,
  main,
  ui,
  create,
  submit,
  notify,
  open,
}) {
  const { sheet } = state;
  if (!sheet.here) {
    main.append(ui("h2", "全部车次已结束"));
    return;
  }
  const filter = ui("input", "", {
    placeholder: "输入或扫描票号",
    ariaLabel: "扫码",
  });
  const holder = ui("div");
  const send = ui(
    "button",
    state.cursor === state.calls.length - 1 ? "收车" : "确认发车",
    { disabled: !sheet.canDepart },
  );
  const departure = create("go");
  send.onclick = () => submit(departure, "scan");
  main.append(send, filter, holder);
  function card(t) {
    const off = t.stage === "在途";
    const box = ui("section", "", { id: "bill-" + t.id });
    box.append(
      ui("h2", t.id + " · " + (off ? "应卸" : "待装")),
      ui("p", t.origin + " → " + t.target),
      ui(
        "p",
        t.cargo + " · " + t.kg + " 公斤 · " + t.boxes + " 箱",
      ),
    );
    if (off) {
      const contact = ui("input", "", {
        placeholder: "输入收件代号",
        ariaLabel: "收件代号",
      });
      const accept = ui("button", "签收");
      accept.onclick = () =>
        submit(
          create("receive", { id: t.id, contact: contact.value }),
        );
      box.append(contact, accept);
    } else {
      const absent = create("absent", { id: t.id });
      const skip = ui("button", "登记缺席", {
        className: "warn",
        onclick: () => submit(absent),
      });
      const edit = ui("button", "改票", {
        onclick: () => open("booking", t.id),
      });
      const kg = ui("input", "", {
        type: "number",
        min: 1,
        value: t.kg,
        ariaLabel: "实重",
      });
      const boxes = ui("input", "", {
        type: "number",
        min: 1,
        value: t.boxes,
        ariaLabel: "实箱",
      });
      const load = ui("button", "装车", {
        disabled: !!sheet.off.length,
      });
      load.onclick = () => {
        if (!kg.valueAsNumber || !boxes.valueAsNumber)
          return notify("请确认实重与箱数");
        submit(
          create("load", {
            id: t.id,
            kg: kg.valueAsNumber,
            boxes: boxes.valueAsNumber,
          }),
        );
      };
      box.append(
        ui("label", "实重（公斤）"),
        kg,
        ui("label", "实箱"),
        boxes,
        load,
        edit,
        skip,
      );
    }
    return box;
  }
  function draw() {
    holder.replaceChildren();
    const value = filter.value.trim().toUpperCase();
    const bills = sheet.off
      .concat(sheet.on)
      .filter((b) => b.id.includes(value));
    if (!bills.length)
      holder.append(
        ui("p", value ? "本站无匹配待办" : "本站交接完成"),
      );
    for (const item of bills) holder.append(card(item));
    for (const item of sheet.through)
      holder.append(ui("p", item.id + " 随车至 " + item.target));
  }
  filter.oninput = draw;
  draw();
}
