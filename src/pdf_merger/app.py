#!/usr/bin/env python3
import os
import sys
import tkinter as tk
from tkinter import filedialog, messagebox

try:
    from pypdf import PdfWriter
except ImportError:
    from PyPDF2 import PdfWriter


class RightClickPDFMerger:
    """Tkinter GUI for ordering and merging PDF files."""

    def __init__(self, root: tk.Tk, initial_files: list[str]) -> None:
        self.root = root
        self.root.title("Order & Merge PDFs")
        self.root.geometry("500x400")
        self.root.minsize(420, 340)

        self.files: list[str] = [
            f for f in initial_files if f.lower().endswith(".pdf") and os.path.isfile(f)
        ]
        self.drag_start_index: int | None = None

        tk.Label(
            root,
            text="Drag items or use buttons to set order (Top to Bottom):",
            font=("Ubuntu", 10, "bold"),
        ).pack(pady=(10, 5))

        list_frame = tk.Frame(root)
        list_frame.pack(padx=15, pady=5, fill=tk.BOTH, expand=True)

        scrollbar = tk.Scrollbar(list_frame, orient=tk.VERTICAL)
        self.listbox = tk.Listbox(
            list_frame,
            width=55,
            height=12,
            selectmode=tk.SINGLE,
            activestyle="dotbox",
            yscrollcommand=scrollbar.set,
        )
        scrollbar.config(command=self.listbox.yview)
        self.listbox.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)

        self.listbox.bind("<Button-1>", self.on_click)
        self.listbox.bind("<B1-Motion>", self.on_drag)
        self.listbox.bind("<Delete>", lambda _e: self.remove_item())

        for f in self.files:
            self.listbox.insert(tk.END, os.path.basename(f))

        btn_frame = tk.Frame(root)
        btn_frame.pack(pady=5)

        tk.Button(btn_frame, text="▲ Up", command=self.move_up, width=8).pack(
            side=tk.LEFT, padx=4
        )
        tk.Button(btn_frame, text="▼ Down", command=self.move_down, width=8).pack(
            side=tk.LEFT, padx=4
        )
        tk.Button(btn_frame, text="+ Add", command=self.add_more, width=8).pack(
            side=tk.LEFT, padx=4
        )
        tk.Button(btn_frame, text="✖ Remove", command=self.remove_item, width=9).pack(
            side=tk.LEFT, padx=4
        )

        self.status_var = tk.StringVar()
        tk.Label(root, textvariable=self.status_var, fg="#555555").pack(pady=(2, 0))
        self._update_status()

        tk.Button(
            root,
            text="Merge & Save PDF",
            command=self.merge_pdfs,
            bg="#E95420",
            fg="white",
            font=("Ubuntu", 10, "bold"),
            height=2,
        ).pack(fill=tk.X, padx=15, pady=10)

    def _selected_index(self) -> int | None:
        selection = self.listbox.curselection()
        if not selection:
            return None
        return int(selection[0])

    def _move_item(self, src: int, dst: int) -> None:
        if src == dst or not (0 <= src < len(self.files)) or not (0 <= dst < len(self.files)):
            return
        item = self.files.pop(src)
        self.files.insert(dst, item)
        text = self.listbox.get(src)
        self.listbox.delete(src)
        self.listbox.insert(dst, text)
        self.listbox.selection_clear(0, tk.END)
        self.listbox.selection_set(dst)

    def _update_status(self) -> None:
        count = len(self.files)
        if count == 0:
            self.status_var.set("No PDFs added. Click '+ Add' to select files.")
        elif count == 1:
            self.status_var.set("1 PDF selected. Add at least 1 more to merge.")
        else:
            self.status_var.set(f"{count} PDFs ready to merge.")

    def on_click(self, event: tk.Event) -> None:
        if not self.files:
            self.drag_start_index = None
            return
        self.drag_start_index = self.listbox.nearest(event.y)

    def on_drag(self, event: tk.Event) -> None:
        if self.drag_start_index is None:
            return
        i = self.listbox.nearest(event.y)
        if i != self.drag_start_index and 0 <= i < len(self.files):
            self._move_item(self.drag_start_index, i)
            self.drag_start_index = i

    def move_up(self) -> None:
        idx = self._selected_index()
        if idx is None or idx == 0:
            return
        self._move_item(idx, idx - 1)

    def move_down(self) -> None:
        idx = self._selected_index()
        if idx is None or idx >= len(self.files) - 1:
            return
        self._move_item(idx, idx + 1)

    def add_more(self) -> None:
        initial_dir = os.path.dirname(self.files[0]) if self.files else os.path.expanduser("~")
        selected = filedialog.askopenfilenames(
            initialdir=initial_dir, filetypes=[("PDF Files", "*.pdf")]
        )
        for f in selected:
            if os.path.isfile(f):
                self.files.append(f)
                self.listbox.insert(tk.END, os.path.basename(f))
        self._update_status()

    def remove_item(self) -> None:
        idx = self._selected_index()
        if idx is None:
            return
        self.files.pop(idx)
        self.listbox.delete(idx)
        if self.files:
            self.listbox.selection_set(min(idx, len(self.files) - 1))
        self._update_status()

    def merge_pdfs(self) -> None:
        if len(self.files) < 2:
            messagebox.showwarning(
                "Not Enough Files", "Please select at least 2 PDFs to merge."
            )
            return

        initial_dir = os.path.dirname(self.files[0])
        out_path = filedialog.asksaveasfilename(
            initialdir=initial_dir,
            initialfile="merged.pdf",
            defaultextension=".pdf",
            filetypes=[("PDF Files", "*.pdf")],
        )

        if out_path:
            try:
                merger = PdfWriter()
                for pdf in self.files:
                    merger.append(pdf)
                merger.write(out_path)
                merger.close()
                messagebox.showinfo("Success", f"Saved merged PDF to:\n{out_path}")
                self.root.destroy()
            except Exception as e:
                messagebox.showerror("Error", f"Failed to merge PDFs:\n{e}")


def main(argv: list[str] | None = None) -> None:
    args = sys.argv[1:] if argv is None else argv
    root = tk.Tk()
    RightClickPDFMerger(root, args)
    root.mainloop()


if __name__ == "__main__":
    main()

