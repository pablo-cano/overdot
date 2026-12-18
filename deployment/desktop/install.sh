#!/usr/bin/env bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd -P)"
target="$HOME/.local/opt/overdot-community-preview"
menu="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
link="$menu/overdot-community-preview.desktop"
[[ "$EUID" != 0 && "$target" = /* && -x "$here/overdot" ]]
case "$target" in
  *[![:alnum:]._/' '-]*) printf '%s\n' 'Unsupported home path for the desktop entry.' >&2; exit 1 ;;
esac
if [[ -e "$target" || -e "$link" ]]; then
  printf '%s\n' 'Existing installation found. No files replaced.' >&2
  exit 1
fi
mkdir -p "$HOME/.local/opt" "$menu"
mkdir "$target"
cp -a "$here/." "$target/"
set -o noclobber
cat > "$link" <<ENTRY
[Desktop Entry]
Type=Application
Name=Overdot Community (Preview)
Name[es]=Overdot Community (Vista previa)
Exec="$target/overdot"
Icon=$target/resources/app/icon.png
Terminal=false
Categories=Office;
StartupNotify=true
ENTRY
printf '%s\n' "$target/overdot"
