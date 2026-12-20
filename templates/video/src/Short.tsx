import React from 'react';
import {AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {accel, approach, at, live, mix, safeArea, settle} from './kit';

// One short vertical video described by data (edits/*.json). What it does on its own, so that every film
// starts from the directing rules in rules/content.md 3.7:
// - frame 0 already shows the first screen and is already moving
// - a line arrives fast and settles long, and keeps a slow push while it is read (no still hold)
// - a screen leaves by accelerating as the next one arrives; no cross-fade, no empty frame between screens
// - one mark (a bar in the accent colour) is carried across every join and returns to its first place at the
//   end, so the last frame meets the first when the video loops
// Colours and fonts are not chosen here: they come from the app's tokens through the edit file.

export type Line = {text: string; size?: number; weight?: number; color?: 'ink' | 'accent' | 'soft'};
export type Screen = {
  dur: number; // seconds on screen (content.md 3.3: 0.8 s to 7 s, long enough to read)
  lines: Line[]; // at most 3 lines; each fits the safe width
  // Where the carried bar sits, as fractions of the safe area. Keep it in one lane clear of the text (below
  // the lines): a bar that travels through the words reads as a mistake. Without it the bar stays where it was.
  mark?: {x: number; y: number; w: number};
};
export type Edit = {
  fps: number;
  width: number;
  height: number;
  tokens: {ground: string; ink: string; soft: string; accent: string; font: string};
  fonts?: {family: string; file: string; weight?: number}[]; // files under public/, e.g. fonts/Nunito-800.woff2
  sound?: 'none' | 'ticks';
  screens: Screen[];
};

const ENTER = 18; // frames a line takes to arrive
const STEP = 4; // frames between lines of one screen
const LEAVE = 7; // frames a screen takes to leave
const EARLY = 3; // a screen is already this many frames into its arrival on its first frame: no empty frame at a join
const DEFAULT_MARK = {x: 0.41, y: 0.7, w: 0.18};

export const starts = (edit: Edit) => {
  const out: number[] = [];
  let f = 0;
  for (const s of edit.screens) { out.push(f); f += Math.round(s.dur * edit.fps); }
  return {starts: out, total: f};
};

export const Short: React.FC<Edit> = (edit) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const safe = safeArea(width, height);
  const k = width / 1080;
  const {starts: st, total} = starts(edit);
  const colors = {ink: edit.tokens.ink, accent: edit.tokens.accent, soft: edit.tokens.soft};

  // the carried mark: glides to each screen's place, and back to the first place over the last screen
  const markOf = (i: number): {x: number; y: number; w: number} => edit.screens[i].mark ?? (i > 0 ? markOf(i - 1) : DEFAULT_MARK);
  let cur = edit.screens.length - 1;
  for (let i = 0; i < st.length; i++) if (frame >= st[i]) cur = i;
  const prev = Math.max(0, cur - 1);
  const isLast = cur === edit.screens.length - 1 && edit.screens.length > 1;
  const from = cur === 0 ? markOf(0) : markOf(prev);
  const to = isLast ? markOf(0) : markOf(cur);
  const mp = cur === 0 ? 1 : settle(at(frame, st[cur], isLast ? Math.min(30, total - st[cur]) : 20));
  const mark = {x: mix(mp, from.x, to.x), y: mix(mp, from.y, to.y), w: mix(mp, from.w, to.w)};

  return (
    <AbsoluteFill style={{backgroundColor: edit.tokens.ground, fontFamily: edit.tokens.font}}>
      {(edit.fonts ?? []).length > 0 && (
        <style>{(edit.fonts ?? []).map((f) => `@font-face{font-family:'${f.family}';src:url(${staticFile(f.file)});font-weight:${f.weight ?? 400};font-display:block;}`).join('')}</style>
      )}
      {edit.screens.map((s, i) => {
        const start = st[i];
        const end = i + 1 < st.length ? st[i + 1] : total;
        if (frame < start || frame >= end) return null;
        const out = i + 1 < st.length ? accel(at(frame, end - LEAVE, LEAVE)) : 0;
        return (
          <div key={i} style={{position: 'absolute', left: safe.left, top: safe.top, width: safe.width, height: safe.height, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 * k,
            transform: `translateY(${-out * 220 * k}px) scale(${live(frame, start, end - start)})`, opacity: 1 - out * 0.6}}>
            {s.lines.map((line, j) => {
              // the very first screen is already on screen at frame 0 and still settling
              const p = approach(at(frame, start + j * STEP - (i === 0 ? 2 * EARLY : EARLY), ENTER));
              return (
                <div key={j} style={{fontSize: (line.size ?? 72) * k, fontWeight: line.weight ?? 700, lineHeight: 1.25, color: colors[line.color ?? 'ink'], textAlign: 'center', whiteSpace: 'pre-wrap',
                  transform: `translateY(${mix(p, 46 * k, 0)}px)`, opacity: i === 0 && j === 0 ? 1 : Math.min(1, p * 1.6)}}>
                  {line.text}
                </div>
              );
            })}
          </div>
        );
      })}
      <div style={{position: 'absolute', left: safe.left + mark.x * safe.width, top: safe.top + mark.y * safe.height, width: mark.w * safe.width, height: 14 * k, borderRadius: 7 * k, backgroundColor: edit.tokens.accent}} />
    </AbsoluteFill>
  );
};
