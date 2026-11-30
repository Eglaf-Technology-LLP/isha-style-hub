"""The AB monogram from assets/logo.png as a high-resolution alpha mask.

Shared by ios_icons.py (app icon, launch logo) and notification_icon.py
(Android status-bar icon), so every icon is cut from the same mark.
"""
from PIL import Image

MASTER = 2048


def monogram_mask(logo_path="assets/logo.png"):
    """Alpha mask of the monogram (the part before "AllBoutiqs"), scaled so
    its longer side is MASTER px."""
    logo = Image.open(logo_path).convert("RGBA").getchannel("A")  # ink = alpha
    W, H = logo.size
    dark = logo.point(lambda v: 255 if v > 128 else 0)
    cols = [dark.crop((x, 0, x + 1, H)).getbbox() is not None for x in range(W)]
    # first run of 12+ empty columns after the mark starts = gap before "AllBoutiqs"
    start = cols.index(True)
    x, gap_at = start, None
    while x < W:
        if not any(cols[x:x + 12]):
            gap_at = x
            break
        x += 1
    assert gap_at and gap_at < W * 0.45, gap_at
    region = logo.crop((0, 0, gap_at, H))
    # alpha = coverage; drop faint specks
    alpha = region.point(lambda v: 0 if v < 12 else v)
    mbox = alpha.getbbox()
    alpha = alpha.crop(mbox)
    print("monogram from logo.png:", mbox, "size", alpha.size)

    # Upscale the mask once (high quality) and reuse it for every size.
    scale = MASTER / max(alpha.size)
    return alpha.resize((round(alpha.size[0] * scale), round(alpha.size[1] * scale)), Image.LANCZOS)
