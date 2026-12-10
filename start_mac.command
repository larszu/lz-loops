#!/bin/bash
# Doppelklick startet LZ Loops und öffnet das Studio im Browser.
cd "$(dirname "$0")"
if ! command -v ffmpeg >/dev/null; then echo "Hinweis: ffmpeg fehlt (brew install ffmpeg) – Videos lassen sich dann nicht schreiben."; fi
exec python3 server.py
