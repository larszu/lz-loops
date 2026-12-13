#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sdk="${DECKLINK_SDK_DIR:-../lz-scopes/vendor/decklink-sdk}"
inc="$sdk/Mac/include"
[ -f "$inc/DeckLinkAPI.h" ] || inc="$sdk"
mkdir -p vendor/bin
clang++ -std=c++17 -O2 -mmacosx-version-min=11.0 -I"$inc" native/deck-out.cpp "$inc/DeckLinkAPIDispatch.cpp" -framework CoreFoundation -o vendor/bin/lz-deck-out
vendor/bin/lz-deck-out --test
