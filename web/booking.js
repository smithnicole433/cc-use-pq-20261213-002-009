export function show(
  { state, main, ui, live, notify, api, create, submit },
  editId,
) {
  const old = state.bills.find((t) => t.id === editId);
  if (
    state.cursor >= state.calls.length - 1 ||
    (old && old.stage !== "待装")
  ) {
    main.append(ui("p", "当前无法受理"));
    return;
  }
  const form = ui("form");
  const output = ui("div");
  const fields = {};
  function add(name, title, control, value, disabled = false) {
    const label = ui("label", title);
    control.name = name;
    control.required = true;
    control.disabled = disabled;
    if (value !== undefined) control.value = value;
    fields[name] = control;
    label.append(control);
    form.append(label);
  }
  function select(options) {
    const el = ui("select");
    for (const [value, text] of options)
      el.add(new Option(text, value));
    return el;
  }
  function number() {
    return ui("input", "", {
      type: "number",
      inputMode: "numeric",
      min: 1,
    });
  }
  const stops = state.calls
    .slice(state.cursor)
    .map((x) => [x.index, x.label]);
  form.append(ui("h2", old ? "改票 " + old.id : "受理托运"));
  add(
    "id",
    "票号",
    ui("input", "", { maxLength: 20 }),
    old?.id,
    !!old,
  );
  add(
    "from",
    "装车站",
    select(stops.slice(0, -1)),
    old?.from,
    !!old,
  );
  add("to", "交付站", select(stops.slice(1)), old?.to);
  add(
    "cargo",
    "货类",
    select(["百货", "果蔬", "空箱"].map((x) => [x, x])),
    old?.cargo,
    !!old,
  );
  add("kg", "重量（公斤）", number(), old?.kg);
  add("boxes", "周转箱数", number(), old?.boxes);
  add(
    "contact",
    "收件代号",
    ui("input", "", { maxLength: 32 }),
    old?.contact,
  );
  form.append(ui("button", "核舱"));
  let revision = 0;
  form.oninput = () => {
    revision++;
    output.replaceChildren();
    notify("");
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    output.replaceChildren();
    const id = ++revision;
    const data = Object.fromEntries(
      Object.entries(fields).map(([k, el]) => [k, el.value]),
    );
    for (const key of ["from", "to", "kg", "boxes"])
      data[key] = Number(data[key]);
    const { kg, boxes, to, contact } = data;
    const action = old
      ? create("edit", {
          id: old.id,
          changes: { kg, boxes, to, contact },
        })
      : create("issue", data);
    try {
      const quote = await api("/preview", action);
      if (!live() || id !== revision) return;
      if (quote.version !== state.version) {
        notify("班车记录已变更，请重新进入托运");
        return;
      }
      notify("");
      const box = ui("section");
      box.append(
        ui("h2", quote.fits ? "舱位可用" : "舱位不足"),
        ui("p", quote.description),
        ui(
          "p",
          "全程可用 " +
            quote.maxKg +
            " 公斤，" +
            quote.maxBoxes +
            " 箱",
        ),
      );
      for (const lack of quote.conflicts)
        box.append(
          ui(
            "p",
            lack.from +
              " 至 " +
              lack.to +
              " 缺 " +
              lack.kg +
              " 公斤 / " +
              lack.boxes +
              " 箱",
          ),
        );
      if (quote.fits) {
        const button = ui("button", old ? "确认改票" : "出票");
        button.onclick = async () => {
          if (id !== revision) return;
          const inputs = Array.from(form.elements)
            .filter((el) => !el.disabled)
            .concat(button);
          inputs.forEach((el) => (el.disabled = true));
          await submit(action, "lookup", data.id);
          inputs.forEach((el) => (el.disabled = false));
        };
        box.append(button);
      }
      output.append(box);
    } catch (error) {
      if (id === revision) notify(error.message);
    }
  };
  main.append(form, output);
}
