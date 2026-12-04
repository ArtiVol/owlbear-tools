import OBR, { buildImage, buildText, Image, isImage, isText, Item, Vector2 } from "@owlbear-rodeo/sdk";
import {
  clockSvg,
  COLORS,
  IMAGE_SIZE,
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

/** Image clocks made by an older version (other image set or name drawn on the image). */
export function isOutdatedClock(item: Item): boolean {
  if (!isImage(item) || !isClock(item)) return false;
  return (
    item.textItemType !== "LABEL" ||
    item.text.plainText !== "" ||
    item.image.height !== IMAGE_SIZE + LABEL_SPACE ||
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
    // The image's own label stays empty: Owlbear draws it on a dark pill.
    // The name is a separate text item attached to the clock (see below).
    .textItemType("LABEL")
    .plainText("")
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

/** Text item with the clock's name, attached under the clock. */
function buildNamePart(clock: Item, data: ClockData): Item {
  const r = data.radius;
  const width = r * 5;
  const sx = clock.scale.x || 1;
  const sy = clock.scale.y || 1;
  return buildText()
    .textType("PLAIN")
    .plainText(data.name)
    .width(width)
    .height("AUTO")
    .fontSize(Math.max(14, Math.round(r * 0.3)))
    .fontWeight(700)
    .textAlign("CENTER")
    .textAlignVertical("TOP")
    .fillColor(data.color)
    .strokeWidth(0)
    .position({ x: clock.position.x - (width / 2) * sx, y: clock.position.y + r * 1.15 * sy })
    .scale(clock.scale)
    .layer("TEXT")
    .attachedTo(clock.id)
    .locked(true)
    .disableHit(true)
    .name("Часы: название")
    .metadata({ [PART_KEY]: { role: "name" } })
    .build();
}

export async function createClock(input: Omit<ClockData, "radius">, center?: Vector2) {
  const dpi = await sceneDpi();
  const data = normalize({ ...input, radius: dpi * 0.75 });
  if (!center) {
    const [w, h] = await Promise.all([OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
    center = await OBR.viewport.inverseTransformPoint({ x: w / 2, y: h / 2 });
  }
  const item = withDpi(buildClockItem(data, center), data, dpi);
  await OBR.scene.items.addItems([item, buildNamePart(item, data)]);
  await OBR.player.select([item.id], true);
  return item.id;
}

async function attachedParts(id: string): Promise<Item[]> {
  const attached = await OBR.scene.items.getItemAttachments([id]);
  return attached.filter((i) => i.attachedTo === id && i.metadata[PART_KEY] !== undefined);
}

/** Replace a v1 multi-item clock with a single image item. Returns the new id. */
export async function convertLegacyClock(item: Item): Promise<string | undefined> {
  const data = getClockData(item);
  if (!data) return undefined;
  const dpi = await sceneDpi();
  const fresh = withDpi(buildClockItem(normalize(data), item.position, item), data, dpi);
  const parts = await attachedParts(item.id);
  await OBR.scene.items.addItems([fresh, buildNamePart(fresh, data)]);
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
        d.textItemType = "LABEL";
        d.text.plainText = "";
      }
    }
  });

  // Keep exactly one name part, with the current name and colour.
  const parts = await attachedParts(item.id);
  const names = parts.filter((p) => isText(p));
  const [keep, ...extra] = names;
  if (extra.length > 0) await OBR.scene.items.deleteItems(extra.map((p) => p.id));
  if (keep) {
    await OBR.scene.items.updateItems([keep.id], (drafts) => {
      for (const d of drafts) {
        if (isText(d)) {
          d.text.plainText = data.name;
          d.text.style.fillColor = data.color;
        }
      }
    });
  } else {
    await OBR.scene.items.addItems([buildNamePart(item, data)]);
  }
}

export async function deleteClock(id: string) {
  const parts = await attachedParts(id);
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
