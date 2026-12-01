import * as pdfjsLib from "./vendor/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";

const { invoke } = window.__TAURI__.core;
const { open, save, message } = window.__TAURI__.dialog;
const { getCurrentWebview } = window.__TAURI__.webview;

const state = {
  files: [], // { path, pageCount }
  selectedIndex: -1,
  dragSrcIndex: null,
  dragOverIndex: null,
  pdfDoc: null,
  currentPage: 1,
  zoom: 1.0,
  renderTask: null,
};

const listEl = document.getElementById("pdf-list");
const emptyEl = document.getElementById("empty-state");
const dropZoneEl = document.getElementById("drop-zone");
const statusEl = document.getElementById("status");
const btnAdd = document.getElementById("btn-add");
const btnClear = document.getElementById("btn-clear");
const btnMerge = document.getElementById("btn-merge");

const previewTitleEl = document.getElementById("preview-title");
const previewEmptyEl = document.getElementById("preview-empty");
const canvasEl = document.getElementById("pdf-canvas");
const btnPrevPage = document.getElementById("btn-prev-page");
const btnNextPage = document.getElementById("btn-next-page");
const pageIndicatorEl = document.getElementById("page-indicator");
const btnZoomOut = document.getElementById("btn-zoom-out");
const btnZoomIn = document.getElementById("btn-zoom-in");
const zoomIndicatorEl = document.getElementById("zoom-indicator");

function basename(filePath) {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function dirname(filePath) {
  const idx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return idx > 0 ? filePath.slice(0, idx) : undefined;
}

function moveItem(from, to) {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= state.files.length ||
    to >= state.files.length
  ) {
    return;
  }
  const selectedPath =
    state.selectedIndex >= 0 ? state.files[state.selectedIndex]?.path : null;
  const [item] = state.files.splice(from, 1);
  state.files.splice(to, 0, item);
  if (selectedPath) {
    state.selectedIndex = state.files.findIndex((f) => f.path === selectedPath);
  }
  renderList();
}

function updatePreviewControls() {
  const doc = state.pdfDoc;
  if (!doc) {
    btnPrevPage.disabled = true;
    btnNextPage.disabled = true;
    btnZoomOut.disabled = true;
    btnZoomIn.disabled = true;
    pageIndicatorEl.textContent = "— / —";
    zoomIndicatorEl.textContent = "100%";
    return;
  }
  btnPrevPage.disabled = state.currentPage <= 1;
  btnNextPage.disabled = state.currentPage >= doc.numPages;
  btnZoomOut.disabled = state.zoom <= 0.5;
  btnZoomIn.disabled = state.zoom >= 2.5;
  pageIndicatorEl.textContent = `${state.currentPage} / ${doc.numPages}`;
  zoomIndicatorEl.textContent = `${Math.round(state.zoom * 100)}%`;
}

async function renderCurrentPage() {
  if (!state.pdfDoc) return;
  if (state.renderTask) {
    try {
      state.renderTask.cancel();
    } catch (_) {}
  }

  const page = await state.pdfDoc.getPage(state.currentPage);
  const dpr = window.devicePixelRatio || 1;
  const viewport = page.getViewport({ scale: 1.2 * state.zoom });

  canvasEl.width = Math.floor(viewport.width * dpr);
  canvasEl.height = Math.floor(viewport.height * dpr);
  canvasEl.style.width = `${Math.floor(viewport.width)}px`;
  canvasEl.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvasEl.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const task = page.render({ canvasContext: ctx, viewport });
  state.renderTask = task;
  try {
    await task.promise;
  } catch (err) {
    if (err?.name !== "RenderingCancelledException") {
      console.error("PDF render error:", err);
    }
  }
  updatePreviewControls();
}

