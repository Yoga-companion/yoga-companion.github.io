"""Turn the 3DYoga90 skeleton files into one compact JSON-lines file.

3DYoga90 (Kim et al., 2023; annotations CC BY-NC 4.0) ships one parquet file
per clip with MediaPipe Pose *world* landmarks (33 points, metres, origin
between the hips, y down) for every frame. This keeps the 17 body points the
app uses and samples up to FRAMES frames from the END of each clip: a clip
starts in the previous pose, moves, and arrives in the labelled pose in about
its last third (checked by plotting torso and knee angles over time).
(Keeping only the stillest frames of that stretch was tried: no better.)

    python -I tools/extract_3dyoga90.py <3DYoga90.csv> <parquet dir> <out.jsonl>

The data itself stays outside the repository and is deleted after training.
"""
import csv
import json
import math
import os
import sys

import pandas as pd

KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]
FRAMES = 16
HELD = (0.65, 1.0)


def main(meta_path, raw_dir, out_path):
    meta = {}
    with open(meta_path, newline='', encoding='utf-8', errors='replace') as fh:
        for row in csv.DictReader(fh):
            meta[row['sequence_id']] = row
    n_ok = n_missing = n_bad = 0
    with open(out_path, 'w') as out:
        for seq, row in meta.items():
            path = os.path.join(raw_dir, f'{seq}.parquet')
            if not os.path.exists(path):
                n_missing += 1
                continue
            df = pd.read_parquet(path)
            df = df[df['type'] == 'pose'].sort_values(['frame', 'landmark_index'])
            frames = sorted(df['frame'].unique())
            if not frames:
                n_bad += 1
                continue
            arr = df[['x', 'y', 'z']].to_numpy()
            per = {}
            idx = df['frame'].to_numpy()
            lm = df['landmark_index'].to_numpy()
            for f, l, p in zip(idx, lm, arr):
                per.setdefault(int(f), {})[int(l)] = p
            lo = int(len(frames) * HELD[0])
            hi = max(lo + 1, int(math.ceil(len(frames) * HELD[1])))
            mids = frames[lo:hi]
            step = max(1, len(mids) / FRAMES)
            picked = [mids[int(i * step)] for i in range(min(FRAMES, len(mids)))]
            kept = []
            for f in picked:
                pts = per.get(int(f), {})
                if any(i not in pts for i in KEEP):
                    continue
                flat = []
                for i in KEEP:
                    x, y, z = pts[i]
                    if not all(map(math.isfinite, (x, y, z))):
                        break
                    flat += [round(float(x), 4), round(float(y), 4), round(float(z), 4)]
                else:
                    kept.append(flat)
            if not kept:
                n_bad += 1
                continue
            out.write(json.dumps({
                'seq': int(seq), 'cls': row['l3_pose'], 'l1': row['l1_pose'], 'l2': row['l2_pose'],
                'source': row['source_id'], 'video': row['url_id'], 'split': row['split'],
                'frames': kept,
            }) + '\n')
            n_ok += 1
    print(f'{n_ok} clips written, {n_missing} missing, {n_bad} unusable', file=sys.stderr)


if __name__ == '__main__':
    main(*sys.argv[1:4])
