#!/usr/bin/env bash
set -euo pipefail
umask 022
source_dir="$(realpath "$1")"
destination="$(realpath -m "$2")"
[[ ! -e "$destination" && -x "$source_dir/overdot" && -f "$source_dir/resources/app/main.cjs" ]]
version="$(node -p 'require(process.argv[1]).version' "$source_dir/resources/app/package.json")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
pkg="$work/overdot"
app="$pkg/opt/overdot-community"
mkdir -p "$pkg/DEBIAN" "$pkg/usr/share/applications" "$pkg/usr/share/icons/hicolor/512x512/apps" "$pkg/opt"
cp -a "$source_dir" "$app"
rm -f "$app/install.sh"
chmod -R u+rwX,go+rX,go-w "$app"
cp "$app/resources/app/icon.png" "$pkg/usr/share/icons/hicolor/512x512/apps/overdot-community.png"
cat > "$pkg/usr/share/applications/overdot-community.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=Overdot Community
Exec=/opt/overdot-community/overdot
Icon=overdot-community
Terminal=false
Categories=Office;
StartupNotify=true
ENTRY
desktop-file-validate "$pkg/usr/share/applications/overdot-community.desktop"
cat > "$pkg/DEBIAN/control" <<CONTROL
Package: overdot-community-preview
Version: $version-1
Architecture: amd64
Section: utils
Priority: optional
Maintainer: Overdot Community <noreply@localhost>
Installed-Size: $(du -sk "$app" | cut -f1)
Depends: libasound2t64, libatk-bridge2.0-0t64, libatomic1, libc6, libcups2t64, libdrm2, libgbm1, libgtk-3-0t64, libicu78, libldap2, liblz4-1, libnss3, libnuma1, libpam0g, libreadline8t64, libssl3t64, libstdc++6, liburing2, libxkbcommon0, libxml2-16, libxres1, libzstd1
Recommends: gnome-keyring
Description: Personal desktop preview of Overdot Community for Ubuntu 26.04
 Includes an isolated local database, an Electron window and a task engine.
CONTROL
dpkg-deb --root-owner-group -Zzstd -z5 --build "$pkg" "$destination"
