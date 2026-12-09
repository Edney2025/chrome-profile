"""Gerador de icone Windows (.ico) em Python puro, sem dependencias externas."""

import os
import struct
import zlib


def _png_chunk(chunk_type, data):
    chunk = chunk_type + data
    return struct.pack(">I", len(data)) + chunk + struct.pack(">I", zlib.crc32(chunk) & 0xFFFFFFFF)


def _render_rgba_icon(size):
    """Desenha um icone nitido para o Chrome Profile Manager (fundo grafite + grade azul/ciano)."""
    buf = bytearray(size * size * 4)
    cx = (size - 1) / 2.0
    cy = (size - 1) / 2.0
    radius = size * 0.44
    pad = max(2, int(size * 0.16))
    gap = max(1, int(size * 0.08))
    cell = max(2, (size - 2 * pad - gap) // 2)

    tiles = [
        (pad, pad, (47, 111, 235, 255)),
        (pad + cell + gap, pad, (34, 211, 238, 255)),
        (pad, pad + cell + gap, (139, 92, 246, 255)),
        (pad + cell + gap, pad + cell + gap, (16, 185, 129, 255)),
    ]

    for y in range(size):
        for x in range(size):
            dx = abs(x - cx)
            dy = abs(y - cy)
            # Rounded square silhouette
            corner = size * 0.22
            in_box = True
            if dx > radius or dy > radius:
                in_box = False
            elif dx > radius - corner and dy > radius - corner:
                dist2 = (dx - (radius - corner)) ** 2 + (dy - (radius - corner)) ** 2
                if dist2 > corner ** 2:
                    in_box = False

            idx = (y * size + x) * 4
            if not in_box:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            r, g, b, a = 15, 23, 38, 255
            # Subtle border ring
            if dx > radius - 1.5 or dy > radius - 1.5:
                r, g, b = 46, 66, 98

            for tx, ty, color in tiles:
                if tx <= x < tx + cell and ty <= y < ty + cell:
                    r, g, b, a = color
                    break

            buf[idx : idx + 4] = bytes((r, g, b, a))

    return bytes(buf)


def _rgba_to_png(size, rgba):
    raw_rows = bytearray()
    stride = size * 4
    for y in range(size):
        raw_rows.append(0)
        start = y * stride
        raw_rows.extend(rgba[start : start + stride])
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND", b"")
    )


def build_ico_bytes(sizes=(16, 32, 48, 256)):
    """Retorna bytes de um arquivo .ico valido com multiplos tamanhos em PNG."""
    frames = []
    for sz in sizes:
        rgba = _render_rgba_icon(sz)
        frames.append((sz, _rgba_to_png(sz, rgba)))

    header = struct.pack("<HHH", 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    entries = []
    payload = bytearray()
    for sz, png_bytes in frames:
        w = 0 if sz >= 256 else sz
        h = 0 if sz >= 256 else sz
        entries.append(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(png_bytes), offset))
        offset += len(png_bytes)
        payload.extend(png_bytes)

    return header + b"".join(entries) + bytes(payload)


def ensure_app_icon(target_path=None):
    """Garante que o arquivo icon.ico exista em disco e retorna o caminho."""
    if not target_path:
        from .paths import app_data_dir

        target_path = os.path.join(app_data_dir(), "icon.ico")
    if os.path.isfile(target_path) and os.path.getsize(target_path) > 128:
        return target_path
    try:
        os.makedirs(os.path.dirname(os.path.abspath(target_path)), exist_ok=True)
        with open(target_path, "wb") as handle:
            handle.write(build_ico_bytes())
        return target_path
    except OSError:
        return ""
