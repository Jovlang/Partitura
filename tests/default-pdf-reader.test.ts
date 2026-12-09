import assert from "node:assert/strict";
import test from "node:test";
import type {OpenViewState, TFile, ViewState, WorkspaceLeaf} from "obsidian";
import {installDefaultPdfReader, pdfPageFromSubpath} from "../src/default-pdf-reader";

function fixture() {
  const calls: Array<[string, ...unknown[]]> = [];
  const prototype = {
    async openFile(this: WorkspaceLeaf, file: TFile, options?: OpenViewState) {
      calls.push(["native", this, file, options]);
    }
  };
  const leaf = Object.assign(Object.create(prototype), {
    async setViewState(state: ViewState, eState: unknown) {
      calls.push(["setViewState", this, state, eState]);
    }
  }) as WorkspaceLeaf;
  const pdf = {path: "Music/Score.pdf", extension: "pdf"} as TFile;
  return {calls, prototype, leaf, pdf};
}

test("routes a PDF to Partitura in the requested leaf with the supplied open options", async () => {
  const {calls, prototype, leaf, pdf} = fixture();
  const {leaf: group} = fixture();
  installDefaultPdfReader(prototype, "partitura", () => true, () => true);
  const options = {active: false, state: {sync: true}, group, eState: {focus: true}};
  await leaf.openFile(pdf, options);
  assert.deepEqual(calls, [[
    "setViewState", leaf, {
      type: "partitura", state: {file: pdf.path, sync: true}, active: false, group
    }, options.eState
  ]]);
  assert.deepEqual(options.state, {sync: true});
  await leaf.openFile(pdf);
  assert.deepEqual(calls.at(-1), [
    "setViewState", leaf, {
      type: "partitura", state: {file: pdf.path}, active: true, group: undefined
    }, undefined
  ]);
});

test("routes page links with the page target intact", async () => {
  const {calls, prototype, leaf, pdf} = fixture();
  installDefaultPdfReader(prototype, "partitura", () => true, () => false);
  const eState = {subpath: "#page=3", focus: true};
  await leaf.openFile(pdf, {eState});
  assert.deepEqual(calls, [[
    "setViewState", leaf, {
      type: "partitura", state: {file: pdf.path}, active: false, group: undefined
    }, eState
  ]]);
});

test("only accepts positive integer page-only fragments", () => {
  assert.equal(pdfPageFromSubpath("#page=1"), 1);
  assert.equal(pdfPageFromSubpath("#page=42"), 42);
  for (const subpath of [
    undefined, 3, "#page=0", "#page=-2", "#page=2.5", "#page=9007199254740992",
    "#page=3&selection=1,0,2,5", "#page=3&offset=1,2,3"
  ]) {
    assert.equal(pdfPageFromSubpath(subpath), undefined);
  }
});

test("leaves native opens alone when off, for other files, and for PDF selection links", async () => {
  const {calls, prototype, leaf, pdf} = fixture();
  const note = {path: "Note.md", extension: "md"} as TFile;
  const link = {eState: {subpath: "#page=3&selection=1,0,2,5"}};
  let enabled = false;
  installDefaultPdfReader(prototype, "partitura", (_, file) => enabled && file.extension === "pdf", () => false);
  const page = {eState: {subpath: "#page=3"}};
  await leaf.openFile(pdf, page);
  enabled = true;
  await leaf.openFile(note);
  await leaf.openFile(pdf, link);
  assert.deepEqual(calls, [
    ["native", leaf, pdf, page],
    ["native", leaf, note, undefined],
    ["native", leaf, pdf, link]
  ]);
});

test("uninstall restores the native method without overwriting a later wrapper", async () => {
  const {calls, prototype, leaf, pdf} = fixture();
  const original = prototype.openFile;
  const install = () => installDefaultPdfReader(prototype, "partitura", () => true, () => false);
  install()();
  assert.equal(prototype.openFile, original);

  const remove = install();
  const patched = prototype.openFile;
  const later: typeof patched = function (file, options) {
    return patched.call(this, file, options);
  };
  prototype.openFile = later;
  remove();
  assert.equal(prototype.openFile, later);
  await leaf.openFile(pdf);
  assert.deepEqual(calls, [["native", leaf, pdf, undefined]]);
});
