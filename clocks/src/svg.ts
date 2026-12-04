// Pure SVG drawing of clocks. No Owlbear imports here: vite.config.ts also
// uses this file to pre-render every clock image (as PNG) at build time.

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

export const BG_COLOR = "#1b1b22";
export const FRAME_COLOR = "#f2f2f2";

/** Angle of 12 o'clock; clocks fill clockwise from there. */
export const TOP = -Math.PI / 2;

/** Size in px of the clock in the images placed on the map. */
export const IMAGE_SIZE = 512;
/** Transparent space under the clock in map images, where the name goes. */
export const LABEL_SPACE = 160;
/** Transparent margin left and right of the clock, so long names fit on one line. */
export const LABEL_MARGIN = 160;
/** Font size of the name, in image px. */
export const LABEL_FONT_SIZE = 56;

interface SvgOptions {
  size: number;
  color: string;
  segments: number;
  filled: number;
  /** Adds class/data-seg to every cell so the UI can make them clickable. */
  interactive?: boolean;
  /** Extra transparent space below the clock. */
  extraHeight?: number;
  /** Extra transparent space left and right of the clock. */
  margin?: number;
}

export function clockSvg({ size, color, segments, filled, interactive, extraHeight = 0, margin = 0 }: SvgOptions): string {
  const stroke = Math.max(1.5, size * 0.022);
  const r = size / 2 - stroke;
  const c = size / 2;
  const pt = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  const step = (Math.PI * 2) / segments;
  let wedges = "";
  for (let i = 0; i < segments; i++) {
    const a0 = TOP + i * step;
    const a1 = a0 + step;
    const fill = i < filled ? color : BG_COLOR;
    const attrs = interactive ? ` class="seg" data-seg="${i + 1}"` : "";
    wedges += `<path${attrs} d="M ${c} ${c} L ${pt(a0)} A ${r} ${r} 0 0 1 ${pt(a1)} Z" fill="${fill}" stroke="${FRAME_COLOR}" stroke-width="${(stroke * 0.75).toFixed(2)}" stroke-linejoin="round"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size + 2 * margin}" height="${size + extraHeight}" viewBox="${-margin} 0 ${size + 2 * margin} ${size + extraHeight}">${wedges}<circle cx="${c}" cy="${c}" r="${r}" stroke="${FRAME_COLOR}" stroke-width="${stroke.toFixed(2)}" fill="none" pointer-events="none"/></svg>`;
}

/** Path (relative to the extension's base URL) of a pre-rendered clock image. */
export function imagePath(color: string, segments: number, filled: number): string {
  return `img2/${color.replace("#", "")}-${segments}-${filled}.png`;
}

/** Every image the extension can place on the map. */
export function allImages(): { path: string; svg: string }[] {
  const out: { path: string; svg: string }[] = [];
  for (const { value: color } of COLORS) {
    for (let segments = MIN_SEGMENTS; segments <= MAX_SEGMENTS; segments++) {
      for (let filled = 0; filled <= segments; filled++) {
        out.push({
          path: imagePath(color, segments, filled),
          svg: clockSvg({ size: IMAGE_SIZE, color, segments, filled, extraHeight: LABEL_SPACE, margin: LABEL_MARGIN }),
        });
      }
    }
  }
  return out;
}
