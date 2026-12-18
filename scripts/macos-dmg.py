"""Generate a Finder icon view. Both icons are real drag targets, not artwork."""
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import dmgbuild
from ds_store import DSStore
from ds_store.store import DSStoreEntry
from PIL import Image, ImageDraw, ImageFilter

SIZE = (768, 512)
ICONS = {"CourseWatch.app": (192, 232), "Applications": (576, 232)}


def draw_kitten(draw, ink):
    """A tuxedo kitten peeking over the arrow, with both paws on the line."""
    # Local coordinates are relative to the top of the arch at 2x scale.
    def rect(x, y, w, h):
        return (768 + x, 414 + y, 768 + x + w, 414 + y + h)

    def oval(x, y, w, h, color):
        draw.ellipse(rect(x, y, w, h), fill=color)

    def ear(side, inset, color):
        points = [(40 - inset, -75 + inset * 2), (44 - inset, -32), (9 + inset, -48)]
        draw.polygon([(768 + side * x, 414 + y) for x, y in points], fill=color)

    white, blush = "#fffdf9", "#ffafab"
    for side in (-1, 1):
        ear(side, 0, ink)
        ear(side, 5, blush)
    oval(-46, -60, 92, 69, ink)
    oval(-36, -44, 72, 49, white)
    for side in (-1, 1):
        x = side * 16
        oval(x - 5, -31, 10, 14, ink)
        oval(x - 3, -29, 4, 4, "white")
        oval(side * 26 - 6, -17, 12, 6, blush)
        for y in (-24, -15):
            draw.line((768 + side * 33, 414 + y, 768 + side * 53, 414 + y * 1.4 + 8), fill=ink, width=3)
    draw.arc(rect(-10, -18, 10, 10), 0, 165, fill=ink, width=3)
    draw.arc(rect(0, -18, 10, 10), 15, 180, fill=ink, width=3)
    oval(-3, -18, 6, 4, "#df797a")
    for x in (-25, 25):
        draw.ellipse(rect(x - 12, -7, 24, 23), fill=white, outline=ink, width=4)
        for toe in (-3, 3):
            draw.line((768 + x + toe, 422, 768 + x + toe, 426), fill=ink, width=2)


def background(path):
    # Draw at double resolution for smooth edges on Retina displays.
    canvas = Image.new("RGB", (1536, 1024), "#fafafa")
    grid = ImageDraw.Draw(canvas)
    for x in range(0, canvas.width, 128):
        grid.line((x, 0, x, canvas.height), fill="#eeeeee", width=2)
    for y in range(0, canvas.height, 128):
        grid.line((0, y, canvas.width, y), fill="#eeeeee", width=2)

    shadow = Image.new("L", canvas.size)
    ImageDraw.Draw(shadow).rounded_rectangle((88, 218, 1448, 850), 80, fill=24)
    canvas.paste("black", (0, 0, *canvas.size), shadow.filter(ImageFilter.GaussianBlur(34)))
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((88, 192, 1448, 832), 80, fill="white", outline="#d4d6d9", width=2)

    # Keep the arrowhead clear of the Applications drop target.
    ink = "#202b36"
    curve = [(x, 460 - 46 * (1 - ((x - 768) / 128) ** 2)) for x in range(640, 897)]
    draw.line(curve, fill=ink, width=7)
    draw.line([(852, 461), (897, 461), (878, 420)], fill=ink, width=7)
    draw_kitten(draw, ink)
    canvas.save(path.with_name("install@2x.png"), dpi=(144, 144))
    canvas.resize(SIZE, Image.Resampling.LANCZOS).save(path, dpi=(72, 72))


def finder_background(event, state):
    # Use the temporary volume's actual mount point, even if a namesake is open.
    if event.get("command") == "hdiutil::attach" and event["type"] == "command::finished" and not event["ret"]:
        entities = event["output"]["system-entities"]
        state["mount"] = next(Path(e["mount-point"]) for e in entities if e.get("mount-point"))
    if event.get("operation") != "dsstore::create" or event["type"] != "operation::finished":
        return

    # Finder 15 can display a blank window with dmgbuild's synthetic bookmark.
    # Generate pBBk on the mounted volume and preserve Foundation's bytes verbatim.
    mount = state["mount"]
    art = next(mount.glob(".background.*"))
    bookmark = subprocess.check_output([
        "swift", "-e", """
        import Foundation
        let file = URL(fileURLWithPath: CommandLine.arguments[1])
        let data = try file.bookmarkData(options: .suitableForBookmarkFile,
                                         includingResourceValuesForKeys: nil, relativeTo: nil)
        FileHandle.standardOutput.write(data)
        """, str(art),
    ])
    with DSStore.open(str(mount / ".DS_Store"), "r+") as db:
        db.insert(DSStoreEntry(".", b"pBBk", b"blob", bookmark))
    state["written"] = True


def build(stage, output):
    if output.exists():
        raise FileExistsError(output)
    with TemporaryDirectory(prefix="cw-art-") as tmp:
        art = Path(tmp) / "install.png"
        background(art)
        state = {}
        dmgbuild.build_dmg(str(output), "CourseWatch", settings={
            "format": "ULMO",
            "filesystem": "HFS+",
            "size": "260M",
            "files": [str(stage / "CourseWatch.app")],
            "symlinks": {"Applications": "/Applications"},
            "window_rect": ((160, 120), SIZE),
            "background": str(art),
            "icon_locations": ICONS,
            "icon_size": 144,
            "text_size": 16,
            "arrange_by": None,
        }, callback=lambda event: finder_background(event, state))
        if not state.get("written"):
            raise RuntimeError("Finder background bookmark was not written")


if __name__ == "__main__":
    build(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
