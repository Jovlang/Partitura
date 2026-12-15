import {turnPage, pageTransform, visiblePages, type PageEdit} from "./page-edits";
import {degrees, PDFDocument, PDFPage, pushGraphicsState, popGraphicsState,
  concatTransformationMatrix, rectangle, clip, endPath} from "pdf-lib";
import {drawPageAnnotations} from "./annotation-renderer";
import type {AnnotationDocument, PageAnnotations} from "./model";

const EXPORT_SCALE = 2;
const MAX_OVERLAY_DIMENSION = 4096;
const MOBILE_EXPORT_WARNING_BYTES = 64 * 1024 * 1024;
const DESKTOP_EXPORT_WARNING_BYTES = 192 * 1024 * 1024;

export async function createFlattenedPdf(
  source: ArrayBuffer,
  annotations: AnnotationDocument
): Promise<Uint8Array> {
  const document = await PDFDocument.load(new Uint8Array(source));
  const pages = document.getPages();

  for (const [pageKey, pageAnnotations] of Object.entries(annotations.pages)) {
    if (!hasAnnotations(pageAnnotations)) continue;
    const pageIndex = Number(pageKey) - 1;
    const page = pages[pageIndex];
    if (!page || !Number.isInteger(pageIndex) || pageIndex < 0) continue;
    const cropBox = page.getCropBox();
    const {width, height} = cropBox;
    const angle = normalizeRotation(page.getRotation().angle);
    const displayWidth = angle === 90 || angle === 270 ? height : width;
    const displayHeight = angle === 90 || angle === 270 ? width : height;
    const scale = Math.min(
      EXPORT_SCALE,
      MAX_OVERLAY_DIMENSION / Math.max(displayWidth, displayHeight)
    );
    const displayCanvas = createCanvas(displayWidth, displayHeight, scale);
    const displayContext = displayCanvas.getContext("2d");
    if (!displayContext) throw new Error("Could not create annotation export canvas");
    drawPageAnnotations(
      displayContext,
      pageAnnotations,
      displayCanvas.width,
      displayCanvas.height
    );
    const overlayCanvas = rotateOverlayToPage(displayCanvas, angle);
    const pngBuffer = await canvasToBlob(overlayCanvas).then((blob) => blob.arrayBuffer());
    const pngBytes = new Uint8Array(pngBuffer);
    const image = await document.embedPng(pngBytes);
    page.drawImage(image, {x: cropBox.x, y: cropBox.y, width, height});
    displayCanvas.width = 0;
    displayCanvas.height = 0;
    if (overlayCanvas !== displayCanvas) {
      overlayCanvas.width = 0;
      overlayCanvas.height = 0;
    }
  }
  if (annotations.pageEdits) {
    const keep = visiblePages(pages.length, annotations.pageEdits);
    for (const number of keep) {
      const edit = annotations.pageEdits[number];
      if (edit) editExportPage(pages[number - 1]!, edit);
    }
    if (keep.length !== pages.length) {
      const output = await PDFDocument.create();
      const selected = await output.copyPages(document, keep.map(n => n - 1));
      for (const page of selected) output.addPage(page);
      return output.save();
    }
  }
  return document.save();
}

export function flattenedPdfPath(sourcePath: string, copy = 1): string {
  const suffix = copy <= 1 ? ".annotated.pdf" : `.annotated ${copy}.pdf`;
  return /\.pdf$/i.test(sourcePath)
    ? sourcePath.replace(/\.pdf$/i, suffix)
    : `${sourcePath}${suffix}`;
}

export function requiresLargeExportWarning(sourceBytes: number, isMobile: boolean): boolean {
  const threshold = isMobile ? MOBILE_EXPORT_WARNING_BYTES : DESKTOP_EXPORT_WARNING_BYTES;
  return sourceBytes >= threshold;
}

function hasAnnotations(page: PageAnnotations): boolean {
  return page.strokes.length > 0 || page.texts.length > 0;
}

function createCanvas(width: number, height: number, scale: number): HTMLCanvasElement {
  const canvas = createEl("canvas");
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  return canvas;
}

function rotateOverlayToPage(canvas: HTMLCanvasElement, angle: number): HTMLCanvasElement {
  if (angle === 0) return canvas;
  const quarterTurn = angle === 90 || angle === 270;
  const rotated = createEl("canvas");
  rotated.width = quarterTurn ? canvas.height : canvas.width;
  rotated.height = quarterTurn ? canvas.width : canvas.height;
  const context = rotated.getContext("2d");
  if (!context) throw new Error("Could not rotate annotation export canvas");
  if (angle === 90) {
    context.translate(0, rotated.height);
    context.rotate(-Math.PI / 2);
  } else if (angle === 180) {
    context.translate(rotated.width, rotated.height);
    context.rotate(Math.PI);
  } else if (angle === 270) {
    context.translate(rotated.width, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(canvas, 0, 0);
  return rotated;
}

function normalizeRotation(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode annotation overlay"));
    }, "image/png");
  });
}

// Rotate the original vector content and flattened ink together. PDF coordinates
// run upwards; /Rotate also changes which edges correspond to the visible margins.
function editExportPage(page: PDFPage, edit: PageEdit): void {
  const {x, y, width, height} = page.getCropBox();
  const rotation = normalizeRotation(page.getRotation().angle + (edit.rotation ?? 0));
  page.setRotation(degrees(rotation));
  // /Rotate handles the quarter turns. Express the oriented crop in the
  // unrotated PDF frame, then reflect the shared deskew matrix across Y.
  let native = edit;
  for (let angle = rotation; angle > 0; angle -= 90) native = turnPage(native, -90);
  const geometry = pageTransform(width, height, {...native, rotation: 0});
  if (edit.degrees) {
    const [c, sin] = geometry.matrix;
    const s = -sin;
    const cx = x + width / 2, cy = y + height / 2;
    const ctx = page.doc.context;
    page.node.normalize();
    const start = ctx.contentStream([
      pushGraphicsState(),
      concatTransformationMatrix(c, s, -s, c, cx * (1 - c) + cy * s, cy * (1 - c) - cx * s),
      rectangle(x, y, width, height), clip(), endPath()
    ]);
    page.node.wrapContentStreams(ctx.register(start), ctx.register(ctx.contentStream([popGraphicsState()])));
  }
  const box = [x + geometry.cropX, y + native.bottom * height, geometry.width, geometry.height] as const;
  page.setMediaBox(...box);
  page.setCropBox(...box);
}
