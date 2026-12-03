#!/bin/sh
# Re-render this repo's README banners and social preview (macOS + headless Google Chrome). Usage: sh render.sh
set -e
cd "$(dirname "$0")"
OUT="${OUT:-..}"; P="${P:-win}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
for lang in zh en; do
  for theme in light dark; do
    "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --default-background-color=00000000 \
      --window-size=1280,330 --allow-file-access-from-files --virtual-time-budget=2000 \
      --screenshot="$OUT/banner-$lang-$theme.png" "file://$PWD/banner.html#theme=$theme&lang=$lang&platform=$P" >/dev/null 2>&1
  done
done
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1280,640 \
  --allow-file-access-from-files --virtual-time-budget=2000 \
  --screenshot="$OUT/social-preview.png" "file://$PWD/social.html#platform=$P" >/dev/null 2>&1
echo "rendered to $OUT"
