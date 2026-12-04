import OBR from "@owlbear-rodeo/sdk";
import { CLOCK_KEY, EXT_ID, getClockData, segmentAt, toggleSegment, updateClock } from "./clock";

const ICON = `${import.meta.env.BASE_URL}icon.svg`;
const TOOL_ID = `${EXT_ID}/tool`;
const isClockTarget = [{ key: ["metadata", CLOCK_KEY], value: undefined, operator: "!=" as const }];

OBR.onReady(() => {
  OBR.contextMenu.create({
    id: `${EXT_ID}/context-menu`,
    icons: [
      {
        icon: ICON,
        label: "Часы",
        filter: { max: 1, every: isClockTarget },
      },
    ],
    embed: { url: `${import.meta.env.BASE_URL}menu.html`, height: 120 },
  });

  // Toolbar tool: with it active, a click on a clock's cell lights it up.
  OBR.tool.create({
    id: TOOL_ID,
    icons: [{ icon: ICON, label: "Часы: отмечать ячейки" }],
    defaultMode: `${TOOL_ID}/mark`,
  });

  OBR.tool.createMode({
    id: `${TOOL_ID}/mark`,
    icons: [
      {
        icon: ICON,
        label: "Клик по ячейке",
        filter: { activeTools: [TOOL_ID] },
      },
    ],
    cursors: [
      { cursor: "pointer", filter: { target: isClockTarget } },
      { cursor: "default" },
    ],
    async onToolClick(_context, event) {
      const target = event.target;
      const data = target && getClockData(target);
      if (!target || !data) return;
      const segment = segmentAt(target, data, event.pointerPosition);
      if (segment === undefined) return;
      await updateClock(target.id, (d) => ({ filled: toggleSegment(d, segment) }));
    },
  });
});