async function loadPreview(index) {
  if (index < 0 || index >= state.files.length) {
    state.pdfDoc = null;
    previewTitleEl.textContent = "No file selected";
    previewEmptyEl.classList.remove("hidden");
    canvasEl.classList.add("hidden");
    updatePreviewControls();
    return;
  }

  const entry = state.files[index];
  previewTitleEl.textContent = `Loading ${basename(entry.path)}…`;
  try {
    const bytes = await invoke("read_pdf_bytes", { path: entry.path });
    const data = new Uint8Array(bytes);
    const doc = await pdfjsLib.getDocument({ data }).promise;
    entry.pageCount = doc.numPages;
    state.pdfDoc = doc;
    state.currentPage = 1;
    previewTitleEl.textContent = basename(entry.path);
    previewEmptyEl.classList.add("hidden");
    canvasEl.classList.remove("hidden");
    renderList();
    await renderCurrentPage();
  } catch (err) {
    state.pdfDoc = null;
    previewTitleEl.textContent = `Cannot preview ${basename(entry.path)}`;
    previewEmptyEl.classList.remove("hidden");
    previewEmptyEl.innerHTML = `<p>Failed to preview PDF: ${err}</p>`;
    canvasEl.classList.add("hidden");
    updatePreviewControls();
  }
}

function selectFile(index) {
  if (index === state.selectedIndex && state.pdfDoc) return;
  state.selectedIndex = index;
  renderList();
  loadPreview(index);
}

function removeAt(index) {
  if (index < 0 || index >= state.files.length) return;
  const wasSelected = index === state.selectedIndex;
  state.files.splice(index, 1);

  if (state.files.length === 0) {
    state.selectedIndex = -1;
    loadPreview(-1);
  } else if (wasSelected) {
    state.selectedIndex = Math.min(index, state.files.length - 1);
    loadPreview(state.selectedIndex);
  } else if (index < state.selectedIndex) {
    state.selectedIndex -= 1;
  }
  renderList();
}

