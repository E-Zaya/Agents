#!/usr/bin/env bash
# tools/sim-record.sh with a stand-in xcrun, so the order of work and the refusals are checked without a Mac.
# The real recording is checked on the MacBook (README.ja.md).
set -u
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0
ok() { echo "[PASS] $1"; }
ng() { echo "[FAIL] $1"; fail=1; }

mkdir -p "$tmp/bin"
cat > "$tmp/bin/xcrun" <<'FAKE'
#!/usr/bin/env node
// node, not bash: the script starts the recorder in the background, where a shell cannot trap SIGINT
const fs = require("fs"), { spawnSync } = require("child_process");
const a = process.argv.slice(2);
fs.appendFileSync(process.env.XCRUN_LOG, a.join(" ") + "\n");
if (a.slice(0, 4).join(" ") === "simctl list devices booted") {
  console.log("== Devices ==\n    SNS 17 Pro Max (AAAA-1111) (Booted)");
} else if (a[0] === "simctl" && a[1] === "io" && a[3] === "recordVideo") {
  const out = a[a.length - 1];
  process.on("SIGINT", () => {
    if (process.env.XCRUN_DEAF) return;
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=660x1434:r=60:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", out]);
    process.exit(0);
  });
  process.stderr.write("Recording started\n");
  setInterval(() => {}, 1000);
}
FAKE
chmod +x "$tmp/bin/xcrun"
export XCRUN_LOG="$tmp/xcrun.log"
run() { PATH="$tmp/bin:$PATH" bash tools/sim-record.sh "$@"; }

out="$(run AAAA-1111 "$tmp/a.mp4" --size 886x1920 -- sleep 0.3 2>&1)"; code=$?
[ $code = 0 ] && [ -s "$tmp/a.mp4" ] && ok "records while the command runs and writes the mp4" || ng "records and writes the mp4 (exit $code): $out"
dim="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$tmp/a.mp4" 2>/dev/null)"
[ "$dim" = "886,1920,30/1" ] && ok "scales to --size at 30 fps" || ng "scales to --size at 30 fps (got $dim)"
grep -q "status_bar AAAA-1111 override --time 9:41" "$XCRUN_LOG" && grep -q "status_bar AAAA-1111 clear" "$XCRUN_LOG" && ok "sets the status bar and clears it afterwards" || ng "sets and clears the status bar"
grep -q "shutdown\|boot \|erase\|install" "$XCRUN_LOG" && ng "never boots, shuts down, erases or installs" || ok "never boots, shuts down, erases or installs"
[ ! -e "$tmp/a.raw.mov" ] && ok "removes the raw recording" || ng "removes the raw recording"

run AAAA-1111 "$tmp/b.mp4" -- bash -c 'exit 7' >/dev/null 2>&1; code=$?
[ $code = 7 ] && [ -s "$tmp/b.mp4" ] && ok "a failing command keeps the recording and passes its exit code on" || ng "failing command (exit $code)"

out="$(run BBBB-2222 "$tmp/c.mp4" -- true 2>&1)"; code=$?
[ $code = 2 ] && echo "$out" | grep -q "not booted" && [ ! -e "$tmp/c.mp4" ] && ok "refuses a device that is not booted, without booting it" || ng "refuses a device that is not booted (exit $code)"

run AAAA-1111 "$tmp/d.mov" -- true >/dev/null 2>&1; [ $? = 2 ] && ok "refuses an output that is not .mp4" || ng "refuses an output that is not .mp4"
run AAAA-1111 "$tmp/e.mp4" >/dev/null 2>&1; [ $? = 2 ] && ok "refuses a call with no command" || ng "refuses a call with no command"

start=$(date +%s); run AAAA-1111 "$tmp/f.mp4" --max 1 -- sleep 30 >/dev/null 2>&1; code=$?; took=$(( $(date +%s) - start ))
[ $code = 143 ] && [ $took -lt 15 ] && [ -s "$tmp/f.mp4" ] && ok "--max stops a command that runs too long and keeps the recording" || ng "--max (exit $code, ${took}s)"

start=$(date +%s); out="$(XCRUN_DEAF=1 run AAAA-1111 "$tmp/g.mp4" -- true 2>&1)"; code=$?; took=$(( $(date +%s) - start ))
[ $code = 2 ] && [ $took -lt 30 ] && [ ! -e "$tmp/g.mp4" ] && echo "$out" | grep -q "did not stop on SIGINT" && ok "a recorder that ignores SIGINT is stopped instead of hanging, and no mp4 is claimed" || ng "deaf recorder (exit $code, ${took}s): $out"

# a Mac without ffmpeg: the raw recording stays and the script says how to finish it elsewhere
mkdir -p "$tmp/noff"; for b in bash node dirname mkdir rm sleep grep sed cat seq kill date env printf; do ln -sf "$(command -v $b)" "$tmp/noff/$b"; done
cat > "$tmp/bin/xcrun-noff" <<'FAKE2'
#!/usr/bin/env node
const fs = require("fs"); const a = process.argv.slice(2);
if (a.slice(0, 4).join(" ") === "simctl list devices booted") console.log("    SNS 17 Pro Max (AAAA-1111) (Booted)");
else if (a[3] === "recordVideo") { process.on("SIGINT", () => { fs.copyFileSync(process.env.RAW_SAMPLE, a[a.length - 1]); process.exit(0); }); process.stderr.write("Recording started\n"); setInterval(() => {}, 1000); }
FAKE2
chmod +x "$tmp/bin/xcrun-noff"; cp "$tmp/bin/xcrun-noff" "$tmp/noff/xcrun"
ffmpeg -v error -y -f lavfi -i "testsrc2=s=660x1434:r=24:d=1" -c:v libx264 -pix_fmt yuv420p "$tmp/sample.mov"
out="$(PATH="$tmp/noff" RAW_SAMPLE="$tmp/sample.mov" bash tools/sim-record.sh AAAA-1111 "$tmp/h.mp4" --size 886x1920 -- sleep 0.2 2>&1)"; code=$?
[ $code = 0 ] && [ -s "$tmp/h.raw.mov" ] && [ ! -e "$tmp/h.mp4" ] && echo "$out" | grep -q "sim-record.sh convert $tmp/h.raw.mov $tmp/h.mp4 --size 886x1920" && ok "without ffmpeg it keeps the raw recording and names the convert command" || ng "without ffmpeg (exit $code): $out"

bash tools/sim-record.sh convert "$tmp/h.raw.mov" "$tmp/h.mp4" --size 886x1920 >/dev/null 2>&1; code=$?
dim="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$tmp/h.mp4" 2>/dev/null)"
[ $code = 0 ] && [ "$dim" = "886,1920,30/1" ] && [ -s "$tmp/h.raw.mov" ] && ok "convert turns a raw recording into the sized 30 fps mp4 and leaves the raw file" || ng "convert (exit $code, $dim)"
bash tools/sim-record.sh convert "$tmp/missing.mov" "$tmp/i.mp4" >/dev/null 2>&1; [ $? = 2 ] && ok "convert refuses a missing recording" || ng "convert refuses a missing recording"

out="$(run AAAA-1111 "$tmp/j.mp4" --max 1 -- sleep 30 2>&1)"
echo "$out" | grep -q "Terminated" && ng "--max leaves no stray 'Terminated' line: $out" || ok "--max leaves no stray 'Terminated' line"

exit $fail
