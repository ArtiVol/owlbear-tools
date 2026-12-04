import OBR from "@owlbear-rodeo/sdk";
import { CLOCK_KEY, EXT_ID } from "./clock";

OBR.onReady(() => {
  OBR.contextMenu.create({
    id: `${EXT_ID}/context-menu`,
    icons: [
      {
        icon: `${import.meta.env.BASE_URL}icon.svg`,
        label: "Часы",
        filter: {
          max: 1,
          every: [{ key: ["metadata", CLOCK_KEY], value: undefined, operator: "!=" }],
        },
      },
    ],
    embed: { url: `${import.meta.env.BASE_URL}menu.html`, height: 120 },
  });
});
