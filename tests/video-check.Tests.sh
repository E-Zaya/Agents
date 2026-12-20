#!/usr/bin/env bash
# Regression test for tools/video-check.mjs.
# Each bad case renders a short clip that breaks exactly one rule and expects the matching [FAIL] or [WARN]
# line; the pass cases make sure a correct clip is not stopped. Needs node, bash and ffmpeg / ffprobe.
# Where ffmpeg is missing the cases are reported as [SKIP] (not as a pass) and only that behaviour is tested.
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
check="$repo_root/tools/video-check.mjs"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail=0

run() { # run <expect exit> <label> <text the output must contain, or ''> <args...>
  local expect="$1" label="$2" want="$3" out got
  shift 3
  out="$(node "$check" "$@" 2>&1)"; got=$?
  if [ "$got" = "$expect" ] && { [ -z "$want" ] || printf '%s' "$out" | grep -qF -- "$want"; }; then
    echo "[PASS] $label (exit $got)"
  else
    echo "[FAIL] $label: expected exit $expect containing '$want', got $got. output: $out"
    fail=1
  fi
}
lacks() { # lacks <label> <text the output must NOT contain> <args...>
  local label="$1" bad="$2" out
  shift 2
  out="$(node "$check" "$@" 2>&1)"
  if printf '%s' "$out" | grep -qF -- "$bad"; then echo "[FAIL] $label: output contains '$bad': $out"; fail=1; else echo "[PASS] $label"; fi
}

run 2 'no file prints usage' 'usage:'
run 2 'an unknown mode is refused' '--as must be short or preview' x.mp4 --as reel

if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo '[SKIP] ffmpeg is not installed: the video cases did not run (未検証)'
  PATH=/nonexistent run 2 'without ffmpeg the tool says 未検証 and does not pass' '未検証' x.mp4
  exit "$fail"
fi

# clip <name> <size> <fps> <seconds> <video filter after the moving picture, or ''> <audio filter, or 'none'> [extra encoder args...]
# The picture: a ground, a dark bar (the words) and a block that swings and returns, so first frame = last frame.
clip() {
  local name="$1" size="$2" fps="$3" d="$4" vf="${5:-}" af="${6:-volume=6dB}"
  shift 6 2>/dev/null || shift $#
  local w="${size%x*}" h="${size#*x}" audio=() amap=()
  if [ "$af" != none ]; then
    audio=(-f lavfi -i "sine=frequency=330:sample_rate=48000:duration=$d")
    amap=(-map '[a]' -c:a aac -b:a 128k)
    af=";[2:a]${af},aformat=channel_layouts=stereo[a]"
  else af=''; fi
  ffmpeg -v error -y -f lavfi -i "color=c=0xD5DCCF:s=${size}:r=${fps}:d=${d}" -f lavfi -i "color=c=0x1f4fbf:s=$((w / 4))x$((h / 10)):r=${fps}:d=${d}" "${audio[@]}" \
    -filter_complex "[0:v]drawbox=x=iw/5:y=ih/4:w=iw/2:h=ih/16:color=0x22262e:t=fill[bg];[bg][1:v]overlay=x='W/3+W/6*sin(2*PI*t/${d})':y=H*0.42${vf:+,$vf}[v]${af}" \
    -map '[v]' "${amap[@]}" -c:v libx264 -preset ultrafast -pix_fmt yuv420p "$@" -t "$d" "$work/$name.mp4" || echo "[FAIL] could not render fixture $name"
  printf '%s' "$work/$name.mp4"
}
out=(--out "$work/out")

echo '--- pass'
good="$(clip good 1080x1920 30 4 '' 'volume=6dB')"
run 0 'a correct short passes' 'RESULT fail=0 warn=0' "$good" "${out[@]}"
[ -s "$work/out/good-sheet.png" ] && echo '[PASS] the contact sheet is written' || { echo '[FAIL] no contact sheet'; fail=1; }
run 0 'a video without an audio track passes as a short' 'RESULT fail=0 warn=0' "$(clip mute 1080x1920 30 4 '' none)" "${out[@]}"

