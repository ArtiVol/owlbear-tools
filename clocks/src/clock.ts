import OBR, { buildImage, Image, isImage, Item, Vector2 } from "@owlbear-rodeo/sdk";
import {
  clockSvg,
  COLORS,
  IMAGE_SIZE,
  LABEL_FONT_SIZE,
  LABEL_MARGIN,
  LABEL_SPACE,
  imagePath,
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  TOP,
} from "./svg";

export { COLORS, MAX_SEGMENTS, MIN_SEGMENTS, PRESET_SEGMENTS } from "./svg";

export const EXT_ID = "arti.clocks";
/** Metadata on the clock item: the clock's state. */
export const CLOCK_KEY = `${EXT_ID}/clock`;
/** Metadata on the attached parts of old (v1, multi-item) clocks. */
export const PART_KEY = `${EXT_ID}/part`;

export interface ClockData {
  name: string;
  segments: number;
  filled: number;
  color: string;
  /** Radius in scene pixels, fixed at creation. */
  radius: number;
}

export function getClockData(item: Item): ClockData | undefined {
  const data = item.metadata[CLOCK_KEY] as ClockData | undefined;
  return data && typeof data.segments === "number" ? data : undefined;
}

export function isClock(item: Item): boolean {
  return getClockData(item) !== undefined;
}

/** v1 clocks were a path plus attached fill/frame/label items. */
export function isLegacyClock(item: Item): boolean {
  return isClock(item) && !isImage(item);
}

/** Image clocks made by an older version (other image set or label style). */
export function isOutdatedClock(item: Item): boolean {
  if (!isImage(item)) return false;
  const data = getClockData(item);
  if (!data) return false;
  return (
    item.textItemType !== "TEXT" || item.image.height !== IMAGE_SIZE + LABEL_SPACE ||
    item.image.width !== IMAGE_SIZE + 2 * LABEL_MARGIN
  );
}

export function normalize(data: ClockData): ClockData {
  const segments = Math.round(
    Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, data.segments || 4))
  );
  const filled = Math.round(Math.min(segments, Math.max(0, data.filled || 0)));
  // Only preset colours have pre-rendered images.
  const color = COLORS.some((c) => c.value === data.color) ? data.color : COLORS[0].value;
  return { ...data, segments, filled, color, name: (data.name ?? "").slice(0, 80) };
}

/** Preview for the UI; every cell is a clickable <path data-seg="N">. */
export function svgClock(data: ClockData, size: number): string {
  return clockSvg({ size, color: data.color, segments: data.segments, filled: data.filled, interactive: true });
}

/**
 * Clicking cell N lights everything up to N; clicking the last lit
 * cell turns it off (so a mis-click is undone by clicking again).
 */
export function toggleSegment(data: ClockData, segment: number): number {
  return segment === data.filled ? segment - 1 : segment;
}

/** Which cell (1-based) of a clock item is under a scene point, if any. */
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

function imageUrl(data: ClockData): string {
  const path = `${import.meta.env.BASE_URL}${imagePath(data.color, data.segments, data.filled)}`;
  return new URL(path, window.location.origin).href;
}

function imageContent(data: ClockData) {
  return { url: imageUrl(data), mime: "image/png", width: IMAGE_SIZE + 2 * LABEL_MARGIN, height: IMAGE_SIZE + LABEL_SPACE };
}

function itemName(data: ClockData) {
  return data.name ? `Часы: ${data.name}` : "Часы";
}

