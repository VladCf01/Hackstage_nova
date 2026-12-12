#!/usr/bin/env python3
"""Face-tracked 9:16 reframe for multi-cam footage (podcasts, interviews).

plan(video, start, end) splits the moment into camera shots and decides per shot:
  - "crop" centred on the dominant face (close-ups, or a wide shot where everyone fits in 9:16)
  - "blur" (full frame over blurred copy) when nobody is found or faces are too far apart

filter(plan, ass_path) returns an ffmpeg filter_complex string that applies it.

CLI (debug): python3 reframe.py <video> <start> <end>
"""
import sys
from pathlib import Path

import cv2
import numpy as np

W, H = 720, 1280
MODEL = Path(__file__).parent / "models" / "face_detection_yunet_2023mar.onnx"
FPS = 5            # face-detection samples per second (cut detection runs on every frame)
CUT = 0.30         # histogram distance that counts as a camera cut
PAN = 0.08         # face travel (fraction of width) inside a close-up before the crop follows (deadband)


def _hist(img):
    hsv = cv2.cvtColor(cv2.resize(img, (160, 90)), cv2.COLOR_BGR2HSV)
    h = cv2.calcHist([hsv], [0, 1], None, [32, 32], [0, 180, 0, 256])
    return cv2.normalize(h, h).flatten()


