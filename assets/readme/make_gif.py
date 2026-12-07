#!/usr/bin/env python3
"""Builds scout_loop.gif from scout_flat.svg.

Renders 30 frames of one 3-second loop with make_gif_frames.js (Playwright), then joins them into a 360 px GIF with one
shared 64-colour palette, no dithering and transparent corners.

Usage: python3 make_gif.py <assets/readme folder>     (needs Playwright's Chromium and Pillow)
"""
import os
import subprocess
import sys
import tempfile

from PIL import Image

FRAMES, LOOP_MS, SIZE, COLOURS = 30, 3000, 360, 64


def main(folder):
    folder = os.path.abspath(folder)
    svg = os.path.join(folder, "scout_flat.svg")
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["node", os.path.join(folder, "make_gif_frames.js"), svg, tmp, str(LOOP_MS), str(FRAMES), str(SIZE)], check=True)
        frames = [Image.open(os.path.join(tmp, "f%03d.png" % i)).convert("RGBA") for i in range(FRAMES)]
    # one palette for every frame: built from all frames side by side, one entry kept for transparency
    strip = Image.new("RGB", (SIZE * FRAMES, SIZE))
    for i, f in enumerate(frames):
        strip.paste(f.convert("RGB"), (i * SIZE, 0))
    pal = strip.quantize(colors=COLOURS - 1, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = []
    for f in frames:
        q = f.convert("RGB").quantize(palette=pal, dither=Image.Dither.NONE)
        alpha = f.getchannel("A").point(lambda a: 255 if a < 128 else 0)
        q.paste(COLOURS - 1, mask=alpha)
        out.append(q)
    path = os.path.join(folder, "scout_loop.gif")
    out[0].save(path, save_all=True, append_images=out[1:], duration=LOOP_MS // FRAMES, loop=0,
                transparency=COLOURS - 1, disposal=2, optimize=False)
    size = os.path.getsize(path)
    print("scout_loop.gif: %d frames, %d px, %d KB" % (FRAMES, SIZE, size // 1024))
    if size > 400 * 1024:
        sys.exit("scout_loop.gif is over 400 KB")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))
