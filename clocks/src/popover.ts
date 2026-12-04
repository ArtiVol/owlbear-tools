import OBR, { Item } from "@owlbear-rodeo/sdk";
import "./style.css";
import { COLORS, createClock, getClockData, isClock, MAX_SEGMENTS, MIN_SEGMENTS, PRESET_SEGMENTS } from "./clock";
import { colorSwatches, renderEditor, watchTheme } from "./ui";

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <header>
    <h1>Часы прогресса</h1>
  </header>
  <section class="create">
    <input id="new-name" type="text" maxlength="80" placeholder="Название, например «Стража на хвосте»"/>
    <div class="row presets">
      ${PRESET_SEGMENTS.map(
        (n, i) => `<label class="preset"><input type="radio" name="new-seg" value="${n}" ${i === 0 ? "checked" : ""}/><span>${n}</span></label>`
      ).join("")}
      <input id="new-seg-custom" type="number" min="${MIN_SEGMENTS}" max="${MAX_SEGMENTS}" placeholder="своё" title="Своё число сегментов"/>
    </div>
    <div class="row colors">${colorSwatches(COLORS[0].value, "new-color")}</div>
    <button id="add" class="primary">Поставить на карту</button>
  </section>
  <section class="list">
    <h2>Часы на этой сцене</h2>
    <div id="clocks"></div>
  </section>`;

const nameInput = app.querySelector<HTMLInputElement>("#new-name")!;
const customSeg = app.querySelector<HTMLInputElement>("#new-seg-custom")!;
const addButton = app.querySelector<HTMLButtonElement>("#add")!;
const list = app.querySelector<HTMLDivElement>("#clocks")!;

customSeg.addEventListener("input", () => {
  if (customSeg.value) app.querySelectorAll<HTMLInputElement>('input[name="new-seg"]').forEach((r) => (r.checked = false));
});
app.querySelectorAll<HTMLInputElement>('input[name="new-seg"]').forEach((r) =>
  r.addEventListener("change", () => (customSeg.value = ""))
);

async function add() {
  const custom = parseInt(customSeg.value, 10);
  const preset = app.querySelector<HTMLInputElement>('input[name="new-seg"]:checked');
  const segments = Number.isNaN(custom) ? Number(preset?.value ?? 4) : custom;
  const color = app.querySelector<HTMLInputElement>('input[name="new-color"]:checked')?.value ?? COLORS[0].value;
  addButton.disabled = true;
  try {
    await createClock({ name: nameInput.value.trim(), segments, filled: 0, color });
    nameInput.value = "";
  } finally {
    addButton.disabled = false;
  }
}
addButton.addEventListener("click", add);
nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") add();
});

// ---------- list of clocks in the scene ----------

const rows = new Map<string, { el: HTMLDivElement; json: string }>();

function renderList(items: Item[]) {
  const clocks = items.filter(isClock).sort((a, b) => a.zIndex - b.zIndex);
  const seen = new Set<string>();
  for (const item of clocks) {
    const data = getClockData(item)!;
    const json = JSON.stringify(data);
    seen.add(item.id);
    let row = rows.get(item.id);
    if (!row) {
      const el = document.createElement("div");
      el.className = "clock-row";
      row = { el, json: "" };
      rows.set(item.id, row);
    }
    list.appendChild(row.el); // keeps order
    if (row.json !== json) {
      row.json = json;
      renderEditor(row.el, item.id, data);
    }
  }
  for (const [id, row] of rows) {
    if (!seen.has(id)) {
      row.el.remove();
      rows.delete(id);
    }
  }
  if (clocks.length === 0) list.innerHTML = `<p class="empty">Пока нет часов. Создай первые выше.</p>`;
  else list.querySelector(".empty")?.remove();
}

function setSceneReady(ready: boolean) {
  addButton.disabled = !ready;
  if (!ready) {
    rows.clear();
    list.innerHTML = `<p class="empty">Открой сцену, чтобы добавлять часы.</p>`;
  } else {
    OBR.scene.items.getItems().then(renderList);
  }
}

OBR.onReady(async () => {
  watchTheme();
  OBR.scene.items.onChange(renderList);
  OBR.scene.onReadyChange(setSceneReady);
  setSceneReady(await OBR.scene.isReady());
});