def plan(video, start, end, on_progress=None):
    """on_progress(fraction) is called about every 5 s of video (for long ingests)."""
    cap = cv2.VideoCapture(str(video))
    fw, fh = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 25
    det = cv2.FaceDetectorYN.create(str(MODEL), "", (640, int(640 * fh / fw)), 0.6)
    sx = fw / 640
    cap.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    step = max(1, round(src_fps / FPS))
    samples, i, prev = [], 0, None
    last_report = start
    while True:
        ok = cap.grab()
        if not ok:
            break
        t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if t > end:
            break
        if on_progress and t - last_report >= 5:
            last_report = t
            on_progress(min(1.0, (t - start) / max(end - start, 1e-6)))
        _, img = cap.retrieve()
        hist = _hist(img)              # every frame, so cuts land on the exact frame
        cut = prev is not None and cv2.compareHist(prev, hist, cv2.HISTCMP_BHATTACHARYYA) > CUT
        prev = hist
        if cut:
            i = 0
        if i % step == 0:
            _, faces = det.detect(cv2.resize(img, det.getInputSize()))
            fl = [] if faces is None else [((f[0] + f[2] / 2) * sx / fw, f[2] * sx / fw) for f in faces]
            samples.append((t - start, cut, fl))
        i += 1
    cap.release()

    # group samples into shots
    # every detected camera cut opens a shot; movement inside a shot is handled by pan mode
    shots = []
    for t, cut, fl in samples:
        if not shots or cut:
            shots.append({"t0": t, "faces": [], "ts": []})
        shots[-1]["faces"].append(fl)
        shots[-1]["ts"].append(t)
    crop_frac = (W / H * fh) / fw          # fraction of source width visible in 9:16 crop
    out = []
    for k, s in enumerate(shots):
        t0 = 0.0 if k == 0 else s["t0"]
        t1 = shots[k + 1]["t0"] if k + 1 < len(shots) else end - start
        frames = [f for f in s["faces"] if f]
        if len(frames) < max(1, len(s["faces"]) // 3):
            out.append({"t0": t0, "t1": t1, "mode": "blur"})
            continue
        # dominant face per frame = widest; close-up if it is big
        dom = [max(f, key=lambda x: x[1]) for f in frames]
        cx = float(np.median([d[0] for d in dom]))
        size = float(np.median([d[1] for d in dom]))
        xs = [x for f in frames for x, w in f if w > size * 0.5]
        spread = (max(xs) - min(xs)) if xs else 0
        if size > 0.09:
            # close-up: if the face travels (leans, laughs, turns) follow it with a smooth pan
            track = [(t, max(f, key=lambda x: x[1])[0]) for t, f in zip(s["ts"], s["faces"]) if f]
            xs_s = [float(np.median([c for _, c in track[max(0, j - 2):j + 3]])) for j in range(len(track))]
            # deadband: hold the frame still until the face really moves (no drifting on a calm talking head)
            hold, keys = xs_s[0], [[round(t0, 2), round(xs_s[0], 3)]]
            for (t, _), c in zip(track, xs_s):
                if abs(c - hold) > PAN and t - keys[-1][0] >= 0.5:
                    keys.append([round(t, 2), round(hold, 3)])          # stay until here...
                    hold = c
                    keys.append([round(min(t + 0.5, t1), 2), round(c, 3)])  # ...then glide 0.5 s to the new spot
            if len(keys) > 1:
                keys.append([round(t1, 2), keys[-1][1]])
                out.append({"t0": t0, "t1": t1, "mode": "pan", "keys": keys})
            else:
                out.append({"t0": t0, "t1": t1, "mode": "crop", "cx": round(cx, 3)})
        elif spread < crop_frac * 0.7:
            cx = (max(xs) + min(xs)) / 2       # wide shot but everyone fits: centre the group
            out.append({"t0": t0, "t1": t1, "mode": "crop", "cx": round(cx, 3)})
        else:
            out.append({"t0": t0, "t1": t1, "mode": "blur"})
    # merge neighbours with identical decisions
    merged = []
    for s in out:
        p = merged[-1] if merged else None
        same = p and p["mode"] == s["mode"] and (s["mode"] == "blur" or
                                                  (s["mode"] == "crop" and abs(p["cx"] - s["cx"]) < 0.03))
        if same:
            p["t1"] = s["t1"]
        else:
            merged.append(dict(s))
    return {"src": [fw, fh], "cuts": [round(sh["t0"], 2) for sh in shots[1:]], "shots": merged}


def filter(p, ass_path):
    fw, fh = p["src"]
    sw = round(fw * H / fh / 2) * 2                    # scaled width at 1280 high
    def x_of(cx):
        return int(min(max(cx * sw - W / 2, 0), sw - W))
    crops = [s for s in p["shots"] if s["mode"] == "crop"]
    default = x_of(crops[0]["cx"]) if crops else (sw - W) // 2
    expr = str(default)
    for s in reversed(p["shots"]):
        if s["mode"] == "crop":
            expr = f"if(gte(t,{s['t0']:.3f})*lt(t,{s['t1']:.3f}),{x_of(s['cx'])},{expr})"
        elif s["mode"] == "pan":       # piecewise-linear between keyframes
            for (a, ca), (b, cb) in reversed(list(zip(s["keys"], s["keys"][1:]))):
                if b > a:
                    xa, xb = x_of(ca), x_of(cb)
                    expr = f"if(gte(t,{a:.3f})*lt(t,{b:.3f}),{xa}+({xb - xa})*(t-{a:.3f})/{b - a:.3f},{expr})"
    blurs = [s for s in p["shots"] if s["mode"] == "blur"]
    track = f"scale={sw}:{H},crop={W}:{H}:x='{expr}':y=0"
    if not blurs:
        return f"[0:v]{track},ass={ass_path}[v]"
    enable = "+".join(f"gte(t,{s['t0']:.3f})*lt(t,{s['t1']:.3f})" for s in blurs)   # half-open: cut frame belongs to the next shot
    return (f"[0:v]split=3[a][b][c];[a]{track}[tr];"
            f"[b]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=20:2[bg];"
            f"[c]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[bl];"
            f"[tr][bl]overlay=0:0:enable='{enable}',ass={ass_path}[v]")


if __name__ == "__main__":
    import json
    print(json.dumps(plan(sys.argv[1], float(sys.argv[2]), float(sys.argv[3])), indent=1))
