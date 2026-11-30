"""Android push-notification icon (status bar) from the AB monogram.

Run: npm run android:notification-icon   (re-run after the logo changes)

Android draws this icon as a silhouette: only the alpha channel counts, so
it is a white mark on transparent. 24dp canvas with the mark inside the
20dp live area. Used by AndroidManifest.xml
(com.google.firebase.messaging.default_notification_icon).
"""
import os

from PIL import Image

from monogram import monogram_mask

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
os.chdir(ROOT)

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
CANVAS_DP, LIVE_DP = 24, 20

master = monogram_mask()
for name, scale in DENSITIES.items():
    px = round(CANVAS_DP * scale)
    live = LIVE_DP * scale
    ratio = min(live / master.size[0], live / master.size[1])
    mw, mh = max(1, round(master.size[0] * ratio)), max(1, round(master.size[1] * ratio))
    mask = master.resize((mw, mh), Image.LANCZOS)
    out = Image.new("RGBA", (px, px), (255, 255, 255, 0))
    layer = Image.new("RGBA", (mw, mh), (255, 255, 255, 255))
    layer.putalpha(mask)
    out.alpha_composite(layer, ((px - mw) // 2, (px - mh) // 2))
    folder = f"android/app/src/main/res/drawable-{name}"
    os.makedirs(folder, exist_ok=True)
    out.save(f"{folder}/ic_notification.png", optimize=True)
    print(name, px, "px, mark", mw, "x", mh)
