#!/usr/bin/env bash
# Run the GJS probe on an isolated seat. No extension install or desktop input.
set -euo pipefail
cd "$(dirname "$0")"
mutter=${MUTTER_LIBDIR:-/usr/lib/x86_64-linux-gnu/mutter-14}
export LD_LIBRARY_PATH="$mutter${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export GI_TYPELIB_PATH="$mutter${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"
runtime=$(mktemp -d)
trap 'find "$runtime" -depth -delete' EXIT
unset DISPLAY WAYLAND_DISPLAY
export XDG_RUNTIME_DIR="$runtime" XDG_CONFIG_HOME="$runtime" XDG_CACHE_HOME="$runtime"
export GSETTINGS_BACKEND=memory GIO_USE_VFS=local
timeout 15 dbus-run-session -- gjs -m headless.js
