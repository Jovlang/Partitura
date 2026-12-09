import type {WorkspaceLeaf} from "obsidian";

type OpenFile = WorkspaceLeaf["openFile"];

export function pdfPageFromSubpath(subpath: unknown): number | undefined {
  if (typeof subpath !== "string") return undefined;
  const match = /^#page=(\d+)$/.exec(subpath);
  if (!match) return undefined;
  const page = Number(match[1]);
  return Number.isSafeInteger(page) && page > 0 ? page : undefined;
}

// Obsidian already owns the "pdf" extension. Route ordinary opens in their original
// leaf rather than replacing that registration (which also serves native PDF features).
export function installDefaultPdfReader(
  prototype: {openFile: OpenFile},
  viewType: string,
  shouldRoute: (leaf: WorkspaceLeaf, ...args: Parameters<OpenFile>) => boolean,
  isActive: (leaf: WorkspaceLeaf) => boolean
): () => void {
  const original = prototype.openFile;
  let installed = true;
  const openFile: OpenFile = function (this: WorkspaceLeaf, file, options) {
    const subpath = options?.eState?.subpath;
    // Preserve the native viewer for selections and other unsupported destinations.
    if (!installed || (subpath && pdfPageFromSubpath(subpath) === undefined)
        || !shouldRoute(this, file, options)) {
      return original.call(this, file, options);
    }
    return this.setViewState({
      type: viewType,
      state: {...options?.state, file: file.path},
      active: options?.active ?? isActive(this),
      group: options?.group
    }, options?.eState);
  };
  prototype.openFile = openFile;
  return () => {
    installed = false;
    // Leave wrappers installed by other plugins alone.
    if (prototype.openFile === openFile) prototype.openFile = original;
  };
}
