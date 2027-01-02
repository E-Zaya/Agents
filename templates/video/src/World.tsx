import React from 'react';
import {pulse} from './kit';

// What stands behind the word, as cut paper: flat shapes, a hard shadow under each sheet, one paper grain over all.
// No gradient, no glow, no blur. Each world answers the same hits as the word in front of it.
// These six are a start. The film gets good when the world acts out its own word (a heart monitor behind a
// heartbeat, a climb from the street to the stars behind "by leaps and bounds"): draw that one here, per film.

export type World = 'sky' | 'night' | 'rays' | 'rings' | 'hills' | 'bits';
type P = {w: World; f: number; h: number[]; cut: string[]}; // cut = paper colours, back to front

const SHADOW = 'rgba(20,24,28,.16)';
/** The same "random" number for the same index on every frame: a film may not use Math.random(). */
const rnd = (i: number, k = 1) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const Cut: React.FC<{d: string; fill: string; t?: string; dy?: number}> = ({d, fill, t, dy = 12}) => <g transform={t}><path d={d} fill={SHADOW} transform={`translate(0 ${dy})`} /><path d={d} fill={fill} /></g>;
const hill = (y: number, a: number, waves: number, ph: number) => `M-60 1980 L-60 ${y} ${[...Array(41)].map((_, i) => `L${-60 + i * 30} ${(y - a * Math.sin((i / 40) * Math.PI * waves + ph)).toFixed(1)}`).join(' ')} L1140 1980 Z`;
const CLOUD = 'M40 106 A36 36 0 0 1 42 36 A48 48 0 0 1 132 24 A38 38 0 0 1 160 106 Z';
const star = (r: number, thin = 0.18) => `${[...Array(8)].map((_, i) => { const a = (i * Math.PI) / 4, q = i % 2 ? r * thin : r; return `${i ? 'L' : 'M'}${(q * Math.sin(a)).toFixed(1)} ${(-q * Math.cos(a)).toFixed(1)}`; }).join('')}Z`;

export const Behind: React.FC<P> = ({w, f, h, cut}) => {
  const q = pulse(f, h, 5), c = (i: number) => cut[i % cut.length];
  let art: React.ReactNode = null;
  if (w === 'sky') art = <>
    <circle cx={860} cy={360} r={160 + q * 8} fill={c(0)} />
    {[[-160, 330, 1.7, 0.5], [620, 150, 1.5, -0.4], [-220, 1010, 2.7, 1.2], [800, 1160, 2.2, -1]].map(([x, y, s, v], i) => <Cut key={i} d={CLOUD} fill={c(1)} t={`translate(${x + f * v} ${y}) scale(${s})`} dy={5} />)}
    <path d={hill(1560, 50, 2, 0.4)} fill={c(2)} /><path d={hill(1700, 36, 3, 2)} fill={c(3)} />
  </>;
  if (w === 'night') art = <>
    {[...Array(48)].map((_, i) => { const tw = 0.55 + 0.45 * Math.sin(f / 2.6 + i * 2.4); return i % 5 ? <circle key={i} cx={rnd(i) * 1080} cy={rnd(i, 2) * 1500} r={2.5 + rnd(i, 3) * 4} fill={c(0)} opacity={tw} /> : <path key={i} d={star(20 + rnd(i, 4) * 26)} transform={`translate(${rnd(i) * 1080} ${rnd(i, 2) * 1500}) scale(${0.6 + tw * 0.5 + q * 0.3})`} fill={c(i % 2)} />; })}
    <path d={hill(1560, 40, 1, 0)} fill={c(2)} /><path d={hill(1690, 24, 2, 1)} fill={c(3)} />
  </>;
  if (w === 'rays') art = [...Array(16)].map((_, i) => { const p = (d: number) => `${510 + 1900 * Math.cos((d * Math.PI) / 180)} ${900 + 1900 * Math.sin((d * Math.PI) / 180)}`, a = i * 22.5 + f * 0.9 + q * 3; return <path key={i} d={`M510 900 L${p(a)} L${p(a + 11.25)} Z`} fill={c(0)} />; });
  if (w === 'rings') art = [...Array(10)].map((_, i) => <circle key={i} cx={510} cy={760} r={90 + i * 150 + ((f * 4) % 150) + q * 14} fill="none" stroke={c(0)} strokeWidth={12} />);
  if (w === 'hills') art = <><path d={hill(1500 + q * 10, 46, 2, 0.6)} fill={c(0)} /><path d={hill(1620, 30, 3, f / 70)} fill={c(1)} /><path d={hill(1760, 22, 2, 1)} fill={c(2)} /></>;
  if (w === 'bits') art = [...Array(34)].map((_, i) => { const g = f - (h[0] ?? 0), v = 1 - Math.pow(2, -g / 6), a = rnd(i) * Math.PI * 2, r = (160 + rnd(i, 2) * 760) * v; return <Cut key={i} d="M-34 -24 H34 V24 H-34 Z" fill={c(i)} dy={7} t={`translate(${510 + r * Math.cos(a)} ${780 + r * Math.sin(a) + g * g * 0.25}) rotate(${g * 9 * (rnd(i, 3) - 0.5) + i * 40}) scale(${0.5 + rnd(i, 4) * 0.8})`} />; });
  return <svg viewBox="0 0 1080 1920" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>{art}</svg>;
};

const NOISE = encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='480' height='480'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.55' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .1 0 0 0 0 .1 0 0 0 0 .1 0 .9 0 0 -.38'/></filter><rect width='480' height='480' filter='url(#n)'/></svg>");
/** Paper grain over the whole film. It steps four times slower than the picture, or it reads as video noise. */
export const Grain: React.FC<{f: number; size: number}> = ({f, size}) => <div style={{position: 'absolute', inset: 0, opacity: 0.16, backgroundImage: `url("data:image/svg+xml,${NOISE}")`, backgroundSize: size, backgroundPosition: `${(Math.floor(f / 4) * 137) % size}px ${(Math.floor(f / 4) * 211) % size}px`}} />;