echo '--- size, rate, format'
run 1 'a 720x1280 render is stopped' 'size 720x1280, want 1080x1920' "$(clip small 720x1280 30 3 '' none)" "${out[@]}"
run 0 '--size accepts another size on purpose' 'RESULT fail=0' "$work/small.mp4" --size 720x1280 "${out[@]}"
run 1 '24 fps is stopped' '24.00 fps, want 30' "$(clip fps24 1080x1920 24 3 '' none)" "${out[@]}"
run 1 'yuv444p is stopped' 'pixel format yuv444p' "$(clip p444 1080x1920 30 3 '' none -pix_fmt yuv444p)" "${out[@]}"
run 2 'a file that is not a video is reported as 未検証, not passed' '未検証' "$check" "${out[@]}"

echo '--- first and last frame'
run 1 'a black first second is stopped' 'the first frame is black' "$(clip blackin 1080x1920 30 4 "drawbox=c=black:t=fill:enable='lt(t,1)'" none)" "${out[@]}"
run 1 'a black ending is stopped' 'the last frame is black' "$(clip blackout 1080x1920 30 4 "drawbox=c=black:t=fill:enable='gt(t,3)'" none)" "${out[@]}"
run 1 'an empty first frame (ground only) is stopped' 'the first frame is one flat colour' "$(clip flatin 1080x1920 30 4 "drawbox=c=0xD5DCCF:t=fill:enable='lt(t,0.5)'" none)" "${out[@]}"
run 0 'an ending on another ground warns that the loop jumps' 'the last frame differs from the first' "$(clip jump 1080x1920 30 4 "drawbox=c=0x1f4fbf:t=fill:w=iw:h=ih/2:enable='gt(t,3.5)'" none)" "${out[@]}"

echo '--- black and frozen stretches'
run 0 'black frames in the middle warn' 'black frames 2.00s' "$(clip blackmid 1080x1920 30 4 "drawbox=c=black:t=fill:enable='between(t,2,2.5)'" none)" "${out[@]}"
freeze="$(clip freeze 1080x1920 30 8 "drawbox=c=0xD5DCCF:t=fill:y=ih*0.4:h=ih*0.2:enable='between(t,2,5)'" none)"
run 0 'three seconds with nothing moving warn' 'nothing moves 2.' "$freeze" "${out[@]}"
lacks 'a still closing card of 1.5 s is not reported' 'nothing moves' "$(clip endrest 1080x1920 30 5 "drawbox=c=0xD5DCCF:t=fill:y=ih*0.4:h=ih*0.2:enable='gt(t,2.5)'" none)" "${out[@]}"

echo '--- sound'
run 1 'a clipping track is stopped' 'true peak' "$(clip loud 1080x1920 30 3 '' 'volume=30dB')" "${out[@]}"
run 0 'a very quiet track warns' 'aim for −16' "$(clip quiet 1080x1920 30 3 '' 'volume=-12dB')" "${out[@]}"
silent="$(clip silent 1080x1920 30 3 '' 'volume=0')"
run 0 'a silent audio track warns that the sound was lost' 'the audio track is silent' "$silent" "${out[@]}"
lacks '--silent accepts a silent track' 'the audio track is silent' "$silent" --silent "${out[@]}"

echo '--- app preview'
run 0 'an 886x1920 preview of 16 s with stereo AAC passes' 'RESULT fail=0 warn=0' "$(clip pv 886x1920 30 16 '' 'volume=6dB')" --as preview "${out[@]}"
run 1 'a 10 s preview is stopped' 'an app preview is 15〜30 s' "$(clip pvshort 886x1920 30 10 '' 'volume=6dB')" --as preview "${out[@]}"
run 1 'a 1080x1920 file is not a preview size' 'size 1080x1920, want 886x1920 or 1920x886' "$good" --as preview "${out[@]}"
run 0 'a preview with no audio track warns' 'no audio track: the specification asks for stereo AAC' "$(clip pvmute 886x1920 30 16 '' none)" --as preview "${out[@]}"

exit "$fail"
