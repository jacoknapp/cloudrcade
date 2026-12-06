# Azahar desktop state test

This probe reads the machine configuration at the beginning of a stock Linux
Azahar 2127.1 save state. It uses Boost from the release's pinned submodule,
`6a85c3100499e886e11c87a5c2109eedacea0a61`. Emscripten's `MEMORY64=2`
preserves the desktop C++ archive layout while producing a Wasm32 module.
The three fields covered here precede CPU, memory and kernel restoration.

Use a snapshot of homebrew you can freely test, with LLE modules disabled.
The prefix extractor requires Linux Python 3 and `libzstd.so.1`. Run the
build with Emscripten 3.1.74 and Node on the command path.

```sh
mkdir -p scratch
python3 tests/azahar-desktop-state/extract-prefix.py fixture.cst scratch/prefix.bin
bash tests/azahar-desktop-state/build-prefix-probe.sh \
    "$AZAHAR_SOURCE/externals/boost" scratch/prefix.bin scratch/probe
```

The build prints the decoded guest core count and memory mode. Keep the
local state and generated data files outside the repository.

## Full-core restore

The full probe boots the original homebrew fixture, loads an untouched
desktop state through Azahar's libretro API, then checks for new video
frames. It uses the software renderer and does not load the CloudRcade UI.

Prepare Azahar at `b354888d38e94d3d0df487ffa8be5759b1741ff4` with its pinned
submodules. Apply the browser port from GAEMBOY commit
`6b6285edbf145073247a43fd7cbe7ad1497e483f`. The newer upstream renderer
already retains recyclable surfaces, so leave out the older change to
`rasterizer_cache.h`. Apply the LibreSSL patch in the LibreSSL submodule
and add robin-map v1.4.1 at `externals/robin-map`.

```sh
git -C "$AZAHAR_SOURCE" apply --exclude=externals/libressl \
    --exclude=src/video_core/rasterizer_cache/rasterizer_cache.h \
    "$WEB_PORT/azahar-web/patches/azahar.patch"
git -C "$AZAHAR_SOURCE/externals/libressl" apply "$WEB_PORT/azahar-web/patches/libressl.patch"
bash tests/azahar-desktop-state/build-restore-probe.sh \
    "$AZAHAR_SOURCE" fixture.3dsx fixture.cst scratch/core
node tests/azahar-desktop-state/browser-restore-probe.cjs scratch/core
```

The browser check runs the built module in a dedicated worker in Chromium
and WebKit. The full probe also requires CMake 3.25 or later. The prepared source
dependencies are available from [Azahar](https://github.com/azahar-emu/azahar/tree/2127.1)
and [the GAEMBOY browser port](https://github.com/DomenicoGonnelli/gaemboy-3ds-web/tree/6b6285edbf145073247a43fd7cbe7ad1497e483f).
