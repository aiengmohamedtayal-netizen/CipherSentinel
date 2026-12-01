"""Record the primary Windows display into an MP4 using only local libraries.

The script records the actual pixels shown on the display.  It is intended for
the CipherSentinel live demonstration, where browser interaction is performed
separately through the approved browser automation channel.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import cv2
from PIL import ImageGrab


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Record the primary display to MP4.")
    parser.add_argument("output", type=Path, help="Output .mp4 path")
    parser.add_argument("--seconds", type=float, required=True, help="Capture duration")
    parser.add_argument("--fps", type=float, default=30.0, help="Target frame rate")
    parser.add_argument("--width", type=int, default=640, help="Output frame width")
    parser.add_argument("--height", type=int, default=360, help="Output frame height")
    parser.add_argument("--crop-left", type=int, default=0, help="Pixels to omit from the left")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.seconds <= 0 or args.fps <= 0:
        raise ValueError("--seconds and --fps must both be positive.")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    first_frame = np.array(ImageGrab.grab(all_screens=False))
    source_height, source_width = first_frame.shape[:2]
    crop_width = source_width - args.crop_left
    crop_height = min(source_height, round(crop_width * args.height / args.width))
    if args.crop_left < 0 or crop_width <= 0 or crop_height <= 0:
        raise ValueError("The crop must leave a non-empty recording area.")
    writer = imageio_ffmpeg.write_frames(
        str(args.output),
        (args.width, args.height),
        fps=args.fps,
        codec="libx264",
        pix_fmt_in="rgb24",
        pix_fmt_out="yuv420p",
        macro_block_size=1,
        ffmpeg_log_level="error",
        output_params=["-movflags", "+faststart"],
    )
    writer.send(None)
    interval = 1 / args.fps
    started = time.perf_counter()
    next_frame_at = started
    frames_written = 0

    try:
        while time.perf_counter() - started < args.seconds:
            frame = np.array(ImageGrab.grab(all_screens=False))
            cropped = frame[:crop_height, args.crop_left:source_width]
            resized = cv2.resize(cropped, (args.width, args.height), interpolation=cv2.INTER_AREA)
            writer.send(resized)
            frames_written += 1
            next_frame_at += interval
            delay = next_frame_at - time.perf_counter()
            if delay > 0:
                time.sleep(delay)
    finally:
        writer.close()

    elapsed = time.perf_counter() - started
    print(
        f"Recorded {frames_written} frames in {elapsed:.2f}s at {args.width}x{args.height} "
        f"from a {crop_width}x{crop_height} display crop."
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"Recording failed: {error}", file=sys.stderr)
        raise SystemExit(1)
