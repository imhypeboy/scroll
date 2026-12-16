"""Generate the original R/G capsule displacement map using only the stdlib."""
from math import hypot
from pathlib import Path
from struct import pack
from zlib import compress, crc32

W, H = 340, 56
R = H / 2
rows = bytearray()
for y in range(H):
    rows.append(0)  # PNG filter: None
    for x in range(W):
        px, py = x + .5 - W / 2, y + .5 - R
        dx = px - min(W / 2 - R, max(R - W / 2, px))
        r = hypot(dx, py)
        # Neutral center; smooth edge-normal deformation toward the inside.
        t = max(0., min(1., (r - (R - 17)) / 17))
        amount = .44 * t * t * (3 - 2 * t)
        unit = amount / r if r else 0
        rows.extend((round(128 - dx * unit * 255), round(128 - py * unit * 255), 128))

def chunk(kind, value):
    return pack('>I', len(value)) + kind + value + pack('>I', crc32(kind + value))

png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', pack('>IIBBBBB', W, H, 8, 2, 0, 0, 0))
       + chunk(b'IDAT', compress(rows, 9)) + chunk(b'IEND', b''))
Path(__file__).resolve().parent.parent.joinpath('public/ui/tabbar-displacement.png').write_bytes(png)
