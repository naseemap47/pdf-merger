#!/bin/bash
set -e

PKG_NAME="pdf-merger"
VERSION="1.0"
BUILD_DIR="${PKG_NAME}_${VERSION}"

# 1. Create the system-wide Debian directory hierarchy
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/DEBIAN"
mkdir -p "$BUILD_DIR/usr/bin"
mkdir -p "$BUILD_DIR/usr/share/nautilus-python/extensions"

# 2. Create the DEBIAN/control metadata file
cat << 'EOF' > "$BUILD_DIR/DEBIAN/control"
Package: pdf-merger
Version: 1.0
Section: utils
Priority: optional
Architecture: all
Depends: python3, python3-nautilus, python3-tk, python3-pypdf | python3-pypdf2
Maintainer: Naseem A P <[EMAIL_ADDRESS]>
Description: Right-click PDF ordering and merging tool for Ubuntu Files
 Adds a top-level "Merge PDFs..." option to the Nautilus context menu
 allowing drag-and-drop ordering and merging of PDF documents.
EOF

# 3. Post-install and post-remove messages
cat << 'EOF' > "$BUILD_DIR/DEBIAN/postinst"
#!/bin/bash
echo "pdf-merger installed. Restart Nautilus with 'nautilus -q' to activate the right-click menu."
EOF

cat << 'EOF' > "$BUILD_DIR/DEBIAN/postrm"
#!/bin/bash
echo "pdf-merger uninstalled. Run 'nautilus -q' to refresh your file manager."
EOF

chmod 755 "$BUILD_DIR/DEBIAN/postinst" "$BUILD_DIR/DEBIAN/postrm"

# 4. Install the GUI application to /usr/bin/pdf-merger-gui
cp src/pdf_merger/app.py "$BUILD_DIR/usr/bin/pdf-merger-gui"
chmod 755 "$BUILD_DIR/usr/bin/pdf-merger-gui"

# 5. Write the system-wide Nautilus extension
cat << 'EOF' > "$BUILD_DIR/usr/share/nautilus-python/extensions/pdf_merger_menu.py"
import os
import subprocess
from urllib.parse import unquote
from gi.repository import Nautilus, GObject

class MergePDFExtension(GObject.GObject, Nautilus.MenuProvider):
    def __init__(self):
        super().__init__()
        self.gui_cmd = "/usr/bin/pdf-merger-gui"

    def _launch_merger(self, menu, file_paths):
        subprocess.Popen([self.gui_cmd] + file_paths)

    def get_file_items(self, *args):
        files = args[-1]
        pdf_paths = []
        
        for f in files:
            if f.get_uri_scheme() == "file":
                path = unquote(f.get_uri()[7:])
                if path.lower().endswith(".pdf"):
                    pdf_paths.append(path)

        if not pdf_paths:
            return []

        item = Nautilus.MenuItem(
            name="MergePDFExtension::MergeSelected",
            label="Merge PDFs...",
            tip="Order and merge selected PDF files"
        )
        item.connect("activate", self._launch_merger, pdf_paths)
        return [item]

    def get_background_items(self, *args):
        current_folder = args[-1]
        folder_path = unquote(current_folder.get_uri()[7:])
        
        try:
            pdfs_in_folder = sorted([
                os.path.join(folder_path, f) 
                for f in os.listdir(folder_path) 
                if f.lower().endswith(".pdf")
            ])
        except PermissionError:
            pdfs_in_folder = []

        item = Nautilus.MenuItem(
            name="MergePDFExtension::MergeBackground",
            label="Merge PDFs...",
            tip="Open PDF Merger tool"
        )
        item.connect("activate", self._launch_merger, pdfs_in_folder)
        return [item]
EOF

chmod 644 "$BUILD_DIR/usr/share/nautilus-python/extensions/pdf_merger_menu.py"

# 6. Build the .deb package
rm -rf nautilus-pdf-merger*
dpkg-deb --build --root-owner-group "$BUILD_DIR"
echo "Built: ${BUILD_DIR}.deb"
echo "Install with: sudo apt install ./${BUILD_DIR}.deb"
