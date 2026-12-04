import OBR, {
  buildPath,
  buildText,
  Command,
  isPath,
  isText,
  Item,
  PathCommand,
  Vector2,
} from "@owlbear-rodeo/sdk";

export const EXT_ID = "arti.clocks";
/** Metadata on the clock's base item: the clock's state. */
export const CLOCK_KEY = `${EXT_ID}/clock`;
/** Metadata on the clock's attached parts: which part it is. */
export const PART_KEY = `${EXT_ID}/part`;

export interface ClockData {
  name: string;
  segments: number;
  filled: number;
  color: string;
  /** Radius in scene pixels, fixed at creation. */
  radius: number;
}

type PartRole = "fill" | "frame" | "label";
const ROLES: PartRole[] = ["fill", "frame", "label"];

export const COLORS = [
  { value: "#c0392b", label: "Угроза" },
  { value: "#d68910", label: "Тревога" },
  { value: "#2e86c1", label: "Проект" },
  { value: "#28b463", label: "Успех" },
  { value: "#8e44ad", label: "Мистика" },
  { value: "#7f8c8d", label: "Нейтральные" },
];

export const PRESET_SEGMENTS = [4, 6, 8, 10, 12];
export const MIN_SEGMENTS = 2;
export const MAX_SEGMENTS = 24;

const BG_COLOR = "#1b1b22";
const FRAME_COLOR = "#f2f2f2";

export function getClockData(item: Item): ClockData | undefined {
  const data = item.metadata[CLOCK_KEY] as ClockData | undefined;
  return data && typeof data.segments === "number" ? data : undefined;
}

export function isClock(item: Item): boolean {
  return getClockData(item) !== undefined;
}

export function normalize(data: ClockData): ClockData {
  const segments = Math.round(
    Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, data.segments || 4))
  );
  const filled = Math.round(Math.min(segments, Math.max(0, data.filled || 0)));
  return { ...data, segments, filled, name: (data.name ?? "").slice(0, 80) };
}

// ---------- geometry (clock starts at 12 o'clock, fills clockwise) ----------

function pointAt(r: number, angle: number): [number, number] {
  return [r * Math.cos(angle), r * Math.sin(angle)];
}

const TOP = -Math.PI / 2;
const STEPS_PER_TURN = 96;

function circleCommands(r: number): PathCommand[] {
  const cmds: PathCommand[] = [[Command.MOVE, ...pointAt(r, TOP)]];
  for (let i = 1; i < STEPS_PER_TURN; i++) {
    cmds.push([Command.LINE, ...pointAt(r, TOP + (i / STEPS_PER_TURN) * Math.PI * 2)]);
  }
  cmds.push([Command.CLOSE]);
  return cmds;
}

function sectorCommands(r: number, fraction: number): PathCommand[] {
  if (fraction >= 1) return circleCommands(r);
  const end = fraction * Math.PI * 2;
  const steps = Math.max(2, Math.ceil(STEPS_PER_TURN * fraction));
  const cmds: PathCommand[] = [[Command.MOVE, 0, 0]];
  for (let i = 0; i <= steps; i++) {
    cmds.push([Command.LINE, ...pointAt(r, TOP + (i / steps) * end)]);
  }
  cmds.push([Command.CLOSE]);
  return cmds;
}

function frameCommands(r: number, segments: number): PathCommand[] {
  const cmds = circleCommands(r);
  for (let i = 0; i < segments; i++) {
    cmds.push([Command.MOVE, 0, 0]);
    cmds.push([Command.LINE, ...pointAt(r, TOP + (i / segments) * Math.PI * 2)]);
  }
  return cmds;
}

/**
 * SVG preview for the UI. Every segment is its own <path data-seg="N">
 * (1-based) so the editor can make segments clickable.
 */
