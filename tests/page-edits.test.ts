import assert from "node:assert/strict";
import test from "node:test";
import {degrees, PDFDocument} from "pdf-lib";
import {createAnnotationDocument, parseAnnotationDocument, serializeAnnotationDocument} from "../src/model";
import {editedDocument, original, pageTransform, parsePageEdits, visiblePages} from "../src/page-edits";
import {createFlattenedPdf} from "../src/pdf-export";

const identity = {path: "Example.pdf", size: 123, fingerprint: "sha256-partial:test"};
const edit = {...original, left: 0.1, bottom: 0.2, degrees: 3};
const removed = {...original, removed: true};

test("page edits round-trip without renumbering bookmarks or annotations", () => {
  const score = createAnnotationDocument(identity);
  score.pageEdits = {1: removed, 3: edit};
  score.bookmarks = [{id: "a", label: "Finale", page: 3}];
  score.pages[3] = {strokes: [], texts: []};
  const raw = serializeAnnotationDocument(score);
  assert.equal(JSON.parse(raw).version, 8);
  const parsed = parseAnnotationDocument(raw, identity);
  assert.deepEqual(parsed.pageEdits, score.pageEdits);
  assert.deepEqual(parsed.bookmarks, score.bookmarks);
  assert.deepEqual(parsed.pages, score.pages);
  assert.deepEqual(visiblePages(3, parsed.pageEdits!), [2, 3]);
  parsed.pageEdits![1]!.removed = false;
  assert.deepEqual(visiblePages(3, parsed.pageEdits!), [1, 2, 3]);
});

test("reject invalid margins, angles and empty scores", () => {
  assert.throws(() => parsePageEdits({1: {...edit, right: 0.88}}));
  assert.throws(() => parsePageEdits({1: {...edit, degrees: Infinity}}));
  assert.throws(() => visiblePages(1, {1: removed}));
});

test("inverse maps pen input back to the original normalized coordinates", () => {
  for (const angle of [-15, 0, 3.1, 15]) {
    const t = pageTransform(600, 900, {...edit, degrees: angle});
    const [a,b,c,d,x,y] = t.matrix;
    const p = t.inverse(a * 150 + c * 450 + x, b * 150 + d * 450 + y);
    assert.ok(Math.abs(p.x - 0.25) < 1e-10 && Math.abs(p.y - 0.5) < 1e-10);
  }
});

test("reader maps slots to original pages and passes the transform to PDF.js", async () => {
  const reader = editedDocument({
    numPages: 2, async destroy() {},
    async getPage(n) {
      assert.equal(n, 2);
      return {
        getViewport: ({scale}) => ({width: scale * 100, height: scale * 200}),
        render({transform, viewport}) {
          assert.equal(viewport.width, 200);
          assert.deepEqual(transform, pageTransform(200, 400, edit).matrix);
          return {promise: Promise.resolve()};
        }
      };
    }
  }, [2], {1: removed, 2: edit});
  const page = await reader.getPage(1);
  const viewport = page.getViewport({scale: 2});
  assert.deepEqual([viewport.width, viewport.height], [180, 320]);
  await page.render({viewport, canvasContext: {} as CanvasRenderingContext2D}).promise;
});

test("export omits removed pages and crops visible edges on rotated source pages", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([10, 10]);
  for (const angle of [0, 90, 180, 270]) {
    const page = pdf.addPage([200, 300]);
    page.setRotation(degrees(angle));
    page.drawRectangle({x: 30, y: 40, width: 60, height: 100});
  }
  const bytes = Uint8Array.from(await pdf.save());
  const backup = bytes.slice();
  const score = createAnnotationDocument(identity);
  score.pageEdits = {1: removed, 2: edit, 3: edit, 4: edit, 5: edit};
  const output = await PDFDocument.load(await createFlattenedPdf(bytes.buffer, score));
  assert.deepEqual(bytes, backup);
  assert.deepEqual(output.getPages().map(p => p.getCropBox()), [
    {x: 20, y: 60, width: 180, height: 240},
    {x: 0, y: 30, width: 160, height: 270},
    {x: 0, y: 0, width: 180, height: 240},
    {x: 40, y: 0, width: 160, height: 270}
  ]);
});
