#!/usr/bin/env bash

WATCH_FILES=(
  "./main.js"
  "./manifest.json"
  "./styles.css"
)

COPY_FILES=(
  "./main.js"
  "./manifest.json"
  "./styles.css"
)

DEST=${1:-"/mnt/wwn-0x5001b448b5de76a7-part3/NotesV2/.obsidian/plugins/diagram-studio/"}

echo "Dest: $DEST"

rsync -av "${COPY_FILES[@]}" "$DEST"

while inotifywait -e modify,close_write,move_self "${WATCH_FILES[@]}"; do
  rsync -av "${COPY_FILES[@]}" "$DEST"
done
