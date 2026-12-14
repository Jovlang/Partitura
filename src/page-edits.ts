import type {PdfDocument, PdfViewport} from "./pdf-types";

// Margins are fractions of the original, upright page, after rotation about its center.
export interface PageEdit {
  left: number;
  top: number;
  right: number;
  bottom: number;
  degrees: number;
  removed: boolean;
}
export type PageEdits = Record<string, PageEdit>;
export const original: PageEdit = {left: 0, top: 0, right: 0, bottom: 0, degrees: 0, removed: false};

export function parsePageEdits(raw: unknown): PageEdits {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid page edits");
  const edits: PageEdits = {};
  for (const [key, e] of Object.entries(raw)) {
    if (!/^[1-9]\d*$/.test(key) || !e || typeof e.removed !== "boolean" ||
        !Number.isFinite(e.degrees) || Math.abs(e.degrees) > 15 ||
        ![e.left, e.top, e.right, e.bottom].every(n => Number.isFinite(n) && n >= 0) ||
        e.left + e.right > 0.900001 || e.top + e.bottom > 0.900001) {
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

export function pageTransform(width: number, height: number, edit: PageEdit) {
  const angle = edit.degrees * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = (width * (1 - c) + height * s) / 2 - width * edit.left;
  const y = (height * (1 - c) - width * s) / 2 - height * edit.top;
  return {
    width: width * (1 - (edit.left + edit.right)),
    height: height * (1 - (edit.top + edit.bottom)),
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
