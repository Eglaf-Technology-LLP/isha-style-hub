"""Splash logo (react-native-bootsplash) from the app icon, Android and iOS.

Run: npm run splash-logo   (re-run after the app icon changes)

The splash looks exactly like Android 12's own splash of the app icon: on
ivory, a coffee circle (160dp, the adaptive icon's background) with the
white AB mark where the adaptive icon has it. Android shows this one image
twice - as the system splash icon (Android 12+) and in react-native-bootsplash's
overlay that stays until the app's first screen is drawn - so it's a 288dp
transparent square with everything inside the 192dp circle Android keeps.

iOS gets the same circle, cut out of that square (160pt, transparent
corners), for BootSplash.storyboard - so both phones show the round logo.
Its asset is named BootSplashLogo-<hash of the picture> (as the library's own
generator does): iOS keeps a picture of the old launch screen and shows that
first, and a new name each time the logo changes makes it draw the new one.

The mark is cut from the 1024px iOS app icon (same artwork, sharper than the
432px Android foreground); its size and place come from the Android icon.
"""
import glob
import hashlib
import json
import os
import re
import shutil

from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
os.chdir(ROOT)

RES = "android/app/src/main/res"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
CANVAS_DP = 288  # Android 12 splash icon without an icon background
ICON_DP = 240  # an adaptive icon (108dp) is drawn this big on the splash...
CIRCLE_DP = 160  # ...and masked to this circle

# Coffee background and the mark's box, read from the adaptive icon.
bg = Image.open(f"{RES}/mipmap-xxxhdpi/ic_launcher_background.png").convert("RGB")
COFFEE = bg.getpixel((bg.width // 2, bg.height // 2))
fg = Image.open(f"{RES}/mipmap-xxxhdpi/ic_launcher_foreground.png").convert("RGBA")
fx0, fy0, fx1, fy1 = fg.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()
scale = ICON_DP / fg.width  # dp per foreground px, once on the splash
mark_w_dp = (fx1 - fx0) * scale
mark_cx_dp = ((fx0 + fx1) / 2 - fg.width / 2) * scale  # offset from the centre
mark_cy_dp = ((fy0 + fy1) / 2 - fg.height / 2) * scale

# The mark as alpha, from the iOS icon (white on coffee).
ios = Image.open("ios/AllBoutiqs/Images.xcassets/AppIcon.appiconset/AppIcon-1024.png").convert("L")
lo = COFFEE[0] * 0.299 + COFFEE[1] * 0.587 + COFFEE[2] * 0.114
alpha = ios.point(lambda v: max(0, min(255, round((v - lo) * 255 / (255 - lo)))))
alpha = alpha.crop(alpha.point(lambda a: 255 if a > 40 else 0).getbbox())

print(f"coffee {COFFEE}, mark {mark_w_dp:.1f}dp wide, offset ({mark_cx_dp:.1f}, {mark_cy_dp:.1f})dp")


def splash(ratio):
    """The 288dp splash square at this pixel ratio: coffee circle + white mark."""
    px = round(CANVAS_DP * ratio)
    # Circle drawn 4x and scaled down for a smooth edge.
    big = Image.new("L", (px * 4, px * 4), 0)
    r = CIRCLE_DP * ratio * 2
    c = px * 2
    ImageDraw.Draw(big).ellipse((c - r, c - r, c + r, c + r), fill=255)
    circle = big.resize((px, px), Image.LANCZOS)
    out = Image.new("RGBA", (px, px), COFFEE + (0,))
    out.putalpha(circle)

    mw = round(mark_w_dp * ratio)
    mh = round(mw * alpha.height / alpha.width)
    mask = alpha.resize((mw, mh), Image.LANCZOS)
    white = Image.new("RGBA", (mw, mh), (255, 255, 255, 255))
    white.putalpha(mask)
    x = round(px / 2 + mark_cx_dp * ratio - mw / 2)
    y = round(px / 2 + mark_cy_dp * ratio - mh / 2)
    out.alpha_composite(white, (x, y))
    return out


for name, ratio in DENSITIES.items():
    out = splash(ratio)
    folder = f"{RES}/drawable-{name}"
    os.makedirs(folder, exist_ok=True)
    out.save(f"{folder}/bootsplash_logo.png", optimize=True)
    print(name, out.width, "px")

# iOS: just the circle (CIRCLE_DP pt square), the storyboard centres it.
XCASSETS = "ios/AllBoutiqs/Images.xcassets"
STORYBOARD = "ios/AllBoutiqs/BootSplash.storyboard"
logos = {}
for sc in (1, 2, 3):
    out = splash(sc)
    c, h = out.width / 2, CIRCLE_DP * sc / 2
    logos[sc] = out.crop((round(c - h), round(c - h), round(c + h), round(c + h)))
name = "BootSplashLogo-" + hashlib.sha256(logos[3].tobytes()).hexdigest()[:6]

for old_set in glob.glob(f"{XCASSETS}/LaunchLogo.imageset") + glob.glob(f"{XCASSETS}/BootSplashLogo-*.imageset"):
    shutil.rmtree(old_set)
folder = f"{XCASSETS}/{name}.imageset"
os.makedirs(folder)
images = []
for sc, out in logos.items():
    out.save(f"{folder}/logo@{sc}x.png", optimize=True)
    images.append({"idiom": "universal", "filename": f"logo@{sc}x.png", "scale": f"{sc}x"})
    print(f"ios @{sc}x", out.width, "px")
with open(f"{folder}/Contents.json", "w") as f:
    json.dump({"images": images, "info": {"author": "xcode", "version": 1}}, f, indent=2)
    f.write("\n")

sb = open(STORYBOARD).read()
sb = re.sub(r'image="[^"]+"', f'image="{name}"', sb)
sb = re.sub(r'<image name="[^"]+" width="\d+" height="\d+"/>',
            f'<image name="{name}" width="{CIRCLE_DP}" height="{CIRCLE_DP}"/>', sb)
open(STORYBOARD, "w").write(sb)
print("ios", name)
