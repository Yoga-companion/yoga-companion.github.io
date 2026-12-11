#!/usr/bin/env python3
"""Train the āsana classifier and measure it honestly.

    python3 tools/train_model.py <features prefix> models/

Reads <prefix>.f32 / <prefix>.json from tools/build_features.mjs.

Evaluation: 5-fold cross-validation grouped by *source* (the YouTube channel
a clip came from), so every test clip shows teachers and rooms the model never
saw in training. Augmented copies are used for training only; tests use the
original frames. Reported:
  - frame accuracy: one frame on its own
  - clip accuracy:  probabilities averaged over a clip's frames (about what the
                    app's few-second vote does)
The exported model is then fit on all the data.
"""
import base64
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
from torch import nn

torch.set_num_threads(8)
import os
HIDDEN = (256, 256)
EPOCHS = 30
FOLDS = 5
ENSEMBLE = int(os.environ.get('ENSEMBLE', '1'))   # networks averaged (different random starts)


def make_net(n_in, n_out):
    layers, prev = [], n_in
    for h in HIDDEN:
        layers += [nn.Linear(prev, h), nn.ReLU(), nn.Dropout(0.25)]
        prev = h
    layers.append(nn.Linear(prev, n_out))
    return nn.Sequential(*layers)


def fit(X, y, n_classes, seed=0):
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    mean = X.mean(0)
    std = X.std(0)
    std[std < 1e-6] = 1.0
    Xt = torch.from_numpy(((X - mean) / std).astype(np.float32))
    yt = torch.from_numpy(y.astype(np.int64))
    counts = np.bincount(y, minlength=n_classes).astype(np.float64)
    cw = 1.0 / np.sqrt(np.maximum(counts, 1))
    cw = cw / cw[counts > 0].mean()
    net = make_net(X.shape[1], n_classes)
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    steps = EPOCHS * int(np.ceil(len(X) / 512))
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)
    loss_fn = nn.CrossEntropyLoss(weight=torch.tensor(cw, dtype=torch.float32), label_smoothing=0.1)
    net.train()
    for _ in range(EPOCHS):
        order = torch.from_numpy(rng.permutation(len(X)))
        for i in range(0, len(X), 512):
            idx = order[i:i + 512]
            opt.zero_grad()
            loss = loss_fn(net(Xt[idx]), yt[idx])
            loss.backward()
            opt.step()
            sched.step()
    net.eval()
    return net, mean, std


def probs(model, X):
    models = model if isinstance(model, list) else [model]
    out = 0
    for net, mean, std in models:
        with torch.no_grad():
            logits = net(torch.from_numpy(((X - mean) / std).astype(np.float32)))
            out = out + torch.softmax(logits, 1).numpy()
    return out / len(models)


def fit_ensemble(X, y, n_classes, seed):
    return [fit(X, y, n_classes, seed=seed * 10 + e) for e in range(ENSEMBLE)]


def group_folds(groups, k, seed=0):
    """Assign whole groups to k folds, balancing the number of rows."""
    sizes = Counter(groups)
    order = sorted(sizes, key=lambda g: -sizes[g])
    rng = np.random.default_rng(seed)
    rng.shuffle(order[:])
    load = [0] * k
    fold_of = {}
    for g in order:
        f = int(np.argmin(load))
        fold_of[g] = f
        load[f] += sizes[g]
    return np.array([fold_of[g] for g in groups])


