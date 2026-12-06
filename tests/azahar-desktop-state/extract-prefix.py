#!/usr/bin/env python3
"""Extract the bounded archive prefix of a stock Azahar 2127.1 test snapshot."""

import argparse
import ctypes
from pathlib import Path

STATE_REVISION = bytes.fromhex("b354888d38e94d3d0df487ffa8be5759b1741ff4")
HEADER_SIZE = 256
COMPRESSED_LIMIT = 256 * 1024
PREFIX_SIZE = 16 * 1024


class ZstdBuffer(ctypes.Structure):
    _fields_ = [
        ("data", ctypes.c_void_p),
        ("size", ctypes.c_size_t),
        ("position", ctypes.c_size_t),
    ]


def extract_prefix(state):
    with state.open("rb") as file:
        header = file.read(HEADER_SIZE)
        if header[:4] != b"CST\x1b" or header[12:32] != STATE_REVISION:
            raise ValueError("Expected a CST produced by the stock Azahar 2127.1 build.")
        payload = file.read(COMPRESSED_LIMIT)

    zstd = ctypes.CDLL("libzstd.so.1")
    zstd.ZSTD_createDCtx.restype = ctypes.c_void_p
    zstd.ZSTD_freeDCtx.argtypes = (ctypes.c_void_p,)
    zstd.ZSTD_decompressStream.argtypes = (
        ctypes.c_void_p, ctypes.POINTER(ZstdBuffer), ctypes.POINTER(ZstdBuffer)
    )
    zstd.ZSTD_decompressStream.restype = ctypes.c_size_t
    zstd.ZSTD_isError.argtypes = (ctypes.c_size_t,)
    buffer = ctypes.create_string_buffer(payload)
    prefix = ctypes.create_string_buffer(PREFIX_SIZE)
    source = ZstdBuffer(ctypes.addressof(buffer), len(payload), 0)
    output = ZstdBuffer(ctypes.addressof(prefix), len(prefix), 0)
    context = zstd.ZSTD_createDCtx()
    if not context:
        raise RuntimeError("Could not allocate a Zstandard decoder.")
    try:
        result = zstd.ZSTD_decompressStream(context, ctypes.byref(output), ctypes.byref(source))
    finally:
        zstd.ZSTD_freeDCtx(context)
    if zstd.ZSTD_isError(result) or output.position != PREFIX_SIZE:
        raise ValueError("The file did not contain the expected compressed archive prefix.")
    return prefix.raw


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("state", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_bytes(extract_prefix(args.state))
