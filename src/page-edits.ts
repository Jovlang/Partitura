import type {PdfDocument, PdfViewport} from "./pdf-types";

export type Rotation = 0 | 90 | 180 | 270;

// Margins are fractions of the oriented page, after deskew about its center.
export interface PageEdit {
  left: number;
  top: number;
  right: number;
  bottom: number;
  rotation?: Rotation; // clockwise relative to the PDF viewport; absent in v8
  degrees: number;
  removed: boolean;
}
export type PageEdits = Record<string, PageEdit>;
export const original: PageEdit = {left: 0, top: 0, right: 0, bottom: 0, degrees: 0, removed: false};

function isMargin(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPageEdit(value: unknown): value is PageEdit {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const {removed, rotation, degrees, left, top, right, bottom} = value as Record<string, unknown>;
  return typeof removed === "boolean" &&
    (rotation === undefined || rotation === 0 || rotation === 90 || rotation === 180 || rotation === 270) &&
    typeof degrees === "number" && Number.isFinite(degrees) && Math.abs(degrees) <= 15 &&
    isMargin(left) && isMargin(top) && isMargin(right) && isMargin(bottom) &&
    left + right <= 0.900001 && top + bottom <= 0.900001;
}

export function parsePageEdits(raw: unknown): PageEdits {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid page edits");
  const edits: PageEdits = {};
  for (const [key, e] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[1-9]\d*$/.test(key) || !isPageEdit(e)) {
      throw new Error("Invalid page edit: " + key);
    }
    edits[key] = e;
  }
  return edits;
}

export function visiblePages(count: number, edits: PageEdits): number[] {
  const pages = Array.from({length: count}, (_, i) => i + 1).filter(n => !edits[n]?.removed);
  if (!pages.length) throw new Error("Keep at least one page in the score.");
  return pages;
}

// Keep the same part of the score visible when turning an already cropped page.
export function turnPage(edit: PageEdit, delta: 90 | -90): PageEdit {
  const {left, top, right, bottom} = edit;
  const margins = delta === 90
    ? {left: bottom, top: left, right: top, bottom: right}
    : {left: top, top: right, right: bottom, bottom: left};
  const result = {...edit, ...margins};
  const rotation = ((edit.rotation ?? 0) + delta + 360) % 360 as Rotation;
  if (rotation) result.rotation = rotation;
  else delete result.rotation;
  return result;
}

export function turnPages(edits: PageEdits, count: number, target: number | "all", delta: 90 | -90): void {
  const first = target === "all" ? 1 : target;
  const last = target === "all" ? count : target;
  for (let n = first; n <= last; n++) edits[n] = turnPage(edits[n] ?? original, delta);
}

export function pageTransform(width: number, height: number, edit: PageEdit) {
  const rotation = edit.rotation ?? 0;
  const swap = rotation === 90 || rotation === 270;
  const fullWidth = swap ? height : width;
  const fullHeight = swap ? width : height;
  const angle = edit.degrees * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  // Compose the exact quarter turn with deskew, then translate into the crop.
  const [c, s] = rotation === 90 ? [-sin, cos] as const
    : rotation === 180 ? [-cos, -sin] as const
    : rotation === 270 ? [sin, -cos] as const : [cos, sin] as const;
  const cropX = fullWidth * edit.left, cropY = fullHeight * edit.top;
  const x = (fullWidth - width * c + height * s) / 2 - cropX;
  const y = (fullHeight - height * c - width * s) / 2 - cropY;
  return {
    fullWidth, fullHeight, cropX, cropY,
    width: fullWidth * (1 - (edit.left + edit.right)),
    height: fullHeight * (1 - (edit.top + edit.bottom)),
    sourceWidth: width, sourceHeight: height,
    matrix: [c, s, -s, c, x, y] as [number, number, number, number, number, number],
    inverse(px: number, py: number) {
      return {x: ((px - x) * c + (py - y) * s) / width,
        y: ((py - y) * c - (px - x) * s) / height};
    }
  };
}

export function editedDocument(source: PdfDocument, pages: number[], edits: PageEdits): PdfDocument {
  return {
    numPages: pages.length,
    destroy: () => source.destroy(),
    async getPage(index) {
      const number = pages[index - 1]!;
      const page = await source.getPage(number);
      const edit = edits[number];
      if (!edit) return page;
      return {
        getViewport(options): PdfViewport {
          const base = page.getViewport(options);
          const adjustment = pageTransform(base.width, base.height, edit);
          return {width: adjustment.width, height: adjustment.height, base, adjustment};
        },
        render({canvasContext, viewport}) {
          return page.render({canvasContext, viewport: viewport.base!, transform: viewport.adjustment!.matrix});
        },
        cleanup: () => page.cleanup?.()
      };
    }
  };
}
