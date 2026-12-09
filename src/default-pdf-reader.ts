import type {WorkspaceLeaf} from "obsidian";

type OpenFile = WorkspaceLeaf["openFile"];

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
    // Keep links to PDF pages and selections in the native viewer.
    if (!installed || options?.eState?.subpath || !shouldRoute(this, file, options)) {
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
