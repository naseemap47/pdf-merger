#!/bin/sh
set -e

# Restart background Nautilus so the new right-click extension loads immediately
pkill -x nautilus || true