function buildClockItem(data: ClockData, position: Vector2, from?: Item): Image {
  // Image dpi chosen so the image spans 2 * radius scene pixels.
  const builder = buildImage(
    imageContent(data),
    { dpi: 0, offset: { x: LABEL_MARGIN + IMAGE_SIZE / 2, y: IMAGE_SIZE / 2 } }
  )
    .position(position)
    .layer("PROP")
    .name(itemName(data))
    // TEXT (not LABEL): no backdrop; drawn at the bottom of the image,
    // i.e. in the transparent strip under the clock.
    .textItemType("TEXT")
    .textAlign("CENTER")
    .textAlignVertical("BOTTOM")
    .textPadding(8)
    .fontSize(LABEL_FONT_SIZE)
    .fontWeight(700)
    .textType("PLAIN")
    .plainText(data.name)
    .textFillColor(data.color)
    .metadata({ [CLOCK_KEY]: data });
  if (from) {
    builder.rotation(from.rotation).scale(from.scale).visible(from.visible).locked(from.locked);
  }
  const item = builder.build();
  return item;
}

async function sceneDpi() {
  return OBR.scene.grid.getDpi();
}

function withDpi(item: Image, data: ClockData, dpi: number): Image {
  // The image should be 2 * radius scene px wide; scene px per cell = dpi.
  item.grid.dpi = (IMAGE_SIZE * dpi) / (data.radius * 2);
  return item;
}

export async function createClock(input: Omit<ClockData, "radius">, center?: Vector2) {
  const dpi = await sceneDpi();
  const data = normalize({ ...input, radius: dpi * 0.75 });
  if (!center) {
    const [w, h] = await Promise.all([OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
    center = await OBR.viewport.inverseTransformPoint({ x: w / 2, y: h / 2 });
  }
  const item = withDpi(buildClockItem(data, center), data, dpi);
  await OBR.scene.items.addItems([item]);
  await OBR.player.select([item.id], true);
  return item.id;
}

async function legacyParts(id: string): Promise<Item[]> {
  const attached = await OBR.scene.items.getItemAttachments([id]);
  return attached.filter((i) => i.attachedTo === id && i.metadata[PART_KEY] !== undefined);
}

/** Replace a v1 multi-item clock with a single image item. Returns the new id. */
export async function convertLegacyClock(item: Item): Promise<string | undefined> {
  const data = getClockData(item);
  if (!data) return undefined;
  const dpi = await sceneDpi();
  const fresh = withDpi(buildClockItem(normalize(data), item.position, item), data, dpi);
  const parts = await legacyParts(item.id);
  await OBR.scene.items.addItems([fresh]);
  await OBR.scene.items.deleteItems([item.id, ...parts.map((p) => p.id)]);
  return fresh.id;
}

/** Apply a change to a clock. */
export async function updateClock(
  id: string,
  change: Partial<ClockData> | ((data: ClockData) => Partial<ClockData>)
) {
  let [item] = await OBR.scene.items.getItems([id]);
  if (!item || !isClock(item)) return;
  if (isLegacyClock(item)) {
    const newId = await convertLegacyClock(item);
    if (!newId) return;
    [item] = await OBR.scene.items.getItems([newId]);
    await OBR.player.select([newId], true);
  }
  const current = getClockData(item)!;
  const patch = typeof change === "function" ? change(current) : change;
  const data = normalize({ ...current, ...patch });

  await OBR.scene.items.updateItems([item.id], (drafts) => {
    for (const d of drafts) {
      d.metadata[CLOCK_KEY] = data;
      d.name = itemName(data);
      if (isImage(d)) {
        d.image = imageContent(data);
        d.grid.offset = { x: LABEL_MARGIN + IMAGE_SIZE / 2, y: IMAGE_SIZE / 2 };
        d.textItemType = "TEXT";
        d.text.style.textAlign = "CENTER";
        d.text.style.textAlignVertical = "BOTTOM";
        d.text.style.padding = 8;
        d.text.style.fontSize = LABEL_FONT_SIZE;
        d.text.style.fontWeight = 700;
        d.text.width = "AUTO";
        d.text.height = "AUTO";
        d.text.plainText = data.name;
        d.text.style.fillColor = data.color;
      }
    }
  });
}

export async function deleteClock(id: string) {
  const parts = await legacyParts(id);
  await OBR.scene.items.deleteItems([id, ...parts.map((p) => p.id)]);
}

export async function focusClock(id: string) {
  const bounds = await OBR.scene.items.getItemBounds([id]);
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