def evaluate(X, meta):
    y = np.array(meta['label'])
    aug = np.array(meta['aug'])
    seq = np.array(meta['seq'])
    groups = np.array(meta['group'])
    classes = meta['classes']
    C = len(classes)
    fold = group_folds(list(groups), FOLDS)
    P = np.zeros((len(X), C), dtype=np.float32)
    for k in range(FOLDS):
        tr = (fold != k) & (aug <= 1)
        te = (fold == k) & (aug == 0)
        model = fit_ensemble(X[tr], y[tr], C, seed=k)
        P[te] = probs(model, X[te])
        st = (fold == k) & (aug >= 2)
        P[st] = probs(model, X[st])
        print(f'  fold {k + 1}/{FOLDS}: {te.sum()} test frames, '
              f'frame acc {np.mean(P[te].argmax(1) == y[te]):.1%}', file=sys.stderr)
    te = aug == 0
    frame_top1 = float(np.mean(P[te].argmax(1) == y[te]))
    frame_top3 = float(np.mean([y_ in np.argsort(-p)[:3] for p, y_ in zip(P[te], y[te])]))
    # Clip level: average over the clip's frames.
    clip_p, clip_y = defaultdict(list), {}
    for p, s, t in zip(P[te], seq[te], y[te]):
        clip_p[s].append(p)
        clip_y[s] = t
    per = defaultdict(lambda: [0, 0])
    conf = Counter()
    top3 = 0
    clip_probs = {}
    for s, ps in clip_p.items():
        p = np.mean(ps, 0)
        clip_probs[int(s)] = p
        pred, t = int(p.argmax()), clip_y[s]
        per[t][1] += 1
        per[t][0] += pred == t
        top3 += t in np.argsort(-p)[:3]
        if pred != t:
            conf[(classes[t], classes[pred])] += 1
    n_clips = len(clip_p)
    clip_top1 = sum(c for c, _ in per.values()) / n_clips
    # Stress tests (never trained on): clip accuracy under each condition.
    stress = {}
    for code, name in ((2, 'camera tilted 15–25°'), (3, 'heavy tracking jitter (3 cm)'), (4, 'one limb badly mis-tracked'),
                       (5, 'turned to face the camera, depth flattened')):
        m = aug == code
        if not m.any():
            continue
        cp, cy = defaultdict(list), {}
        for p, s, t in zip(P[m], seq[m], y[m]):
            cp[s].append(p)
            cy[s] = t
        stress[name] = {
            'frameTop1': float(np.mean(P[m].argmax(1) == y[m])),
            'clipTop1': float(np.mean([np.mean(v, 0).argmax() == cy[s] for s, v in cp.items()])),
        }
    # By the side the camera saw the teacher from (build_features.mjs, viewAngle):
    # facing the camera is the hard case, depth being what MediaPipe judges worst.
    by_view = {}
    if 'view' in meta:
        view = np.array(meta['view'])
        clip_view = {s: v for s, v in zip(seq[te], view[te])}
        for name, lo, hi in (('facing the camera (<30°)', 0, 30), ('angled (30–60°)', 30, 60), ('side-on (>60°)', 60, 91)):
            ss = [s for s in clip_p if lo <= clip_view[s] < hi]
            if ss:
                by_view[name] = {'clips': len(ss), 'clipTop1': float(np.mean([np.mean(clip_p[s], 0).argmax() == clip_y[s] for s in ss]))}
    report = {
        'byView': by_view,
        'stress': stress,
        'protocol': f'{FOLDS}-fold CV grouped by source channel (unseen teachers/rooms); augmented copies train-only',
        'frames': int(te.sum()), 'clips': n_clips, 'classes': C,
        'frameTop1': frame_top1, 'frameTop3': frame_top3,
        'clipTop1': clip_top1, 'clipTop3': top3 / n_clips,
        'clipMacroTop1': float(np.mean([c / n for c, n in per.values()])),
        'perClass': {classes[t]: {'acc': c / n, 'clips': n} for t, (c, n) in sorted(per.items())},
        'confusions': [[a, b, c] for (a, b), c in conf.most_common(40)],
    }
    return report, P, clip_probs


