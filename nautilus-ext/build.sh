#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
gcc -shared -fPIC -O2 -Wall -Wextra \
  "$SCRIPT_DIR/pdf_merger_nautilus.c" \
  -o "$SCRIPT_DIR/libpdf_merger_nautilus.so" \
  $(pkg-config --cflags --libs libnautilus-extension-4)

