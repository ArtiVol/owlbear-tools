import OBR, { Theme } from "@owlbear-rodeo/sdk";
import {
  ClockData,
  COLORS,
  deleteClock,
  focusClock,
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  svgClock,
  updateClock,
} from "./clock";

export function applyTheme(theme: Theme) {
  const s = document.documentElement.style;
  s.setProperty("--bg", theme.background.paper);
  s.setProperty("--bg-2", theme.background.default);
  s.setProperty("--text", theme.text.primary);
  s.setProperty("--text-2", theme.text.secondary);
  s.setProperty("--accent", theme.primary.main);
  s.setProperty("--accent-text", theme.primary.contrastText);
  document.documentElement.dataset.mode = theme.mode;
}

export function watchTheme() {
  OBR.theme.getTheme().then(applyTheme);
  OBR.theme.onChange(applyTheme);
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function colorSwatches(selected: string, name: string) {
  return COLORS.map(
    (c) =>
      `<label class="swatch" title="${c.label}" style="--c:${c.value}">
        <input type="radio" name="${name}" value="${c.value}" ${c.value === selected ? "checked" : ""}/>
        <span></span>
      </label>`
  ).join("");
}

/**
 * Renders an editor for one clock into `root` and wires its controls.
 * `compact` hides the delete/focus buttons (used in the context menu).
 */
export function renderEditor(root: HTMLElement, id: string, data: ClockData, compact = false) {
  const nameFocused =
    document.activeElement instanceof HTMLInputElement &&
    document.activeElement.dataset.clock === id &&
    document.activeElement.classList.contains("name");
  // Don't clobber the name while someone is typing it.
  const typedName = nameFocused ? (document.activeElement as HTMLInputElement).value : undefined;

  root.innerHTML = `
    <div class="clock-editor">
      <button class="preview" title="${compact ? "" : "Показать на карте"}">${svgClock(data, compact ? 56 : 64)}</button>
      <div class="fields">
        <input class="name" data-clock="${id}" type="text" maxlength="80" placeholder="Название часов"
          value="${escapeHtml(typedName ?? data.name)}"/>
        <div class="row">
          <button class="step minus" title="Убрать сегмент">−</button>
          <span class="count"><b>${data.filled}</b></span>
          <button class="step plus" title="Заполнить сегмент">+</button>
          <label class="seg-label" title="Число сегментов">из
            <input class="segments" type="number" min="${MIN_SEGMENTS}" max="${MAX_SEGMENTS}" value="${data.segments}"/>
          </label>
        </div>
        <div class="row colors">${colorSwatches(data.color, `color-${id}`)}</div>
      </div>
      ${compact ? "" : `<button class="icon delete" title="Удалить часы">✕</button>`}
    </div>`;

  const nameInput = root.querySelector<HTMLInputElement>(".name")!;
  if (nameFocused) {
    nameInput.focus();
    nameInput.setSelectionRange(nameInput.value.length, nameInput.value.length);
  }
  let nameTimer: number | undefined;
  nameInput.addEventListener("input", () => {
    window.clearTimeout(nameTimer);
    nameTimer = window.setTimeout(() => updateClock(id, { name: nameInput.value }), 400);
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") nameInput.blur();
  });
  nameInput.addEventListener("change", () => {
    window.clearTimeout(nameTimer);
    updateClock(id, { name: nameInput.value });
  });

  root.querySelector(".minus")!.addEventListener("click", () =>
    updateClock(id, (d) => ({ filled: d.filled - 1 }))
  );
  root.querySelector(".plus")!.addEventListener("click", () =>
    updateClock(id, (d) => ({ filled: d.filled + 1 }))
  );

  const seg = root.querySelector<HTMLInputElement>(".segments")!;
  seg.addEventListener("change", () => {
    const n = parseInt(seg.value, 10);
    if (Number.isNaN(n)) {
      seg.value = String(data.segments);
      return;
    }
    updateClock(id, { segments: n });
  });

  root.querySelectorAll<HTMLInputElement>(".colors input").forEach((input) =>
    input.addEventListener("change", () => updateClock(id, { color: input.value }))
  );

  if (!compact) {
    root.querySelector(".preview")!.addEventListener("click", () => focusClock(id));
    // Two-step delete: modal dialogs are blocked inside Owlbear's iframes.
    const del = root.querySelector<HTMLButtonElement>(".delete")!;
    del.addEventListener("click", () => {
      if (del.classList.contains("armed")) {
        deleteClock(id);
      } else {
        del.classList.add("armed");
        del.textContent = "Удалить?";
        window.setTimeout(() => {
          del.classList.remove("armed");
          del.textContent = "✕";
        }, 3000);
      }
    });
  } else {
    // Right-click on the preview in the menu also works as quick +1 / −1
    const preview = root.querySelector<HTMLButtonElement>(".preview")!;
    preview.title = "Клик: +1, правый клик: −1";
    preview.addEventListener("click", () => updateClock(id, (d) => ({ filled: d.filled + 1 })));
    preview.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      updateClock(id, (d) => ({ filled: d.filled - 1 }));
    });
  }
}
