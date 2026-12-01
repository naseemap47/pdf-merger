from pathlib import Path
import tkinter as tk
from unittest.mock import patch

import pytest
from pypdf import PdfReader, PdfWriter

from pdf_merger.app import RightClickPDFMerger


def _make_pdf(path: Path, pages: int = 1) -> str:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=200, height=200)
    with path.open("wb") as f:
        writer.write(f)
    return str(path)


@pytest.fixture
def tk_root():
    root = tk.Tk()
    root.withdraw()
    yield root
    try:
        root.destroy()
    except tk.TclError:
        pass


@pytest.fixture
def sample_pdfs(tmp_path: Path) -> list[str]:
    return [
        _make_pdf(tmp_path / "a.pdf", pages=1),
        _make_pdf(tmp_path / "b.pdf", pages=2),
        _make_pdf(tmp_path / "c.pdf", pages=3),
    ]


def test_move_up_and_down(tk_root: tk.Tk, sample_pdfs: list[str]) -> None:
    app = RightClickPDFMerger(tk_root, sample_pdfs)

    # No selection -> no-op
    app.move_up()
    app.move_down()
    assert app.files == sample_pdfs

    # Select middle item and move up
    app.listbox.selection_set(1)
    app.move_up()
    assert [Path(p).name for p in app.files] == ["b.pdf", "a.pdf", "c.pdf"]
    assert list(app.listbox.get(0, tk.END)) == ["b.pdf", "a.pdf", "c.pdf"]
    assert app.listbox.curselection() == (0,)

    # Moving up at index 0 -> no-op
    app.move_up()
    assert [Path(p).name for p in app.files] == ["b.pdf", "a.pdf", "c.pdf"]

    # Move down twice
    app.move_down()
    assert [Path(p).name for p in app.files] == ["a.pdf", "b.pdf", "c.pdf"]
    assert app.listbox.curselection() == (1,)

    app.move_down()
    assert [Path(p).name for p in app.files] == ["a.pdf", "c.pdf", "b.pdf"]
    assert app.listbox.curselection() == (2,)

    # Moving down at last index -> no-op
    app.move_down()
    assert [Path(p).name for p in app.files] == ["a.pdf", "c.pdf", "b.pdf"]


def test_remove_item(tk_root: tk.Tk, sample_pdfs: list[str]) -> None:
    app = RightClickPDFMerger(tk_root, sample_pdfs)

    app.listbox.selection_set(1)
    app.remove_item()

    assert [Path(p).name for p in app.files] == ["a.pdf", "c.pdf"]
    assert list(app.listbox.get(0, tk.END)) == ["a.pdf", "c.pdf"]
    assert app.listbox.curselection() == (1,)


def test_add_more_uses_first_file_dir(tk_root: tk.Tk, tmp_path: Path) -> None:
    first = _make_pdf(tmp_path / "first.pdf")
    extra = _make_pdf(tmp_path / "extra.pdf")
    app = RightClickPDFMerger(tk_root, [first])

    with patch("pdf_merger.app.filedialog.askopenfilenames", return_value=(extra,)) as mock_open:
        app.add_more()

    mock_open.assert_called_once()
    assert mock_open.call_args.kwargs["initialdir"] == str(tmp_path)
    assert app.files == [first, extra]
    assert list(app.listbox.get(0, tk.END)) == ["first.pdf", "extra.pdf"]


def test_merge_pdfs_creates_combined_pdf(
    tk_root: tk.Tk, tmp_path: Path, sample_pdfs: list[str]
) -> None:
    app = RightClickPDFMerger(tk_root, sample_pdfs)
    out_file = tmp_path / "merged.pdf"

    with (
        patch("pdf_merger.app.filedialog.asksaveasfilename", return_value=str(out_file)) as mock_save,
        patch("pdf_merger.app.messagebox.showinfo") as mock_info,
    ):
        app.merge_pdfs()

    mock_save.assert_called_once()
    assert mock_save.call_args.kwargs["initialdir"] == str(tmp_path)
    mock_info.assert_called_once()
    assert out_file.exists()
    reader = PdfReader(str(out_file))
    assert len(reader.pages) == 6


def test_merge_pdfs_requires_at_least_two_files(tk_root: tk.Tk, tmp_path: Path) -> None:
    one = _make_pdf(tmp_path / "only.pdf")
    app = RightClickPDFMerger(tk_root, [one])

    with patch("pdf_merger.app.messagebox.showwarning") as mock_warn:
        app.merge_pdfs()

    mock_warn.assert_called_once()


def test_move_item_keeps_files_and_listbox_synced_across_jumps(
    tk_root: tk.Tk, sample_pdfs: list[str]
) -> None:
    app = RightClickPDFMerger(tk_root, sample_pdfs)
    app._move_item(0, 2)
    assert [Path(p).name for p in app.files] == ["b.pdf", "c.pdf", "a.pdf"]
    assert list(app.listbox.get(0, tk.END)) == ["b.pdf", "c.pdf", "a.pdf"]

