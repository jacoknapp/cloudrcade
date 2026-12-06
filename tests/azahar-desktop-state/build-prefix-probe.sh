#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
    printf 'Usage: %s BOOST_SOURCE ARCHIVE_PREFIX BUILD_DIR\n' "$0" >&2
    exit 2
fi

probe_dir=$(cd "$(dirname "$0")" && pwd)
boost_dir=$(cd "$1" && pwd)
prefix_path=$(realpath "$2")
mkdir -p "$3"
cd "$3"

serialization="$boost_dir/libs/serialization/src"
sources=(archive_exception basic_archive basic_iarchive basic_iserializer
         basic_pointer_iserializer basic_serializer_map binary_iarchive
         extended_type_info extended_type_info_typeid void_cast)
for index in "${!sources[@]}"; do
    sources[index]="$serialization/${sources[index]}.cpp"
done

em++ -O1 -std=c++20 -pthread -fwasm-exceptions -sSUPPORT_LONGJMP=wasm -sMEMORY64=2 \
    -I"$boost_dir" "$probe_dir/read-boot-parameters.cpp" "${sources[@]}" \
    --preload-file "$prefix_path@/desktop-prefix.bin" -sEXIT_RUNTIME -o verify.cjs
node verify.cjs
