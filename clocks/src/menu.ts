import OBR from "@owlbear-rodeo/sdk";
import "./style.css";
import { getClockData } from "./clock";
import { renderEditor, watchTheme } from "./ui";

const app = document.querySelector<HTMLDivElement>("#app")!;

OBR.onReady(async () => {
  watchTheme();
  const selection = (await OBR.player.getSelection()) ?? [];
  const id = selection[0];
  if (!id) return;

  let lastJson = "";
  const render = async () => {
    const [item] = await OBR.scene.items.getItems([id]);
    const data = item && getClockData(item);
    if (!data) {
      app.textContent = "Часы не найдены";
      return;
    }
    const json = JSON.stringify(data);
    if (json === lastJson) return;
    lastJson = json;
    renderEditor(app, id, data, true);
  };

  await render();
  OBR.scene.items.onChange(render);
});
