import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import test from "node:test";
import {PDFDocument, degrees} from "pdf-lib";
import {createAnnotationDocument, parseAnnotationDocument, serializeAnnotationDocument} from "../src/model";
import {original, pageTransform, parsePageEdits, turnPage, turnPages, type PageEdits} from "../src/page-edits";
import {PageSurface} from "../src/page-surface";
import {createFlattenedPdf} from "../src/pdf-export";

const angles = [0, 90, 180, 270] as const;
const identity = {path: "Book.pdf", fingerprint: "sha256-partial:rotation", size: 1024};
const crop = {...original, left: 0.1, top: 0.05, right: 0.2, bottom: 0.15, degrees: 7.5};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + " != " + b);

test("individual and document turns preserve each crop, removal and fine angle", () => {
  const edits: PageEdits = {1: crop, 3: {...original, removed: true, degrees: -12}};
  turnPages(edits, 3, 1, 90);
  assert.deepEqual(edits[1], {...crop, rotation: 90, left: 0.15, top: 0.1, right: 0.05, bottom: 0.2});
  assert.equal(edits[2], undefined);
  turnPages(edits, 3, "all", -90);
  assert.deepEqual(edits, {1: crop, 2: {...original, rotation: 270},
    3: {...original, rotation: 270, removed: true, degrees: -12}});
  let e = crop;
  for (let n = 0; n < 4; n++) e = turnPage(e, -90);
  assert.deepEqual(e, crop);
  for (const rotation of [-90, 45, 360, "90", null]) {
    assert.throws(() => parsePageEdits({1: {...crop, rotation}}));
  }
});

test("v8 -> rotated v9 -> v8 retains original bookmark, ink and text associations", () => {
  const score = createAnnotationDocument(identity);
  score.pageEdits = {1: {...original, removed: true}, 2: crop};
  score.bookmarks = [{id: "b", label: "Chorus", page: 2}];
  score.pages[2] = {
    strokes: [{id: "s", tool: "pen", color: "#aabbcc", width: 0.01, opacity: 1,
      points: [{x: 0.25, y: 0.4, pressure: 0.5}]}],
    texts: [{id: "t", color: "#abc123", x: 0.3, y: 0.6, text: "Solo", fontSize: 0.03}]
  };
  const legacy = serializeAnnotationDocument(score);
  assert.equal(JSON.parse(legacy).version, 8);
  const loaded = parseAnnotationDocument(legacy, identity);
  assert.deepEqual(loaded.pageEdits, score.pageEdits);
  turnPages(loaded.pageEdits!, 2, "all", 90);
  const raw = serializeAnnotationDocument(loaded);
  assert.equal(JSON.parse(raw).version, 9);
  const restored = parseAnnotationDocument(raw, identity);
  assert.deepEqual(restored.pageEdits, loaded.pageEdits);
  assert.deepEqual(restored.bookmarks, score.bookmarks);
  assert.deepEqual(restored.pages, score.pages);
  turnPages(restored.pageEdits!, 2, "all", -90);
  assert.equal(JSON.parse(serializeAnnotationDocument(restored)).version, 8);
  assert.deepEqual(restored.pageEdits, score.pageEdits);
});

for (const rotation of angles) {
  test(rotation + "°: rotate first, then deskew, then crop; ink and pen input agree", () => {
    for (const degrees of [-15, 0, 7.5, 15]) {
      const t = pageTransform(200, 300, {...crop, rotation, degrees});
      // Independent reference: rotate the source point (60, 120) in a 200x300 frame.
      const [w,h,x,y] = ({
        0: [200,300,60,120], 90: [300,200,180,60],
        180: [200,300,140,180], 270: [300,200,120,140]
      } as const)[rotation];
      const a = degrees * Math.PI / 180;
      const u = (x-w/2)*Math.cos(a) - (y-h/2)*Math.sin(a) + w*(0.5-crop.left);
      const v = (x-w/2)*Math.sin(a) + (y-h/2)*Math.cos(a) + h*(0.5-crop.top);
      near(t.width, w*0.7);
      near(t.height, h*0.8);
      const surface = Object.assign(Object.create(PageSurface.prototype), {
        geometry: {cssViewport: {...t, adjustment: t}},
        overlay: {getBoundingClientRect: () => ({left: 5, top: 10, width: t.width, height: t.height})},
        annotationContext: {clearRect() {}, save() {}, restore() {}, transform(...matrix: number[]) {
          assert.deepEqual(matrix, t.matrix);
        }}
      }) as PageSurface;
      surface.drawAnnotations((_, width, height) => {
        const [a,b,c,d,e,f] = t.matrix;
        near(a*width*0.3+c*height*0.4+e, u);
        near(b*width*0.3+d*height*0.4+f, v);
      });
      const point = surface.pointFromEvent({clientX: u+5, clientY: v+10} as PointerEvent);
      near(point.x, 0.3);
      near(point.y, 0.4);
    }
  });
}

test("export matches reader for all 16 native and added rotation pairs", async () => {
  const pdf = await PDFDocument.create();
  const score = createAnnotationDocument(identity);
  score.pageEdits = {};
  const expected = [];
  for (const native of angles) for (const rotation of angles) {
    const page = pdf.addPage([240, 340]);
    page.setCropBox(10, 20, 200, 300);
    page.setRotation(degrees(native));
    page.drawRectangle({x: 65, y: 135, width: 10, height: 10});
    const edit = {...crop, rotation};
    score.pageEdits[pdf.getPageCount()] = edit;
    const [w,h,x,y] = ({
      0: [200,300,60,180], 90: [300,200,120,60],
      180: [200,300,140,120], 270: [300,200,180,140]
    } as const)[native];
    const t = pageTransform(w,h,edit);
    const [a,b,c,d,e,f] = t.matrix;
    expected.push({angle: (native+rotation)%360, width: t.width, height: t.height,
      x: a*x+c*y+e, y: b*x+d*y+f});
  }
  const bytes = await createFlattenedPdf(Uint8Array.from(await pdf.save()).buffer, score);
  const pages = (await PDFDocument.load(bytes)).getPages();
  assert.equal(pages.length, 16);
  // Poppler is optional; where available also verify actual rendered content.
  const poppler = spawnSync("pdftoppm", ["-v"]).status === 0;
  for (const [index, target] of expected.entries()) {
    const page = pages[index]!;
    assert.equal(page.getRotation().angle, target.angle);
    const {width,height} = page.getCropBox();
    near(target.width, target.angle % 180 ? height : width);
    near(target.height, target.angle % 180 ? width : height);
    if (!poppler) continue;
    const image = execFileSync("pdftoppm", ["-gray", "-r", "72", "-f", String(index+1), "-singlefile", "-"], {input: bytes});
    const header = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(image.toString("ascii", 0, 64))!;
    const stride = Number(header[1]);
    let x = 0, y = 0, count = 0;
    for (const [i, gray] of image.subarray(header[0].length).entries()) {
      if (gray >= 100) continue;
      x += i % stride + 0.5;
      y += Math.floor(i / stride) + 0.5;
      count++;
    }
    assert.ok(count > 80 && Math.hypot(x/count-target.x, y/count-target.y) < 1, "page " + (index+1));
  }
});
