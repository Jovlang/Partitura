import {App, Modal, Notice} from "obsidian";
import {drawPageAnnotations} from "./annotation-renderer";
import type {AnnotationDocument} from "./model";
import {original, visiblePages, type PageEdit, type PageEdits} from "./page-edits";
import type {PdfDocument, PdfRenderTask} from "./pdf-types";

export class PageEditor extends Modal {
  private edits: PageEdits;
  private task?: PdfRenderTask;
  private generation = 0;

  constructor(app: App, private pdf: PdfDocument, private score: AnnotationDocument,
    private number: number, private applyEdits: (edits: PageEdits, page: number) => void) {
    super(app);
    this.edits = structuredClone(score.pageEdits ?? {});
  }

  onClose(): void {
    this.generation++;
    this.task?.cancel?.();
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
    const controls = root.createDiv();
    const angle = controls.createEl("input", {attr: {type: "range", min: "-15", max: "15", step: "0.1",
      "aria-label": "Deskew angle in degrees"}});
    const label = controls.createEl("output");
    const reset = controls.createEl("button", {text: "Reset crop & angle"});
    root.createEl("small", {text: "Drag the blue edges to crop. Removed pages can be restored from the page list. The original PDF stays unchanged."});
    const actions = root.createDiv();
    actions.createEl("button", {text: "Cancel"}).onclick = () => this.close();
    actions.createEl("button", {text: "Apply", cls: "mod-cta"}).onclick = () => {
      for (const [key, edit] of Object.entries(this.edits)) {
        if (!edit.removed && !edit.degrees && !edit.left && !edit.top && !edit.right && !edit.bottom) delete this.edits[key];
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
    const paint = () => {
      const e = current();
      angle.value = String(e.degrees);
      label.setText(e.degrees.toFixed(1) + "°");
      canvas.style.transform = "rotate(" + e.degrees + "deg)";
      frame.style.inset = [e.top, e.right, e.bottom, e.left].map(n => n * 100 + "%").join(" ");
    };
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
          paint();
        };
      };
    }
    angle.oninput = () => { current().degrees = Number(angle.value); paint(); };
    reset.onclick = () => { this.edits[this.number] = {...original, removed: current().removed}; paint(); };
    remove.onclick = () => { current().removed = !current().removed; update(); };
    const show = (number: number) => {
      this.number = number;
      update();
      paint();
      const generation = ++this.generation;
      this.task?.cancel?.();
      canvas.width = 0;
      void this.preview(number, canvas, generation).catch(error => {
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
    const buffer = canvas.ownerDocument.createElement("canvas");
    buffer.width = Math.ceil(viewport.width);
    buffer.height = Math.ceil(viewport.height);
    const canvasContext = buffer.getContext("2d")!;
    this.task = page.render({canvasContext, viewport});
    await this.task.promise;
    if (generation !== this.generation) return;
    const ink = this.score.pages[number];
    if (ink) drawPageAnnotations(canvasContext, ink, buffer.width, buffer.height);
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    const ratio = viewport.width / viewport.height;
    canvas.parentElement!.style.width = "min(100%, " + (ratio * 44) + "vh)";
    canvas.getContext("2d")!.drawImage(buffer, 0, 0);
  }
}
