#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 4 ]]; then
    printf 'Usage: %s PREPARED_SOURCE FIXTURE_ROM DESKTOP_STATE BUILD_DIR\n' "$0" >&2
    exit 2
fi

probe_dir=$(cd "$(dirname "$0")" && pwd)
source_dir=$(cd "$1" && pwd)
rom_path=$(realpath "$2")
state_path=$(realpath "$3")
mkdir -p "$4"
build_dir=$(cd "$4" && pwd)
if [[ $(git -C "$source_dir" rev-parse HEAD) != b354888d38e94d3d0df487ffa8be5759b1741ff4 ]]; then
    printf 'Use the Azahar 2127.1 source revision with the browser port applied.\n' >&2
    exit 1
fi

compile_flags='-pthread -fwasm-exceptions -sSUPPORT_LONGJMP=wasm -sMEMORY64=2'
link_flags="$compile_flags -O1 -sPTHREAD_POOL_SIZE=24 -sINITIAL_MEMORY=768MB -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=4MB -sEXIT_RUNTIME -sENVIRONMENT=node,web,worker -sFORCE_FILESYSTEM"
fixtures=$(mktemp -d "$build_dir/restore-fixtures.XXXXXX")
# Use a single option because CMake de-duplicates repeated link flags.
cp "$rom_path" "$fixtures/fixture.3dsx"
cp "$state_path" "$fixtures/native.cst"
link_flags+=" --preload-file \"$fixtures@/\""
emcmake cmake -S "$source_dir" -B "$build_dir" \
    -DCMAKE_BUILD_TYPE=Release -DENABLE_GENERIC=ON -DENABLE_LIBRETRO=ON \
    -DENABLE_OPENGL=OFF -DENABLE_VULKAN=OFF -DENABLE_SOFTWARE_RENDERER=ON \
    -DENABLE_TESTS=OFF -DENABLE_LTO=OFF -DCITRA_WARNINGS_AS_ERRORS=OFF \
    -DCITRA_USE_PRECOMPILED_HEADERS=OFF -DENABLE_MICROPROFILE=OFF \
    -DENABLE_BUILTIN_KEYBLOB=OFF -DCMAKE_C_FLAGS="$compile_flags" -DCMAKE_CXX_FLAGS="$compile_flags" \
    -DGAEMBOY3DS_FRONTEND="$probe_dir/restore.cpp" -DGAEMBOY3DS_LINK_FLAGS="$link_flags"
cmake --build "$build_dir" --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-8}" --target gaemboy3ds
cd "$build_dir/bin/Release"
node gaemboy3ds.js
