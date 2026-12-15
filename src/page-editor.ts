import {App, Modal, Notice} from "obsidian";
import {drawPageAnnotations} from "./annotation-renderer";
import type {AnnotationDocument} from "./model";
import {original, pageTransform, turnPages, visiblePages, type PageEdit, type PageEdits} from "./page-edits";
import type {PdfDocument, PdfRenderTask} from "./pdf-types";

export class PageEditor extends Modal {
  private edits: PageEdits;
  private task?: PdfRenderTask;
  private generation = 0;
  private source?: {buffer: HTMLCanvasElement; width: number; height: number};

  constructor(app: App, private pdf: PdfDocument, private score: AnnotationDocument,
    private number: number, private applyEdits: (edits: PageEdits, page: number) => void) {
    super(app);
    this.edits = structuredClone(score.pageEdits ?? {});
  }

  onClose(): void {
    this.generation++;
    this.task?.cancel?.();
    this.source = undefined;
    this.contentEl.empty();
  }

  onOpen(): void {
    this.setTitle("Edit pages");
    const root = this.contentEl;
    root.addClass("partitura-editor");
    const nav = root.createDiv();
    const prev = nav.createEl("button", {text: "‹", attr: {"aria-label": "Previous original page"}});
    const select = nav.createEl("select", {attr: {"aria-label": "Original PDF page"}});
    const next = nav.createEl("button", {text: "›", attr: {"aria-label": "Next original page"}});
    const remove = nav.createEl("button");
    for (let n = 1; n <= this.pdf.numPages; n++) select.createEl("option", {value: String(n)});
    const stage = root.createDiv({cls: "partitura-edit-stage"});
    const canvas = stage.createEl("canvas");
    const frame = stage.createDiv({cls: "partitura-edit-frame"});
    const turns = root.createDiv();
    const scope = turns.createEl("select", {attr: {"aria-label": "Rotate pages"}});
    scope.createEl("option", {value: "page", text: "This page"});
    scope.createEl("option", {value: "all", text: "All pages"});
    const left = turns.createEl("button", {text: "↶ 90°", attr: {"aria-label": "Rotate 90° counterclockwise"}});
    const right = turns.createEl("button", {text: "↷ 90°", attr: {"aria-label": "Rotate 90° clockwise"}});
    const orientation = turns.createEl("output", {attr: {"aria-live": "polite"}});
    const controls = root.createDiv();
    const angle = controls.createEl("input", {attr: {type: "range", min: "-15", max: "15", step: "0.1",
      "aria-label": "Deskew angle in degrees"}});
    const label = controls.createEl("output");
    const reset = controls.createEl("button", {text: "Reset this page"});
    root.createEl("small", {text: "Drag the blue edges to crop. Removed pages can be restored from the page list. The original PDF stays unchanged."});
    const actions = root.createDiv();
    actions.createEl("button", {text: "Cancel"}).onclick = () => this.close();
    actions.createEl("button", {text: "Apply", cls: "mod-cta"}).onclick = () => {
      for (const [key, edit] of Object.entries(this.edits)) {
        if (!edit.removed && !edit.rotation && !edit.degrees && !edit.left && !edit.top && !edit.right && !edit.bottom) delete this.edits[key];
      }
      try {
        visiblePages(this.pdf.numPages, this.edits);
        this.applyEdits(this.edits, this.number);
        this.close();
      } catch (error) {
        new Notice(String(error));
      }
    };

    const current = () => this.edits[this.number] ??= {...original};
    const update = () => {
      const e = current();
      for (const option of Array.from(select.options)) {
        option.text = "Page " + option.value + (this.edits[option.value]?.removed ? " (removed)" : "");
      }
      select.value = String(this.number);
      prev.disabled = this.number === 1;
      next.disabled = this.number === this.pdf.numPages;
      remove.setText(e.removed ? "Restore page" : "Remove page");
      stage.style.opacity = e.removed ? "0.45" : "1";
    };
    const positionFrame = () => {
      const e = current();
      frame.style.inset = [e.top, e.right, e.bottom, e.left].map(n => n * 100 + "%").join(" ");
    };
    const paint = () => {
      const e = current();
      angle.value = String(e.degrees);
      label.setText(e.degrees.toFixed(1) + "°");
      orientation.setText((e.rotation ?? 0) + "°");
      if (!this.source) return;
      const {width, height, buffer} = this.source;
      const t = pageTransform(width, height, e);
      const ratio = t.fullWidth / t.fullHeight;
      stage.style.width = "min(100%, " + (ratio * 44) + "vh)";
      canvas.style.aspectRatio = String(ratio);
      if (canvas.width !== Math.ceil(t.fullWidth)) canvas.width = Math.ceil(t.fullWidth);
      if (canvas.height !== Math.ceil(t.fullHeight)) canvas.height = Math.ceil(t.fullHeight);
      const context = canvas.getContext("2d")!;
      context.resetTransform();
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.scale(canvas.width / t.fullWidth, canvas.height / t.fullHeight);
      // Show the area outside the crop under the dimmed mask, using the
      // reader's exact transform with only the crop origin added back.
      context.translate(t.cropX, t.cropY);
      context.transform(...t.matrix);
      context.drawImage(buffer, 0, 0, width, height, 0, 0, width, height);
      positionFrame();
    };
    const rotate = (delta: 90 | -90) => {
      turnPages(this.edits, this.pdf.numPages, scope.value === "all" ? "all" : this.number, delta);
      paint();
    };
    left.onclick = () => rotate(-90);
    right.onclick = () => rotate(90);
    for (const edge of ["left", "right", "top", "bottom"] as const) {
      const handle = frame.createDiv({cls: "edge-" + edge});
      const horizontal = edge === "left" || edge === "right";
      const opposite = {left: "right", right: "left", top: "bottom", bottom: "top"} as const;
      handle.onpointerdown = event => {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        const rect = stage.getBoundingClientRect();
        const edit = current();
        const start = edit[edge];
        handle.onpointermove = move => {
          if (!handle.hasPointerCapture(move.pointerId)) return;
          const delta = horizontal ? (move.clientX - event.clientX) / rect.width
            : (move.clientY - event.clientY) / rect.height;
          const sign = edge === "left" || edge === "top" ? 1 : -1;
          edit[edge] = Math.max(0, Math.min(0.9 - edit[opposite[edge]], start + sign * delta));
          positionFrame();
        };
      };
    }
    angle.oninput = () => { current().degrees = Number(angle.value); paint(); };
    reset.onclick = () => { this.edits[this.number] = {...original, removed: current().removed}; paint(); };
    remove.onclick = () => { current().removed = !current().removed; update(); };
    const show = (number: number) => {
      this.source = undefined;
      this.number = number;
      update();
      paint();
      const generation = ++this.generation;
      this.task?.cancel?.();
      canvas.width = 0;
      void this.preview(number, canvas, generation).then(() => {
        if (generation === this.generation) paint();
      }).catch(error => {
        if (generation === this.generation) new Notice("Preview failed: " + String(error));
      });
    };
    select.onchange = () => show(Number(select.value));
    prev.onclick = () => show(this.number - 1);
    next.onclick = () => show(this.number + 1);
    show(this.number);
  }

  private async preview(number: number, canvas: HTMLCanvasElement, generation: number): Promise<void> {
    const page = await this.pdf.getPage(number);
    if (generation !== this.generation) return;
    const base = page.getViewport({scale: 1});
    const viewport = page.getViewport({scale: 1600 / Math.max(base.width, base.height)});
    const buffer = canvas.ownerDocument.createDocumentFragment().createEl("canvas");
    buffer.width = Math.ceil(viewport.width);
    buffer.height = Math.ceil(viewport.height);
    const canvasContext = buffer.getContext("2d")!;
    this.task = page.render({canvasContext, viewport});
    await this.task.promise;
    if (generation !== this.generation) return;
    const ink = this.score.pages[number];
    if (ink) drawPageAnnotations(canvasContext, ink, viewport.width, viewport.height);
    this.source = {buffer, width: viewport.width, height: viewport.height};
  }
}
