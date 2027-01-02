#!/usr/bin/env bash
# Tests for templates/video/scripts/beat-*: the music hits the beats of the edit, and a film that is off is caught.
# Needs python3 with numpy and scipy, and ffmpeg. No browser: the picture is drawn here as grey frames.
# Run: bash tests/beat-video.Tests.sh
set -u
here="$(cd "$(dirname "$0")/.." && pwd)/templates/video"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
python3 -c 'import numpy, scipy' 2>/dev/null && command -v ffmpeg >/dev/null || { echo "SKIP: needs numpy, scipy and ffmpeg"; exit 0; }
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "[PASS] $1"; else fail=$((fail+1)); echo "[FAIL] $1 (wanted $2, got $3)"; fi; }
edit="$here/edits/beat.json"

python3 "$here/scripts/beat-music.py" "$edit" "$tmp/a.wav" >/dev/null; check "writes the music" 0 $?
# a picture that changes on every hit, and one that changes 3 frames late
python3 - "$edit" "$tmp" <<'PY'
import json, sys
import numpy as np
e = json.load(open(sys.argv[1])); beat, hits = 0, []
for s in e['scenes']: hits += [round((beat + h)*60/e['bpm']*30) for h in s['hits']]; beat += s['bars']*4
n = round(beat*60/e['bpm']*30)
for name, late in (('on', 0), ('off', 3)):
    v = np.zeros((n, 160, 90), np.uint8)
    for i, f in enumerate(hits): v[f+late:] = 60 + 90*(i % 2)
    open(f'{sys.argv[2]}/{name}.raw', 'wb').write(v.tobytes())
PY
film() { ffmpeg -v error -y -f rawvideo -pix_fmt gray -s 90x160 -r 30 -i "$tmp/$1.raw" -i "$tmp/a.wav" -af "adelay=$2:all=1" -pix_fmt yuv420p -shortest "$tmp/$3.mp4"; }
ear() { python3 "$here/scripts/beat-ear.py" sync "$tmp/$1.mp4" "$edit" >/dev/null; echo $?; }
film on 0 good; check "sound and picture on the beat pass" 0 "$(ear good)"
film on 80 late; check "sound 80 ms late is caught" 1 "$(ear late)"
film off 0 slow; check "picture 3 frames late is caught" 1 "$(ear slow)"

sed 's/"sound": "air"/"sound": "jazz"/' "$edit" > "$tmp/role.json"
python3 "$here/scripts/beat-music.py" "$tmp/role.json" "$tmp/b.wav" 2>/dev/null; check "an unknown sound is refused" 1 $?
sed 's/"hits": \[0, 2\]/"hits": [0, 4]/' "$edit" > "$tmp/out.json"
node "$here/scripts/beat-build.mjs" "$tmp/out.json" "$tmp/x.mp4" 2>/dev/null; check "a hit outside its scene is refused" 1 $?
bpm="$(python3 "$here/scripts/beat-ear.py" find "$tmp/a.wav" | sed 's/bpm \([0-9]*\).*/\1/')"; check "reads the tempo of a song" 112 "$bpm"

echo "pass=$pass fail=$fail"; [ "$fail" = 0 ]