def cross_view(X, meta):
    """A pose learned from one side, recognised from the other: train only on
    clips filmed side-on or angled (>=30°, see tools/frames.mjs), test on real
    clips of teachers facing the camera (<30°) — and the other way round —
    still grouped by source, so test teachers are unseen too. Only classes
    with at least 5 clips each way count."""
    y = np.array(meta['label']); aug = np.array(meta['aug']); seq = np.array(meta['seq'])
    view = np.array(meta['view']); groups = np.array(meta['group'])
    front_clip = view < 30
    clips_by = defaultdict(lambda: [set(), set()])
    for s_, t, f in zip(seq[aug == 0], y[aug == 0], front_clip[aug == 0]):
        clips_by[t][int(f)].add(s_)
    ok = np.array([len(clips_by[t][0]) >= 5 and len(clips_by[t][1]) >= 5 for t in y])
    fold = group_folds(list(groups), FOLDS)
    out, clip_probs = {}, {}
    for name, train_front in (('learned side-on, tested facing the camera', False), ('learned facing the camera, tested side-on', True)):
        hits = []
        for k in range(FOLDS):
            tr = (fold != k) & (aug <= 1) & (front_clip == train_front)
            te = (fold == k) & (aug == 0) & (front_clip != train_front) & ok
            if not te.any():
                continue
            model = fit_ensemble(X[tr], y[tr], len(meta['classes']), seed=k)
            P = probs(model, X[te])
            cp, cy = defaultdict(list), {}
            for p_, s_, t in zip(P, seq[te], y[te]):
                cp[s_].append(p_); cy[s_] = t
            hits += [np.mean(v, 0).argmax() == cy[s_] for s_, v in cp.items()]
            if not train_front:
                clip_probs.update({int(s_): np.mean(v, 0) for s_, v in cp.items()})
        out[name] = {'clips': len(hits), 'clipTop1': float(np.mean(hits)),
                     'classes': int(len({t for t in y[ok]}))}
        print(f'  {name}: {np.mean(hits):.1%} of {len(hits)} clips', file=sys.stderr)
    return out, clip_probs


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()


def export(X, meta, path, report):
    keep = np.array(meta['aug']) <= 1
    X, y = X[keep], np.array(meta['label'])[keep]
    net, mean, std = fit(X, y, len(meta['classes']), seed=99)
    linears = [m for m in net if isinstance(m, nn.Linear)]
    layers = [{'rows': L.out_features, 'cols': L.in_features,
               'w': b64(L.weight.detach().numpy()), 'b': b64(L.bias.detach().numpy())} for L in linears]
    model = {
        'classes': meta['classes'],
        'mean': [round(float(v), 6) for v in mean],
        'std': [round(float(v), 6) for v in std],
        'layers': layers,
        'meta': {
            'data': '3DYoga90 (Kim et al., 2023), annotations CC BY-NC 4.0',
            'hidden': list(HIDDEN), 'clipTop1': report['clipTop1'], 'frameTop1': report['frameTop1'],
        },
    }
    Path(path).write_text(json.dumps(model, separators=(',', ':')))
    print(f'wrote {path} ({Path(path).stat().st_size // 1024} KB)', file=sys.stderr)


def main():
    prefix, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    meta = json.loads(Path(prefix + '.json').read_text())
    X = np.fromfile(prefix + '.f32', dtype='<f4').reshape(-1, meta['nFeatures']).astype(np.float32)
    print(f'{len(X)} rows, {len(meta["classes"])} classes', file=sys.stderr)
    report, P, clip_probs = evaluate(X, meta)
    if '--cross-view' in sys.argv:
        report['crossView'], _ = cross_view(X, meta)
    print(json.dumps({k: v for k, v in report.items() if k not in ('perClass', 'confusions')}, indent=1))
    weakest = sorted(report['perClass'].items(), key=lambda kv: kv[1]['acc'])[:15]
    print('weakest:', ', '.join(f"{k} {v['acc']:.0%}/{v['clips']}" for k, v in weakest))
    print('confusions:', ', '.join(f'{a}→{b}×{c}' for a, b, c in report['confusions'][:15]))
    (out / 'eval.json').write_text(json.dumps(report, indent=1))
    # Held-out probabilities per clip (each from the fold that never saw its
    # teacher), for measuring the whole guided-mode decision in calibrate.mjs.
    if '--oof' in sys.argv:
        path = Path(sys.argv[sys.argv.index('--oof') + 1])
        path.write_text(json.dumps({'classes': meta['classes'],
                                    'clips': {str(k): [round(float(x), 4) for x in v] for k, v in clip_probs.items()}}))
    if '--no-export' not in sys.argv:
        export(X, meta, out / 'asana_mlp.json', report)


if __name__ == '__main__':
    main()
