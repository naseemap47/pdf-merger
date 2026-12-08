# PDF Merger

A lightweight, cross-platform desktop app for ordering and merging PDF files, built with **Rust + Tauri v2** (`lopdf`) with **zero Python dependencies**.

## Features

- **Mouse drag-and-drop ordering**: Drag rows directly up or down to set merge order
- **Live PDF preview**: Click any PDF in the list to preview its pages, page count, and zoom
- **File drop support**: Drop PDF files directly into the window or add them with **+ Add**
- **Keyboard shortcuts**: `Delete` to remove the selected PDF
- **File manager integration**:
  - **Ubuntu (Nautilus)**: Native C extension (`libpdf_merger_nautilus.so`, zero Python) adds **Merge PDFs...** to the right-click menu
  - **macOS**: Registers as a `.pdf` handler (**Open With → PDF Merger**)
  - **Windows (Explorer)**: NSIS installer adds **Merge PDFs...** to `.pdf` right-click menus
- **Single-file installers**: `.deb` (Ubuntu), `.exe` / `.msi` (Windows), and `.dmg` (macOS)

## Installation (Ubuntu)

```bash
sudo apt install "./PDF Merger_1.0.0_amd64.deb"
```

> **Note:** Use `sudo apt install ./<file>.deb` rather than `dpkg -i` so system libraries (such as WebKitGTK) are resolved automatically if missing.

## Automated Cross-Platform Builds (GitHub Actions)

[`.github/workflows/release.yml`](.github/workflows/release.yml) automatically:

1. Runs `cargo test -p pdf-core`
2. Builds installers when you push a `v*` tag (e.g., `git tag v1.0.0 && git push --tags`) or trigger `workflow_dispatch`:
   - **Ubuntu**: `.deb`
   - **Windows**: `.exe` (NSIS) & `.msi`
   - **macOS**: `.dmg`
3. Uploads all installers as workflow artifacts and attaches them to a **GitHub Release** for the pushed `v*` tag.

## Building Locally (Ubuntu)

### 1. Install system dependencies

```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libnautilus-extension-dev
```

### 2. Install Rust & Tauri CLI

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
cargo install tauri-cli --version "^2"
```

### 3. Build the Nautilus extension & `.deb` installer

```bash
./nautilus-ext/build.sh
cargo tauri build --bundles deb
```

The generated `.deb` will be in `target/release/bundle/deb/`.

## Running Tests

```bash
cargo test -p pdf-core
```

## Project Structure

```text
├── crates/pdf-core/        # Pure-Rust PDF merging logic (lopdf) & unit tests
├── src-tauri/              # Tauri v2 backend & bundle configuration
├── ui/                     # Vanilla HTML/CSS/JS frontend
├── windows/                # NSIS context menu hook (Windows)
└── .github/workflows/      # CI workflow for Ubuntu, Windows, and macOS builds
```