function renderList() {
  listEl.innerHTML = "";
  emptyEl.classList.toggle("hidden", state.files.length > 0);

  state.files.forEach((entry, index) => {
    const li = document.createElement("li");
    li.className = "pdf-item" + (index === state.selectedIndex ? " selected" : "");
    if (index === state.dragOverIndex && state.dragSrcIndex !== null && index !== state.dragSrcIndex) {
      li.classList.add("drop-target");
    }
    li.title = entry.path;

    const handle = document.createElement("span");
    handle.className = "drag-handle";
    handle.textContent = "⋮⋮";

    const badge = document.createElement("span");
    badge.className = "order-badge";
    badge.textContent = String(index + 1);

    const meta = document.createElement("div");
    meta.className = "file-meta";

    const nameEl = document.createElement("div");
    nameEl.className = "file-name";
    nameEl.textContent = basename(entry.path);

    const pagesEl = document.createElement("div");
    pagesEl.className = "file-pages";
    pagesEl.textContent =
      entry.pageCount != null
        ? `${entry.pageCount} page${entry.pageCount === 1 ? "" : "s"}`
        : "Click to preview";

    meta.append(nameEl, pagesEl);

    const removeBtn = document.createElement("button");
    removeBtn.className = "remove-btn";
    removeBtn.type = "button";
    removeBtn.title = "Remove";
    removeBtn.textContent = "✕";
    removeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      removeAt(index);
    });

    li.append(handle, badge, meta, removeBtn);

    // Mouse pointer drag-to-reorder + click-to-preview
    li.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const startY = e.clientY;
      let dragging = false;
      state.dragSrcIndex = index;
      state.dragOverIndex = index;

      const onMove = (moveEvent) => {
        if (!dragging && Math.abs(moveEvent.clientY - startY) > 5) {
          dragging = true;
          li.classList.add("dragging");
        }
        if (!dragging) return;

        const items = Array.from(listEl.children);
        let targetIndex = state.dragSrcIndex;
        for (let i = 0; i < items.length; i++) {
          const rect = items[i].getBoundingClientRect();
          if (moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
            targetIndex = i;
            break;
          }
        }
        if (targetIndex !== state.dragOverIndex) {
          state.dragOverIndex = targetIndex;
          items.forEach((el, i) =>
            el.classList.toggle("drop-target", i === targetIndex && i !== state.dragSrcIndex)
          );
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        li.classList.remove("dragging");

        const src = state.dragSrcIndex;
        const dst = state.dragOverIndex;
        state.dragSrcIndex = null;
        state.dragOverIndex = null;

        if (dragging && src !== null && dst !== null && src !== dst) {
          moveItem(src, dst);
        } else {
          selectFile(index);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    listEl.appendChild(li);
  });

  const count = state.files.length;
  if (count === 0) {
    statusEl.textContent = "No PDFs added.";
  } else if (count === 1) {
    statusEl.textContent = "1 PDF selected. Add at least 1 more to merge.";
  } else {
    statusEl.textContent = `${count} PDFs ready to merge.`;
  }

  btnClear.disabled = count === 0;
  btnMerge.disabled = count < 2;
}

function addPaths(paths) {
  const valid = paths.filter((p) => p.toLowerCase().endsWith(".pdf"));
  if (valid.length === 0) return;

  const firstNewIndex = state.files.length;
  for (const p of valid) {
    state.files.push({ path: p, pageCount: null });
  }
  if (state.selectedIndex === -1) {
    state.selectedIndex = firstNewIndex;
    renderList();
    loadPreview(firstNewIndex);
  } else {
    renderList();
  }
}

btnAdd.addEventListener("click", async () => {
  const defaultPath =
    state.files.length > 0 ? dirname(state.files[0].path) : undefined;
  const selected = await open({
    multiple: true,
    defaultPath,
    filters: [{ name: "PDF Files", extensions: ["pdf"] }],
  });
  if (!selected) return;
  addPaths(Array.isArray(selected) ? selected : [selected]);
});

btnClear.addEventListener("click", () => {
  state.files = [];
  state.selectedIndex = -1;
  renderList();
  loadPreview(-1);
});

btnPrevPage.addEventListener("click", () => {
  if (state.pdfDoc && state.currentPage > 1) {
    state.currentPage -= 1;
    renderCurrentPage();
  }
});

btnNextPage.addEventListener("click", () => {
  if (state.pdfDoc && state.currentPage < state.pdfDoc.numPages) {
    state.currentPage += 1;
    renderCurrentPage();
  }
});

btnZoomOut.addEventListener("click", () => {
  if (state.zoom > 0.5) {
    state.zoom = Math.max(0.5, +(state.zoom - 0.2).toFixed(2));
    renderCurrentPage();
  }
});

btnZoomIn.addEventListener("click", () => {
  if (state.zoom < 2.5) {
    state.zoom = Math.min(2.5, +(state.zoom + 0.2).toFixed(2));
    renderCurrentPage();
  }
});

btnMerge.addEventListener("click", async () => {
  if (state.files.length < 2) return;

  const dir = dirname(state.files[0].path);
  const defaultPath = dir ? `${dir}/merged.pdf` : "merged.pdf";
  const outPath = await save({
    defaultPath,
    filters: [{ name: "PDF Files", extensions: ["pdf"] }],
  });
  if (!outPath) return;

  btnMerge.disabled = true;
  statusEl.textContent = "Merging PDFs…";
  try {
    await invoke("merge_pdfs", {
      files: state.files.map((f) => f.path),
      outputPath: outPath,
    });
    await message(`Saved merged PDF to:\n${outPath}`, {
      title: "Success",
      kind: "info",
    });
    statusEl.textContent = `Saved to ${basename(outPath)}`;
  } catch (err) {
    await message(`Failed to merge PDFs:\n${err}`, {
      title: "Error",
      kind: "error",
    });
    renderList();
  } finally {
    btnMerge.disabled = state.files.length < 2;
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Delete" && state.selectedIndex >= 0) {
    removeAt(state.selectedIndex);
  }
});

async function init() {
  try {
    const initial = await invoke("get_initial_files");
    state.files = initial.map((path) => ({ path, pageCount: null }));
    if (state.files.length > 0) {
      state.selectedIndex = 0;
      renderList();
      await loadPreview(0);
    } else {
      renderList();
      updatePreviewControls();
    }
  } catch (err) {
    console.error("Failed to load initial files:", err);
    renderList();
  }

  try {
    await getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "over") {
        dropZoneEl.classList.add("drag-over");
      } else if (event.payload.type === "drop") {
        dropZoneEl.classList.remove("drag-over");
        addPaths(event.payload.paths || []);
      } else {
        dropZoneEl.classList.remove("drag-over");
      }
    });
  } catch (err) {
    console.warn("File drag-drop listener unavailable:", err);
  }
}

init();
