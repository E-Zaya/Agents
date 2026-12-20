#!/usr/bin/env bash
# Record the screen of a booted iOS Simulator while a command drives the app, and hand back an mp4.
# For videos that show the real app (rules/content.md 3.1, kind B) and for App Store previews.
#
#   tools/sim-record.sh <udid> <out.mp4> [--size 886x1920] [--max 120] [--keep-status-bar] -- <command> [args…]
#
#   <command> is whatever moves the app: an XCUITest (`xcodebuild test-without-building … -only-testing:…`),
#   `xcrun simctl launch <udid> <bundle id> -someDebugArgument`, or a script. Recording starts before it and
#   stops when it ends.
#   --size   scale the result (886x1920 is the app preview size for the large iPhones); default: the device's pixels
#   --max    stop the command after this many seconds (default 120)
#
#   tools/sim-record.sh convert <raw.mov> <out.mp4> [--size 886x1920]
#
#   The second half on its own: turn a raw recording into the mp4 (30 fps, H.264, no sound). For a Mac without
#   ffmpeg: record there, which leaves <out>.raw.mov, and convert where ffmpeg is (the cloud has it).
#
# What it does not do, on purpose:
# - It does not boot or shut down a Simulator. The Mac runs two at most (rules/app-flow.md 6章), so the caller
#   picks a device that is already booted, or boots one after looking at `xcrun simctl list devices booted`.
# - It does not build, install, push or upload anything.
#
# The status bar is set to 9:41, full battery and full signal while recording and cleared afterwards.
# Exit code: the command's own exit code, or 2 when the recording could not be made. macOS with Xcode only.
set -u

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

# raw recording -> mp4. The Simulator records at a changing frame rate (about 20 to 24 fps on the MacBook), so fix it at 30.
convert() {
  local raw="$1" out="$2" size="$3" vf="fps=30"
  [ -n "$size" ] && vf="$vf,scale=${size%x*}:${size#*x}:flags=lanczos"
  ffmpeg -v error -y -i "$raw" -an -vf "$vf" -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags +faststart "$out"
}
check_size() { case "$1" in ''|*[!0-9x]*|x*|*x) return 1 ;; *x*) return 0 ;; *) return 1 ;; esac; }

if [ "${1:-}" = "convert" ]; then
  shift; [ $# -ge 2 ] || usage
  raw="$1"; out="$2"; shift 2; size=""
  while [ $# -gt 0 ]; do case "$1" in --size) size="${2:-}"; shift 2 ;; *) echo "unknown option: $1" >&2; usage ;; esac; done
  [ -s "$raw" ] || { echo "no recording at $raw" >&2; exit 2; }
  case "$out" in *.mp4) ;; *) echo "the output must end in .mp4" >&2; exit 2 ;; esac
  if [ -n "$size" ]; then check_size "$size" || { echo "--size needs WIDTHxHEIGHT" >&2; exit 2; }; fi
  command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg not found" >&2; exit 2; }
  mkdir -p "$(dirname "$out")"
  convert "$raw" "$out" "$size" || { echo "ffmpeg could not write $out" >&2; exit 2; }
  echo "$out"; exit 0
fi

[ $# -ge 2 ] || usage
udid="$1"; out="$2"; shift 2
size=""; max=120; keep_bar=0
while [ $# -gt 0 ]; do
  case "$1" in
    --size) size="${2:-}"; shift 2 ;;
    --max) max="${2:-}"; shift 2 ;;
    --keep-status-bar) keep_bar=1; shift ;;
    --) shift; break ;;
    *) echo "unknown option: $1" >&2; usage ;;
  esac
done
[ $# -ge 1 ] || { echo "no command after --" >&2; usage; }
case "$max" in ''|*[!0-9]*) echo "--max needs a number of seconds" >&2; exit 2 ;; esac
if [ -n "$size" ]; then check_size "$size" || { echo "--size needs WIDTHxHEIGHT" >&2; exit 2; }; fi
case "$out" in *.mp4) ;; *) echo "the output must end in .mp4" >&2; exit 2 ;; esac

