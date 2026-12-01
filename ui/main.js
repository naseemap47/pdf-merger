const { invoke } = window.__TAURI__.core;
const { open, save, message } = window.__TAURI__.dialog;
const { getCurrentWebview } = window.__TAURI__.webview;

const state = {
  files: [],
  selectedIndex: -1,
  dragIndex: null,
};

const listEl = document.getElementById("pdf-list");
const emptyEl = document.getElementById("empty-state");
const dropZoneEl = document.getElementById("drop-zone");
const statusEl = document.getElementById("status");
const btnUp = document.getElementById("btn-up");
const btnDown = document.getElementById("btn-down");
const btnAdd = document.getElementById("btn-add");
const btnRemove = document.getElementById("btn-remove");
const btnMerge = document.getElementById("btn-merge");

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
  const [item] = state.files.splice(from, 1);
  state.files.splice(to, 0, item);
  state.selectedIndex = to;
  render();
}

function render() {
  listEl.innerHTML = "";
  emptyEl.classList.toggle("hidden", state.files.length > 0);

  state.files.forEach((filePath, index) => {
    const li = document.createElement("li");
    li.className = "pdf-item" + (index === state.selectedIndex ? " selected" : "");
    li.draggable = true;
    li.title = filePath;

    const idxSpan = document.createElement("span");
    idxSpan.className = "index";
    idxSpan.textContent = `${index + 1}.`;

    const nameSpan = document.createElement("span");
    nameSpan.className = "name";
    nameSpan.textContent = basename(filePath);

    li.append(idxSpan, nameSpan);

    li.addEventListener("click", () => {
      state.selectedIndex = index;
      render();
    });

    li.addEventListener("dragstart", (e) => {
      state.dragIndex = index;
      state.selectedIndex = index;
      e.dataTransfer.effectAllowed = "move";
    });

    li.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (state.dragIndex !== null && state.dragIndex !== index) {
        moveItem(state.dragIndex, index);
        state.dragIndex = index;
      }
    });

    li.addEventListener("dragend", () => {
      state.dragIndex = null;
    });

    listEl.appendChild(li);
  });

  const count = state.files.length;
  if (count === 0) {
    statusEl.textContent = "No PDFs added. Click '+ Add' or drop files above.";
  } else if (count === 1) {
    statusEl.textContent = "1 PDF selected. Add at least 1 more to merge.";
  } else {
    statusEl.textContent = `${count} PDFs ready to merge.`;
  }

  const hasSel = state.selectedIndex >= 0 && state.selectedIndex < count;
  btnUp.disabled = !hasSel || state.selectedIndex === 0;
  btnDown.disabled = !hasSel || state.selectedIndex >= count - 1;
  btnRemove.disabled = !hasSel;
  btnMerge.disabled = count < 2;
}

btnUp.addEventListener("click", () => {
  moveItem(state.selectedIndex, state.selectedIndex - 1);
});

btnDown.addEventListener("click", () => {
  moveItem(state.selectedIndex, state.selectedIndex + 1);
});

btnRemove.addEventListener("click", () => {
  if (state.selectedIndex < 0 || state.selectedIndex >= state.files.length) return;
  state.files.splice(state.selectedIndex, 1);
  if (state.files.length === 0) {
    state.selectedIndex = -1;
  } else if (state.selectedIndex >= state.files.length) {
    state.selectedIndex = state.files.length - 1;
  }
  render();
});

btnAdd.addEventListener("click", async () => {
  const defaultPath = state.files.length > 0 ? dirname(state.files[0]) : undefined;
  const selected = await open({
    multiple: true,
    defaultPath,
    filters: [{ name: "PDF Files", extensions: ["pdf"] }],
  });
  if (!selected) return;
  const paths = Array.isArray(selected) ? selected : [selected];
  for (const p of paths) {
    if (p.toLowerCase().endsWith(".pdf")) {
      state.files.push(p);
    }
  }
  if (state.selectedIndex === -1 && state.files.length > 0) {
    state.selectedIndex = 0;
  }
  render();
});

btnMerge.addEventListener("click", async () => {
  if (state.files.length < 2) {
    await message("Please select at least 2 PDFs to merge.", {
      title: "Not Enough Files",
      kind: "warning",
    });
    return;
  }

  const dir = dirname(state.files[0]);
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
      files: state.files,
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
    render();
  } finally {
    btnMerge.disabled = state.files.length < 2;
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Delete") {
    btnRemove.click();
  } else if (e.altKey && e.key === "ArrowUp") {
    btnUp.click();
  } else if (e.altKey && e.key === "ArrowDown") {
    btnDown.click();
  }
});

async function init() {
  try {
    const initial = await invoke("get_initial_files");
    state.files = initial;
    if (state.files.length > 0) {
      state.selectedIndex = 0;
    }
  } catch (err) {
    console.error("Failed to load initial files:", err);
  }
  render();

  try {
    await getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "over") {
        dropZoneEl.classList.add("drag-over");
      } else if (event.payload.type === "drop") {
        dropZoneEl.classList.remove("drag-over");
        const dropped = (event.payload.paths || []).filter((p) =>
          p.toLowerCase().endsWith(".pdf")
        );
        if (dropped.length > 0) {
          state.files.push(...dropped);
          if (state.selectedIndex === -1) state.selectedIndex = 0;
          render();
        }
      } else {
        dropZoneEl.classList.remove("drag-over");
      }
    });
  } catch (err) {
    console.warn("File drag-drop listener unavailable:", err);
  }
}

init();