export function svgClock(data: ClockData, size: number): string {
  const r = size / 2 - 2;
  const c = size / 2;
  const pt = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  const step = (Math.PI * 2) / data.segments;
  let wedges = "";
  for (let i = 0; i < data.segments; i++) {
    const a0 = TOP + i * step;
    const a1 = a0 + step;
    const fill = i < data.filled ? data.color : BG_COLOR;
    wedges += `<path class="seg" data-seg="${i + 1}" d="M ${c} ${c} L ${pt(a0)} A ${r} ${r} 0 0 1 ${pt(a1)} Z"
      fill="${fill}" stroke="${FRAME_COLOR}" stroke-width="1.5" stroke-linejoin="round"/>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${wedges}
    <circle cx="${c}" cy="${c}" r="${r}" stroke="${FRAME_COLOR}" stroke-width="2" fill="none" pointer-events="none"/>
  </svg>`;
}

/**
 * Clicking segment N lights everything up to N; clicking the last lit
 * segment turns it off (so a mis-click is undone by clicking again).
 */
export function toggleSegment(data: ClockData, segment: number): number {
  return segment === data.filled ? segment - 1 : segment;
}

/** Which segment (1-based) of a clock item is under a scene point, if any. */
export function segmentAt(item: Item, data: ClockData, point: Vector2): number | undefined {
  const dx = point.x - item.position.x;
  const dy = point.y - item.position.y;
  const rot = (-item.rotation * Math.PI) / 180;
  const lx = (dx * Math.cos(rot) - dy * Math.sin(rot)) / (item.scale.x || 1);
  const ly = (dx * Math.sin(rot) + dy * Math.cos(rot)) / (item.scale.y || 1);
  if (Math.hypot(lx, ly) > data.radius * 1.05) return undefined;
  let angle = Math.atan2(ly, lx) - TOP;
  angle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.min(data.segments, Math.floor(angle / ((Math.PI * 2) / data.segments)) + 1);
}

// ---------- items ----------

function labelGeometry(r: number) {
  const width = r * 5;
  return {
    width,
    offset: { x: -width / 2, y: r + r * 0.1 },
    fontSize: Math.max(14, Math.round(r * 0.32)),
  };
}

function buildPart(base: Item, data: ClockData, role: PartRole): Item {
  const r = data.radius;
  const common = {
    [PART_KEY]: { role },
  };
  if (role === "fill") {
    return buildPath()
      .commands(data.filled > 0 ? sectorCommands(r, data.filled / data.segments) : circleCommands(r))
      .fillColor(data.color)
      .fillOpacity(data.filled > 0 ? 0.95 : 0)
      .strokeOpacity(0)
      .strokeWidth(0)
      .position(base.position)
      .layer(base.layer)
      .attachedTo(base.id)
      .locked(true)
      .disableHit(true)
      .name("Часы: заполнение")
      .metadata(common)
      .build();
  }
  if (role === "frame") {
    return buildPath()
      .commands(frameCommands(r, data.segments))
      .fillOpacity(0)
      .strokeColor(FRAME_COLOR)
      .strokeOpacity(1)
      .strokeWidth(Math.max(2, r * 0.05))
      .position(base.position)
      .layer(base.layer)
      .attachedTo(base.id)
      .locked(true)
      .disableHit(true)
      .name("Часы: рамка")
      .metadata(common)
      .build();
  }
  const g = labelGeometry(r);
  return buildText()
    .textType("PLAIN")
    .plainText(data.name)
    .width(g.width)
    .height("AUTO")
    .fontSize(g.fontSize)
    .fontWeight(700)
    .textAlign("CENTER")
    .textAlignVertical("TOP")
    .fillColor(data.color)
    .strokeColor("#000000")
    .strokeWidth(3)
    .strokeOpacity(0.8)
    .position({ x: base.position.x + g.offset.x, y: base.position.y + g.offset.y })
    .layer("TEXT")
    .attachedTo(base.id)
    .locked(true)
    .disableHit(true)
    .name("Часы: название")
    .metadata(common)
    .build();
}

export async function createClock(input: Omit<ClockData, "radius">, center?: Vector2) {
  const dpi = await OBR.scene.grid.getDpi();
  const data = normalize({ ...input, radius: dpi * 0.75 });
  if (!center) {
    const [w, h] = await Promise.all([OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
    center = await OBR.viewport.inverseTransformPoint({ x: w / 2, y: h / 2 });
  }
  const base = buildPath()
    .commands(circleCommands(data.radius))
    .fillColor(BG_COLOR)
    .fillOpacity(0.9)
    .strokeColor(FRAME_COLOR)
    .strokeOpacity(0)
    .strokeWidth(0)
    .position(center)
    .layer("PROP")
    .name(data.name ? `Часы: ${data.name}` : "Часы")
    .metadata({ [CLOCK_KEY]: data })
    .build();
  const parts = ROLES.map((role) => buildPart(base, data, role));
  await OBR.scene.items.addItems([base, ...parts]);
  await OBR.player.select([base.id], true);
  return base.id;
}

export async function getClockParts(id: string): Promise<Item[]> {
  const attached = await OBR.scene.items.getItemAttachments([id]);
  return attached.filter((i) => i.attachedTo === id && i.metadata[PART_KEY] !== undefined);
}

/** Apply a change to a clock and redraw its parts. */
export async function updateClock(
  id: string,
  change: Partial<ClockData> | ((data: ClockData) => Partial<ClockData>)
) {
  const [base] = await OBR.scene.items.getItems([id]);
  const current = base && getClockData(base);
  if (!base || !current) return;
  const patch = typeof change === "function" ? change(current) : change;
  const data = normalize({ ...current, ...patch });

  await OBR.scene.items.updateItems([id], (drafts) => {
    for (const d of drafts) {
      d.metadata[CLOCK_KEY] = data;
      d.name = data.name ? `Часы: ${data.name}` : "Часы";
    }
  });

  const parts = await getClockParts(id);
  const present = new Set(parts.map((p) => (p.metadata[PART_KEY] as { role: PartRole }).role));
  if (parts.length > 0) {
    await OBR.scene.items.updateItems(
      parts.map((p) => p.id),
      (drafts) => {
        for (const d of drafts) {
          const role = (d.metadata[PART_KEY] as { role: PartRole }).role;
          if (role === "fill" && isPath(d)) {
            d.commands =
              data.filled > 0
                ? sectorCommands(data.radius, data.filled / data.segments)
                : circleCommands(data.radius);
            d.style.fillColor = data.color;
            d.style.fillOpacity = data.filled > 0 ? 0.95 : 0;
          } else if (role === "frame" && isPath(d)) {
            d.commands = frameCommands(data.radius, data.segments);
          } else if (role === "label" && isText(d)) {
            d.text.plainText = data.name;
            d.text.style.fillColor = data.color;
          }
        }
      }
    );
  }
  // Recreate any part someone deleted by hand.
  const missing = ROLES.filter((r) => !present.has(r));
  if (missing.length > 0) {
    const fresh = { ...base, metadata: { ...base.metadata, [CLOCK_KEY]: data } };
    await OBR.scene.items.addItems(missing.map((role) => buildPart(fresh, data, role)));
  }
}

export async function deleteClock(id: string) {
  const parts = await getClockParts(id);
  await OBR.scene.items.deleteItems([id, ...parts.map((p) => p.id)]);
}

export async function focusClock(id: string) {
  const parts = await getClockParts(id);
  const bounds = await OBR.scene.items.getItemBounds([id, ...parts.map((p) => p.id)]);
  await OBR.viewport.animateToBounds({
    ...bounds,
    min: { x: bounds.min.x - 200, y: bounds.min.y - 200 },
    max: { x: bounds.max.x + 200, y: bounds.max.y + 200 },
    width: bounds.width + 400,
    height: bounds.height + 400,
    center: bounds.center,
  });
  await OBR.player.select([id], true);
}