command -v xcrun >/dev/null 2>&1 || { echo "xcrun not found: this runs on a Mac with Xcode" >&2; exit 2; }
booted="$(xcrun simctl list devices booted 2>/dev/null)"
printf '%s\n' "$booted" | grep -q "$udid" || {
  echo "device $udid is not booted. Booted now:" >&2; printf '%s\n' "$booted" | grep -i booted >&2
  echo "Boot it yourself if fewer than two are running (app-flow.md 6章); this script does not boot devices." >&2
  exit 2
}

mkdir -p "$(dirname "$out")"
raw="${out%.mp4}.raw.mov"
rm -f "$raw"
rec_pid=""; bar_set=0
# recordVideo finishes the file on SIGINT. If it has not ended 10 s later it gets SIGTERM, so the script never hangs.
stop_recording() {
  [ -n "$rec_pid" ] || return 0
  kill -INT "$rec_pid" 2>/dev/null
  for _ in $(seq 40); do kill -0 "$rec_pid" 2>/dev/null || break; sleep 0.25; done
  if kill -0 "$rec_pid" 2>/dev/null; then echo "the recorder did not stop on SIGINT; sent SIGTERM (the file may be cut short)" >&2; kill -TERM "$rec_pid" 2>/dev/null; fi
  wait "$rec_pid" 2>/dev/null; rec_pid=""
}
cleanup() {
  stop_recording
  if [ "$bar_set" = 1 ]; then xcrun simctl status_bar "$udid" clear >/dev/null 2>&1; fi
}
trap cleanup EXIT

if [ "$keep_bar" = 0 ]; then
  xcrun simctl status_bar "$udid" override --time "9:41" --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4 >/dev/null 2>&1 && bar_set=1
fi

xcrun simctl io "$udid" recordVideo --codec h264 --force "$raw" >/dev/null 2>"${raw}.log" &
rec_pid=$!
# recordVideo says "Recording started" on stderr once the first frame is in
for _ in $(seq 20); do
  grep -q "Recording started" "${raw}.log" 2>/dev/null && break
  kill -0 "$rec_pid" 2>/dev/null || break
  sleep 0.25
done
kill -0 "$rec_pid" 2>/dev/null || { echo "the recording did not start:" >&2; cat "${raw}.log" >&2; rec_pid=""; exit 2; }

"$@" &
cmd_pid=$!
# the timer's own sleep is stopped with it; left running it would hold the caller's pipe open until --max is over
( trap 'kill "$nap" 2>/dev/null; exit 0' TERM; sleep "$max" & nap=$!; wait "$nap" && kill -TERM "$cmd_pid" 2>/dev/null ) >/dev/null 2>&1 &
timer_pid=$!
{ wait "$cmd_pid"; code=$?; } 2>/dev/null   # without the redirect bash prints "Terminated: 15" when --max stops it
kill -TERM "$timer_pid" 2>/dev/null; wait "$timer_pid" 2>/dev/null
[ "$code" = 143 ] && echo "the command was stopped after ${max}s (--max)" >&2

stop_recording
[ -s "$raw" ] || { echo "the recording is empty:" >&2; cat "${raw}.log" >&2; exit 2; }
rm -f "${raw}.log"

if command -v ffmpeg >/dev/null 2>&1; then
  convert "$raw" "$out" "$size" || { echo "ffmpeg could not write $out; the raw recording is $raw" >&2; exit 2; }
  rm -f "$raw"
  echo "$out"
else
  echo "ffmpeg not found: left the raw recording at $raw. Where ffmpeg is: tools/sim-record.sh convert $raw $out${size:+ --size $size}" >&2
  echo "$raw"
fi
[ "$code" = 0 ] || echo "the command exited with $code: look at the recording before using it" >&2
exit "$code"
