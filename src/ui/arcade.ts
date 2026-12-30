import './arcade.css';
import { auroraTargets, type AuroraHit } from '../core/aurora.ts';

const TAU = Math.PI * 2;
const DURATION = 30;
const BASE_POINTS = 10;
const GOAL = 10;
const HIT_SLOP = 12;
const STORAGE_PREFIX = 'd3mvpn:arcade:aurora:v1:';
const FONT = "'Medeo', 'Space Grotesk', 'Inter', 'Segoe UI', system-ui, sans-serif";

type Phase = 'ready' | 'playing' | 'paused' | 'over';
type PanelName = 'ready' | 'paused' | 'over';
type PauseReason = 'manual' | 'hidden';
type ToneIndex = 0 | 1 | 2;

interface Tone {
  readonly core: string;
  readonly body: string;
  readonly edge: string;
  readonly glow: string;
}

const TONES = [
  { core: '#fffdf5', body: '#ffd68a', edge: '#ffb35c', glow: '255, 187, 104' },
  { core: '#fffaf6', body: '#ffc09b', edge: '#ff9d7c', glow: '255, 160, 126' },
  { core: '#fcf8ff', body: '#d9bcff', edge: '#b58cff', glow: '190, 155, 255' },
] as const satisfies readonly Tone[];

interface Target {
  center: Omit<AuroraHit, 'time'>;
  x: number;
  y: number;
  dir: 1 | -1;
  size: number;
  delay: number;
  tone: ToneIndex;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
  life: number;
  r0: number;
  r1: number;
  width: number;
  alpha: number;
  color: string;
}

interface Floater {
  x: number;
  y: number;
  age: number;
  life: number;
  text: string;
  color: string;
  size: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function coord(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pickTone(roll: number): ToneIndex {
  return roll < 0.62 ? 0 : roll < 0.84 ? 1 : 2;
}

function multiplierFor(combo: number): number {
  if (combo >= 15) return 5;
  if (combo >= 10) return 4;
  if (combo >= 6) return 3;
  if (combo >= 3) return 2;
  return 1;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function formatScore(value: number): string {
  return value > 0 ? String(value) : '—';
}

/* -------------------------------------------------------------------------- */
/*  Author's panorama: stars, mountains, a frozen lake, a village and spruces  */
/* -------------------------------------------------------------------------- */

function buildStars(): string {
  const rnd = seeded(20261231);
  let out = '';
  for (let i = 0; i < 84; i++) {
    const x = coord(rnd() * 1200);
    const y = coord(12 + Math.pow(rnd(), 1.25) * 420);
    const r = (0.5 + Math.pow(rnd(), 2.4) * 1.55).toFixed(2);
    const opacity = (0.3 + rnd() * 0.6).toFixed(2);
    const fill = i % 11 === 0 ? '#cfe6ff' : i % 7 === 0 ? '#ead8ff' : '#fbf8ff';
    const cls = i % 3 === 0 ? ' class="ny-arcade__star ny-arcade__star--a"' : i % 3 === 1 ? ' class="ny-arcade__star ny-arcade__star--b"' : '';
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"${cls}/>`;
  }
  const glints: readonly [number, number, number][] = [
    [142, 78, 1], [1032, 104, 0.9], [772, 58, 0.72], [346, 170, 0.64], [920, 248, 0.56], [520, 46, 0.5],
  ];
  for (const [x, y, s] of glints) {
    const d = `M${coord(x)} ${coord(y - 11 * s)} Q${coord(x + 1.3 * s)} ${coord(y - 1.3 * s)} ${coord(x + 11 * s)} ${coord(y)} ` +
      `Q${coord(x + 1.3 * s)} ${coord(y + 1.3 * s)} ${coord(x)} ${coord(y + 11 * s)} ` +
      `Q${coord(x - 1.3 * s)} ${coord(y + 1.3 * s)} ${coord(x - 11 * s)} ${coord(y)} ` +
      `Q${coord(x - 1.3 * s)} ${coord(y - 1.3 * s)} ${coord(x)} ${coord(y - 11 * s)}Z`;
    out += `<path d="${d}" fill="#e8dcff" opacity="${(0.42 + s * 0.32).toFixed(2)}"/>`;
  }
  return `<svg class="ny-arcade__stars" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${out}</svg>`;
}

function spruce(x: number, base: number, h: number, fill: string, snow = 0): string {
  const w = h * 0.46;
  const yA = base - h;
  const y1 = base - h * 0.66;
  const y2 = base - h * 0.34;
  const d = `M${coord(x)} ${coord(yA)} ` +
    `L${coord(x - w * 0.27)} ${coord(y1)} L${coord(x - w * 0.11)} ${coord(y1)} ` +
    `L${coord(x - w * 0.38)} ${coord(y2)} L${coord(x - w * 0.16)} ${coord(y2)} ` +
    `L${coord(x - w * 0.5)} ${coord(base)} L${coord(x + w * 0.5)} ${coord(base)} ` +
    `L${coord(x + w * 0.16)} ${coord(y2)} L${coord(x + w * 0.38)} ${coord(y2)} ` +
    `L${coord(x + w * 0.11)} ${coord(y1)} L${coord(x + w * 0.27)} ${coord(y1)} Z`;
  let out = `<path d="${d}" fill="${fill}"/>`;
  if (snow > 0) {
    const cap = `M${coord(x)} ${coord(yA)} L${coord(x - w * 0.27)} ${coord(y1)} L${coord(x - w * 0.07)} ${coord(y1)} Z ` +
      `M${coord(x - w * 0.11)} ${coord(y1)} L${coord(x - w * 0.38)} ${coord(y2)} L${coord(x - w * 0.21)} ${coord(y2)} Z`;
    out += `<path d="${cap}" fill="#d9d0f8" opacity="${snow}"/>`;
  }
  return out;
}

function cabin(x: number, base: number, s: number, smoke = false): string {
  const wisp = smoke
    ? '<path d="M24 -67 C33 -78 18 -87 27 -99 C35 -110 23 -116 30 -129" fill="none" stroke="#d8cff2" stroke-width="2.6" stroke-linecap="round" opacity=".17"/>'
    : '';
  return `<g transform="translate(${coord(x)} ${coord(base)}) scale(${s})">` +
    '<ellipse cx="6" cy="2" rx="53" ry="7.5" fill="#0a071c" opacity=".4"/>' +
    '<rect x="-32" y="-38" width="64" height="38" rx="2" fill="#17122f"/>' +
    '<rect x="10" y="-38" width="22" height="38" rx="2" fill="#0e0b22" opacity=".55"/>' +
    '<rect x="-32" y="-40" width="64" height="5" fill="#241c49"/>' +
    '<rect x="20" y="-64" width="9" height="22" rx="1" fill="#1c163e"/>' +
    '<rect x="18" y="-67" width="13" height="5.5" rx="2" fill="#e4dcff"/>' +
    wisp +
    '<path d="M-42 -38 L0 -70 L42 -38 Z" fill="#d3caf4"/>' +
    '<path d="M0 -70 L42 -38 L24 -38 Z" fill="#f0eaff" opacity=".55"/>' +
    '<path d="M-43 -38 L43 -38 L39 -31 L-39 -31 Z" fill="#9d90d2"/>' +
    '<circle cx="-13" cy="-19" r="23" fill="url(#nya-art-warm)" opacity=".9"/>' +
    '<circle cx="11" cy="-19" r="21" fill="url(#nya-art-warm)" opacity=".7"/>' +
    '<rect x="-20" y="-26" width="13" height="16" rx="1.8" fill="#ffd489"/>' +
    '<path d="M-13.5 -26 V-10 M-20 -18 H-7" fill="none" stroke="#8a4a24" stroke-width="1.4" opacity=".72"/>' +
    '<rect x="5" y="-26" width="13" height="16" rx="1.8" fill="#ffc978"/>' +
    '<path d="M11.5 -26 V-10 M5 -18 H18" fill="none" stroke="#8a4a24" stroke-width="1.4" opacity=".68"/>' +
    '<ellipse cx="-2" cy="1" rx="30" ry="5.5" fill="url(#nya-art-warm)" opacity=".4"/>' +
    '</g>';
}

function buildPanorama(): string {
  const farFill = '#181235';
  const midFill = '#100c29';

  const farLeft: readonly [number, number, number][] = [
    [34, 602, 64], [76, 600, 48], [116, 598, 58], [158, 598, 44], [202, 596, 56],
    [244, 594, 46], [286, 594, 40], [318, 593, 48], [352, 592, 36], [404, 592, 34],
    [578, 593, 32], [602, 592, 44], [628, 592, 38], [654, 592, 46],
  ];
  const farRight: readonly [number, number, number][] = [
    [690, 592, 34], [720, 590, 40], [772, 588, 46], [800, 584, 52], [834, 580, 44],
    [872, 574, 56], [914, 568, 48], [954, 562, 62], [996, 558, 54], [1040, 556, 66],
    [1086, 552, 56], [1130, 550, 72], [1176, 548, 60], [1210, 550, 52],
  ];
  const midRight: readonly [number, number, number][] = [
    [812, 626, 62], [846, 618, 80], [878, 636, 70], [912, 622, 92], [946, 644, 78],
    [982, 628, 100], [1016, 652, 86], [1052, 636, 108], [1090, 660, 94], [1128, 640, 116],
    [1168, 668, 100], [1204, 646, 112],
  ];
  const aroundVillage: readonly [number, number, number][] = [
    [394, 598, 46], [420, 597, 54], [566, 598, 50], [592, 598, 36],
  ];

  let trees = '';
  for (const [x, y, h] of farLeft) trees += spruce(x, y, h, farFill, 0.1);
  for (const [x, y, h] of farRight) trees += spruce(x, y, h, farFill, 0.1);

  let villageTrees = '';
  for (const [x, y, h] of aroundVillage) villageTrees += spruce(x, y, h, farFill, 0.14);

  let forest = '';
  for (const [x, y, h] of midRight) forest += spruce(x, y, h, midFill, 0.15);

  const foreground = [
    spruce(52, 838, 310, '#090715', 0.08),
    spruce(122, 838, 220, '#0b0819', 0.08),
    spruce(306, 802, 118, '#0c0920', 0.13),
    spruce(896, 808, 124, '#0b081d', 0.13),
    spruce(1098, 840, 230, '#0a0718', 0.07),
    spruce(1170, 840, 330, '#080614', 0.07),
  ].join('');

  return `<svg class="ny-arcade__land" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="nya-art-mtn" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#46307f"/>
      <stop offset=".45" stop-color="#2a1b55"/>
      <stop offset="1" stop-color="#170f37"/>
    </linearGradient>
    <linearGradient id="nya-art-snowcap" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f1ebff"/>
      <stop offset="1" stop-color="#a993ee"/>
    </linearGradient>
    <radialGradient id="nya-art-haze" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#b37cff" stop-opacity=".38"/>
      <stop offset=".55" stop-color="#7c3aed" stop-opacity=".14"/>
      <stop offset="1" stop-color="#7c3aed" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="nya-art-snow-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8c84c5"/>
      <stop offset=".28" stop-color="#6d66a2"/>
      <stop offset=".68" stop-color="#4f4a7d"/>
      <stop offset="1" stop-color="#35325d"/>
    </linearGradient>
    <linearGradient id="nya-art-lake" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#40307a"/>
      <stop offset=".32" stop-color="#211b4d"/>
      <stop offset="1" stop-color="#0c1028"/>
    </linearGradient>
    <radialGradient id="nya-art-lake-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#d8b4fe" stop-opacity=".58"/>
      <stop offset=".45" stop-color="#8b5cf6" stop-opacity=".26"/>
      <stop offset="1" stop-color="#38bdf8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="nya-art-drift-left" x1="0" y1="0" x2=".35" y2="1">
      <stop offset="0" stop-color="#8a82c3"/>
      <stop offset=".3" stop-color="#514c80"/>
      <stop offset="1" stop-color="#1b1836"/>
    </linearGradient>
    <linearGradient id="nya-art-drift-right" x1="1" y1="0" x2=".65" y2="1">
      <stop offset="0" stop-color="#8179ba"/>
      <stop offset=".32" stop-color="#4c4778"/>
      <stop offset="1" stop-color="#191632"/>
    </linearGradient>
    <radialGradient id="nya-art-warm" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffd58a" stop-opacity=".95"/>
      <stop offset=".38" stop-color="#ffb45e" stop-opacity=".38"/>
      <stop offset="1" stop-color="#ff9e4a" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="nya-art-lake-clip">
      <path d="M 548 600 C 596 588 630 588 678 600 C 772 624 858 700 948 820 L 238 820 C 322 698 438 626 548 600 Z"/>
    </clipPath>
  </defs>

  <path d="M-20 486 L58 414 L126 444 L232 322 L314 404 L388 366 L462 438 L560 408 L642 334 L728 410 L814 350 L902 428 L990 372 L1078 438 L1154 404 L1220 432 L1220 660 L-20 660 Z" fill="url(#nya-art-mtn)"/>
  <g fill="url(#nya-art-snowcap)">
    <path d="M186 368 L232 322 L268 354 L250 348 L236 364 L218 346 L202 358 Z" opacity=".62"/>
    <path d="M360 390 L388 366 L412 386 L399 381 L388 393 L375 378 Z" opacity=".38"/>
    <path d="M600 372 L642 334 L676 362 L657 356 L642 373 L624 354 Z" opacity=".55"/>
    <path d="M784 376 L814 350 L842 374 L826 367 L814 382 L798 363 Z" opacity=".46"/>
    <path d="M962 398 L990 372 L1016 392 L1002 388 L991 402 L977 385 Z" opacity=".4"/>
    <path d="M1128 428 L1154 404 L1180 424 L1166 420 L1155 432 L1140 417 Z" opacity=".32"/>
  </g>
  <ellipse cx="610" cy="580" rx="540" ry="72" fill="url(#nya-art-haze)" opacity=".75"/>

  <path d="M-20 592 C 120 562 280 562 420 584 C 520 600 600 610 696 594 C 830 570 1010 536 1220 556 L 1220 820 L -20 820 Z" fill="url(#nya-art-snow-base)"/>
  <path d="M-20 592 C 120 562 280 562 420 584 C 520 600 600 610 696 594 C 830 570 1010 536 1220 556" fill="none" stroke="#dcd4ff" stroke-width="2" opacity=".22"/>

  <path d="M 548 600 C 596 588 630 588 678 600 C 772 624 858 700 948 820 L 238 820 C 322 698 438 626 548 600 Z" fill="url(#nya-art-lake)"/>
  <g clip-path="url(#nya-art-lake-clip)">
    <ellipse cx="612" cy="654" rx="210" ry="76" fill="url(#nya-art-lake-glow)" opacity=".95"/>
    <path d="M 600 610 C 648 634 706 710 764 826 L 690 826 C 648 722 592 652 562 618 Z" fill="#c084fc" opacity=".14"/>
    <path d="M 626 620 C 662 660 690 730 712 826 L 676 826 C 654 730 630 656 604 622 Z" fill="#7dd3fc" opacity=".12"/>
    <path d="M 552 604 C 498 640 432 716 358 826 L 318 826 C 398 706 478 630 548 604 Z" fill="#38bdf8" opacity=".1"/>
    <path d="M 640 606 C 694 634 770 710 836 826 L 906 826 C 820 710 736 634 660 606 Z" fill="#a855f7" opacity=".16"/>
    <g fill="none" stroke="#e9dcff" stroke-linecap="round" opacity=".22">
      <path d="M 560 640 C 604 646 636 644 676 650" stroke-width="1.6"/>
      <path d="M 520 676 C 580 686 640 680 716 692" stroke-width="2"/>
      <path d="M 470 720 C 552 734 650 726 766 744" stroke-width="2.2"/>
      <path d="M 404 770 C 520 786 640 774 810 798" stroke-width="2.4"/>
      <path d="M 590 662 C 616 664 628 666 648 670" stroke-width="1.2"/>
      <path d="M 486 750 C 530 756 560 754 590 758" stroke-width="1.4"/>
      <path d="M 640 762 C 676 766 706 764 742 770" stroke-width="1.4"/>
    </g>
    <ellipse cx="584" cy="632" rx="44" ry="7" fill="#ffcf8a" opacity=".28"/>
    <ellipse cx="572" cy="650" rx="28" ry="4" fill="#ffcf8a" opacity=".14"/>
    <ellipse cx="612" cy="670" rx="22" ry="3" fill="#ffcf8a" opacity=".09"/>
  </g>
  <path d="M 548 600 C 438 626 322 698 238 820" fill="none" stroke="#e2dbff" stroke-width="2.4" opacity=".48" stroke-linecap="round"/>
  <path d="M 678 600 C 772 624 858 700 948 820" fill="none" stroke="#e2dbff" stroke-width="2.4" opacity=".42" stroke-linecap="round"/>
  <path d="M 548 600 C 596 588 630 588 678 600" fill="none" stroke="#ede7ff" stroke-width="1.8" opacity=".42"/>

  ${trees}
  ${cabin(748, 593, 0.46)}
  ${forest}
  ${villageTrees}
  ${cabin(432, 597, 0.68)}
  ${cabin(546, 600, 0.74)}
  ${cabin(486, 604, 1, true)}

  <path d="M-20 652 C 92 640 196 668 262 712 C 300 738 328 772 348 820 L -20 820 Z" fill="url(#nya-art-drift-left)"/>
  <path d="M1220 606 C 1104 620 1012 654 950 700 C 908 732 884 774 872 820 L 1220 820 Z" fill="url(#nya-art-drift-right)"/>
  <g fill="none" stroke="#d3caf6" stroke-linecap="round">
    <path d="M-20 652 C 92 640 196 668 262 712 C 300 738 328 772 348 820" stroke-width="2.4" opacity=".34"/>
    <path d="M 40 724 C 100 704 158 714 208 746" stroke-width="2" opacity=".12"/>
    <path d="M 84 780 C 132 764 176 770 214 792" stroke-width="1.6" opacity=".09"/>
    <path d="M1220 606 C 1104 620 1012 654 950 700 C 908 732 884 774 872 820" stroke-width="2.4" opacity=".3"/>
    <path d="M 962 734 C 1016 696 1084 670 1168 654" stroke-width="2" opacity=".12"/>
    <path d="M 1010 786 C 1058 754 1118 738 1182 732" stroke-width="1.6" opacity=".09"/>
  </g>
  ${foreground}
</svg>`;
}

const STAR_FIELD = buildStars();
const PANORAMA = buildPanorama();

const ICON_CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 6 8.5 12l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7" y="6" width="3.2" height="12" rx="1.2" fill="currentColor"/><rect x="13.8" y="6" width="3.2" height="12" rx="1.2" fill="currentColor"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const ICON_ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_RESTART = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 5v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const TEMPLATE = `
<div class="ny-arcade__scene" aria-hidden="true">
  <div class="ny-arcade__sky"></div>
  ${STAR_FIELD}
  <div class="ny-arcade__aurora">
    <i class="ny-arcade__ribbon ny-arcade__ribbon--a"></i>
    <i class="ny-arcade__ribbon ny-arcade__ribbon--b"></i>
    <i class="ny-arcade__ribbon ny-arcade__ribbon--c"></i>
  </div>
  ${PANORAMA}
  <div class="ny-arcade__vignette"></div>
</div>
<canvas class="ny-arcade__canvas" width="720" height="960" role="img" aria-label="Игровое поле: касайся летящих огоньков"></canvas>
<div class="ny-arcade__scrim" aria-hidden="true"></div>
<div class="ny-arcade__vitals" aria-hidden="true">
  <div class="ny-arcade__score">
    <span class="ny-arcade__stat-label">Счёт</span>
    <strong class="ny-arcade__score-value" data-score>0</strong>
    <span class="ny-arcade__substat">Рекорд <b data-hud-best>—</b></span>
  </div>
  <div class="ny-arcade__goal">
    <span class="ny-arcade__stat-label">Огоньки</span>
    <strong data-progress></strong>
    <span class="ny-arcade__substat" data-prize></span>
  </div>
  <div class="ny-arcade__combo" data-combo>
    <span class="ny-arcade__stat-label">Комбо</span>
    <strong class="ny-arcade__combo-value"><i>×</i><span data-combo-value>0</span></strong>
    <span class="ny-arcade__substat" data-multiplier>Множитель ×1</span>
  </div>
</div>
<header class="ny-arcade__hud">
  <button class="ny-arcade__back" type="button" aria-label="Назад">${ICON_CHEVRON}<span>Назад</span></button>
  <div class="ny-arcade__timer" aria-label="Оставшееся время">
    <span class="ny-arcade__timer-label">Время</span>
    <strong class="ny-arcade__timer-value" data-timer>0:30</strong>
    <span class="ny-arcade__timer-track"><i data-timer-bar></i></span>
  </div>
  <button class="ny-arcade__pause" type="button" aria-label="Пауза">${ICON_PAUSE}</button>
</header>
<div class="ny-arcade__overlay" hidden>
  <section class="ny-arcade__panel ny-arcade__panel--ready" data-panel="ready" aria-label="Северное сияние">
    <p class="ny-arcade__eyebrow">Мини-игра · 30 секунд</p>
    <h2 class="ny-arcade__title"><span>Северное</span><span class="ny-arcade__title-accent">сияние</span></h2>
    <p class="ny-arcade__reward" data-rules>Поймай 10 огоньков за раунд и получи 30 искр в конце игры. Награда — раз в день.</p>
    <p class="ny-arcade__lead">Касайся огоньков. Попадания подряд дают до ×5 очков. Промах сбрасывает только комбо.</p>
    <div class="ny-arcade__best-row"><span>Личный рекорд</span><strong data-best>—</strong></div>
    <button class="ny-arcade__btn ny-arcade__btn--primary ny-arcade__btn--cta" type="button" data-action="start"><span>Начать игру</span>${ICON_ARROW}</button>
  </section>
  <section class="ny-arcade__panel ny-arcade__panel--pause" data-panel="paused" aria-label="Пауза" hidden>
    <p class="ny-arcade__eyebrow">Пауза</p>
    <h2 class="ny-arcade__title ny-arcade__title--sm">Огоньки ждут</h2>
    <p class="ny-arcade__lead" data-pause-text>Время остановилось. Продолжи, когда будешь готов.</p>
    <div class="ny-arcade__actions">
      <button class="ny-arcade__btn ny-arcade__btn--primary" type="button" data-action="resume"><span>Продолжить</span>${ICON_PLAY}</button>
      <button class="ny-arcade__btn ny-arcade__btn--secondary" type="button" data-action="restart">${ICON_RESTART}<span>Начать заново</span></button>
    </div>
  </section>
  <section class="ny-arcade__panel ny-arcade__panel--over" data-panel="over" aria-label="Результат" hidden>
    <h2 class="ny-arcade__eyebrow ny-arcade__eyebrow--over">Время вышло</h2>
    <div class="ny-arcade__result">
      <div class="ny-arcade__total"><span class="ny-arcade__stat-label">Счёт</span><strong data-final-score>0</strong></div>
      <div class="ny-arcade__record-badge" data-record-badge><span data-record-label>Личный рекорд</span><b data-record-value>—</b></div>
    </div>
    <dl class="ny-arcade__result-grid">
      <div><dt>Точность</dt><dd data-final-accuracy>—</dd></div>
      <div><dt>Комбо</dt><dd data-final-combo>—</dd></div>
      <div><dt>Огоньки</dt><dd data-final-hits>0</dd></div>
    </dl>
    <p class="ny-arcade__reward" data-reward role="status"></p>
    <button class="ny-arcade__btn ny-arcade__btn--primary ny-arcade__btn--cta" type="button" data-action="restart"><span>Сыграть ещё</span>${ICON_RESTART}</button>
  </section>
</div>
<div class="ny-arcade__toast" aria-hidden="true"></div>
<p class="ny-arcade__sr" role="status" aria-live="polite"></p>
`;

function storageKey(playerId: string): string {
  const id = typeof playerId === 'string' && playerId.trim() ? playerId.trim() : 'guest';
  return `${STORAGE_PREFIX}${encodeURIComponent(id)}`;
}

function readBest(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return 0;
    const value = (parsed as { best?: unknown }).best;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
    return Math.min(999999, Math.floor(value));
  } catch {
    return 0;
  }
}

function writeBest(key: string, best: number): void {
  try {
    localStorage.setItem(key, JSON.stringify({ best }));
  } catch {
    /* Приватный режим или переполненное хранилище: рекорд живёт до перезагрузки. */
  }
}

export function mountArcade(body: HTMLElement, back: () => void, playerId: string, reward: {
  claimed: boolean;
  start: () => Promise<number>;
  finish: (seed: number, hits: AuroraHit[]) => Promise<void>;
}): () => void {
  const root = document.createElement('section');
  root.className = 'ny-arcade';
  root.dataset.phase = 'ready';
  root.tabIndex = -1;
  root.lang = 'ru';
  root.setAttribute('aria-label', 'Северное сияние');
  root.innerHTML = TEMPLATE;

  function pick<T extends Element>(selector: string): T {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Не найден элемент «${selector}»`);
    return node;
  }

  const canvas = pick<HTMLCanvasElement>('.ny-arcade__canvas');
  const overlay = pick<HTMLDivElement>('.ny-arcade__overlay');
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-panel]'));
  const readyPanel = pick<HTMLElement>('[data-panel="ready"]');
  const backBtn = pick<HTMLButtonElement>('.ny-arcade__back');
  const pauseBtn = pick<HTMLButtonElement>('.ny-arcade__pause');
  const startBtn = pick<HTMLButtonElement>('[data-action="start"]');
  const resumeBtn = pick<HTMLButtonElement>('[data-action="resume"]');
  const againBtn = pick<HTMLButtonElement>('[data-panel="over"] [data-action="restart"]');
  const restartBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-action="restart"]'));
  const pauseText = pick<HTMLParagraphElement>('[data-pause-text]');
  const toast = pick<HTMLDivElement>('.ny-arcade__toast');
  const live = pick<HTMLParagraphElement>('.ny-arcade__sr');
  const scoreEl = pick<HTMLElement>('[data-score]');
  const hudBestEl = pick<HTMLElement>('[data-hud-best]');
  const comboEl = pick<HTMLElement>('[data-combo]');
  const comboValueEl = pick<HTMLElement>('[data-combo-value]');
  const multiplierEl = pick<HTMLElement>('[data-multiplier]');
  const timerEl = pick<HTMLElement>('[data-timer]');
  const timerBar = pick<HTMLElement>('[data-timer-bar]');
  const bestRowEl = pick<HTMLElement>('[data-best]');
  const finalScoreEl = pick<HTMLElement>('[data-final-score]');
  const finalAccuracyEl = pick<HTMLElement>('[data-final-accuracy]');
  const finalComboEl = pick<HTMLElement>('[data-final-combo]');
  const finalHitsEl = pick<HTMLElement>('[data-final-hits]');
  const progressEl = pick<HTMLElement>('[data-progress]');
  const prizeEl = pick<HTMLElement>('[data-prize]');
  const resultReward = pick<HTMLElement>('[data-reward]');
  const startError = document.createElement('p');
  startError.className = 'ny-arcade__error';
  startError.setAttribute('role', 'alert');
  let claimed = reward.claimed;
  if (claimed) pick<HTMLElement>('[data-rules]').textContent = 'Игра на рекорд. Сегодня новых наград нет.';
  const recordBadge = pick<HTMLElement>('[data-record-badge]');
  const recordLabel = pick<HTMLElement>('[data-record-label]');
  const recordValue = pick<HTMLElement>('[data-record-value]');

  let disposed = false;

  const ctxMaybe = canvas.getContext('2d');
  if (!ctxMaybe) {
    for (const panel of panels) panel.hidden = panel !== readyPanel;
    overlay.hidden = false;
    startBtn.disabled = true;
    const lead = readyPanel.querySelector<HTMLElement>('.ny-arcade__lead');
    if (lead) lead.textContent = 'Не удалось запустить игру на этом устройстве. Попробуй открыть её ещё раз.';
    backBtn.addEventListener('click', () => { if (!disposed) back(); });
    body.append(root);
    return () => {
      disposed = true;
      root.remove();
    };
  }
  const ctx: CanvasRenderingContext2D = ctxMaybe;

  const key = storageKey(playerId);
  let best = readBest(key);
  let roundBest = best;
  let phase: Phase = 'ready';
  let pauseReason: PauseReason = 'manual';
  let elapsed = 0;
  let lastTs = 0;
  let raf = 0;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let hits = 0;
  let misses = 0;
  let pending = false;
  let seed = 0;
  const caught = new Set<number>();
  const proof: AuroraHit[] = [];
  let passedBest = false;
  let targets: Target[] = [];
  let ripples: Ripple[] = [];
  let floaters: Floater[] = [];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let unit = 1;
  let fieldTop = 136;
  let fieldBottom = 440;
  let shownSecond = DURATION;
  let shownBar = 1;

  const calmQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calm = (): boolean => !!calmQuery && calmQuery.matches;

  function applyPhase(next: Phase): void {
    phase = next;
    root.dataset.phase = next;
  }

  function showPanel(name: PanelName | null): void {
    for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
    overlay.hidden = name === null;
  }

  function announce(message: string): void {
    live.textContent = message;
  }

  function showToast(message: string): void {
    toast.textContent = message;
    toast.classList.remove('is-on');
    // Перезапуск CSS-анимации для повторного сообщения.
    void toast.offsetWidth;
    toast.classList.add('is-on');
  }

  function retrigger(node: HTMLElement, cls: string): void {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }

  function cancelLoop(): void {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function targetRadius(target: Target): number {
    return target.size * unit;
  }

  function rescaleEffects(oldW: number, oldH: number): void {
    if (oldW <= 0 || oldH <= 0) return;
    const sx = width / oldW;
    const sy = height / oldH;
    for (const ripple of ripples) {
      ripple.x *= sx;
      ripple.y *= sy;
    }
    for (const floater of floaters) {
      floater.x *= sx;
      floater.y *= sy;
    }
  }

  function measure(): void {
    const rect = root.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width));
    const nextH = Math.max(1, Math.round(rect.height));
    const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const oldW = width;
    const oldH = height;
    const changed = nextW !== width || nextH !== height || nextDpr !== dpr;

    width = nextW;
    height = nextH;
    dpr = nextDpr;
    unit = clamp(Math.min(width, height) / 430, 0.78, 1.3);

    const vitalsBox = root.querySelector<HTMLElement>('.ny-arcade__vitals');
    let top = 128;
    if (vitalsBox) {
      const box = vitalsBox.getBoundingClientRect();
      top = box.bottom - rect.top + 12;
    }
    fieldTop = clamp(top, 104, Math.max(104, height * 0.42));
    fieldBottom = Math.max(fieldTop + 72, height - Math.max(22, 26 * unit));

    if (changed) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      rescaleEffects(oldW, oldH);
    }
  }

  function clearCanvas(): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawTimer(secondsLeft: number, fraction: number): void {
    if (secondsLeft !== shownSecond) {
      shownSecond = secondsLeft;
      timerEl.textContent = formatClock(secondsLeft);
      timerEl.classList.toggle('is-low', secondsLeft <= 10 && secondsLeft > 5);
      timerEl.classList.toggle('is-critical', secondsLeft <= 5);
    }
    const bucket = Math.round(clamp(fraction, 0, 1) * 400) / 400;
    if (bucket !== shownBar) {
      shownBar = bucket;
      timerBar.style.transform = `scaleX(${bucket})`;
    }
  }

  function syncHud(bumpScore = false, bumpCombo = false): void {
    const mult = multiplierFor(combo);
    progressEl.textContent = claimed ? String(hits) : `${Math.min(hits, GOAL)}/${GOAL}`;
    prizeEl.textContent = claimed ? 'На рекорд' : hits >= GOAL ? 'Цель взята' : '+30 искр';
    scoreEl.textContent = String(score);
    comboValueEl.textContent = String(combo);
    comboEl.classList.toggle('is-zero', combo === 0);
    comboEl.classList.toggle('is-hot', mult > 1);
    multiplierEl.textContent = `Множитель ×${mult}`;
    const shownBest = Math.max(roundBest, score);
    hudBestEl.textContent = formatScore(shownBest);
    hudBestEl.classList.toggle('is-live', score > roundBest);
    if (bumpScore) retrigger(scoreEl, 'is-bump');
    if (bumpCombo) retrigger(comboValueEl, 'is-bump');
  }

  function resetHud(): void {
    shownSecond = -1;
    shownBar = -1;
    drawTimer(DURATION, 1);
    timerEl.classList.remove('is-low', 'is-critical');
    syncHud();
    scoreEl.classList.remove('is-bump');
    comboValueEl.classList.remove('is-bump');
    comboEl.classList.remove('is-bump', 'is-broken');
    toast.classList.remove('is-on');
  }

  function updateTargets(): void {
    const previous = targets;
    targets = [];
    for (const center of auroraTargets(seed, elapsed)) {
      if (caught.has(center.id)) continue;
      const old = previous.find(t => t.center.id === center.id);
      const dir = old && old.center.x !== center.x
        ? (center.x > old.center.x ? 1 : -1)
        : old?.dir ?? (center.x < 0.5 ? 1 : -1);
      const style = seeded(seed ^ Math.imul(center.id, 2654435761));
      targets.push({
        center, dir,
        x: center.x * width,
        y: lerp(fieldTop, fieldBottom, center.y),
        size: lerp(25, 16, elapsed / DURATION) * (0.92 + style() * 0.16),
        delay: style() * TAU,
        tone: pickTone(style()),
      });
    }
  }

  function step(dt: number): void {
    elapsed += dt;
    if (elapsed >= DURATION) {
      elapsed = DURATION;
      drawTimer(0, 0);
      finishGame();
      return;
    }

    updateTargets();

    for (const ripple of ripples) ripple.age += dt;
    ripples = ripples.filter(ripple => ripple.age < ripple.life);
    for (const floater of floaters) floater.age += dt;
    floaters = floaters.filter(floater => floater.age < floater.life);

    const remaining = Math.max(0, DURATION - elapsed);
    const secondsLeft = Math.ceil(remaining - 0.0001);
    drawTimer(secondsLeft, remaining / DURATION);
  }

  function addRipple(x: number, y: number, r0: number, r1: number, life: number, widthPx: number, alpha: number, color: string): void {
    ripples.push({ x, y, age: 0, life, r0, r1, width: widthPx, alpha, color });
  }

  function registerHit(target: Target, index: number): void {
    const r = targetRadius(target);
    const tone = TONES[target.tone];
    targets.splice(index, 1);
    caught.add(target.center.id);
    if (!claimed && proof.length < GOAL) proof.push({ ...target.center, time: elapsed });

    const prevMultiplier = multiplierFor(combo);
    combo += 1;
    maxCombo = Math.max(maxCombo, combo);
    hits += 1;
    const multiplier = multiplierFor(combo);
    const points = BASE_POINTS * multiplier;
    score += points;

    addRipple(target.x, target.y, r * 1.05, r * 2.9, 0.44, Math.max(1.8, 2.4 * unit), 0.55, tone.glow);
    addRipple(target.x, target.y, r * 0.95, r * 1.7, 0.28, Math.max(1.2, 1.4 * unit), 0.72, tone.glow);
    floaters.push({
      x: target.x,
      y: target.y - r - 6,
      age: 0,
      life: 0.82,
      text: `+${points}`,
      color: multiplier > 1 ? '#ffe0a6' : '#fff4de',
      size: 16 + Math.min(5, multiplier - 1) * 1.3,
    });

    const comboUp = multiplier > prevMultiplier;
    syncHud(true, comboUp);
    if (comboUp) {
      showToast(`Множитель ×${multiplier}`);
      retrigger(comboEl, 'is-bump');
    }
    if (!passedBest && roundBest > 0 && score > roundBest) {
      passedBest = true;
      showToast('Новый рекорд!');
    }
  }

  function registerMiss(x: number, y: number): void {
    const hadCombo = combo;
    misses += 1;
    combo = 0;
    addRipple(x, y, 7 * unit, 27 * unit, 0.36, Math.max(1.3, 1.6 * unit), 0.36, '176, 156, 230');
    syncHud(false, false);
    if (hadCombo >= 3) {
      showToast('Комбо прервано');
      retrigger(comboEl, 'is-broken');
    }
  }

  function drawTarget(target: Target): void {
    const r = targetRadius(target);
    const tone = TONES[target.tone];
    const { x, y } = target;
    const flicker = calm() ? 1 : 0.86 + 0.14 * Math.sin(elapsed * 7.5 + target.delay);

    // Мягкое сияние вокруг огонька.
    const halo = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 3.6);
    halo.addColorStop(0, `rgba(${tone.glow}, ${(0.5 * flicker).toFixed(3)})`);
    halo.addColorStop(0.38, `rgba(${tone.glow}, ${(0.17 * flicker).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${tone.glow}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.6, 0, TAU);
    ctx.fill();

    // Светящийся след позади летящего огонька.
    const len = r * 4.8;
    const bend = calm() ? 0 : Math.sin(elapsed * 2.4 + target.delay) * r;
    const tailX = x - target.dir * len;
    const tailY = y + bend * 0.55;
    const ctrlX = x - target.dir * len * 0.55;
    const ctrlY = y + bend * 0.2;
    const trail = ctx.createLinearGradient(tailX, tailY, x, y);
    trail.addColorStop(0, `rgba(${tone.glow}, 0)`);
    trail.addColorStop(0.55, `rgba(${tone.glow}, 0.1)`);
    trail.addColorStop(1, `rgba(${tone.glow}, 0.3)`);
    ctx.strokeStyle = trail;
    ctx.lineWidth = r * 0.72;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x, y);
    ctx.stroke();
  }

  function drawTargetCore(target: Target): void {
    const r = targetRadius(target);
    const tone = TONES[target.tone];
    const { x, y } = target;
    const flicker = calm() ? 1 : 0.9 + 0.1 * Math.sin(elapsed * 8.2 + target.delay * 1.3);

    const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.32, r * 0.08, x, y, r);
    body.addColorStop(0, tone.core);
    body.addColorStop(0.42, tone.body);
    body.addColorStop(1, tone.edge);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();

    ctx.fillStyle = `rgba(255, 255, 255, ${(0.9 * flicker).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x - r * 0.16, y - r * 0.18, r * 0.3, 0, TAU);
    ctx.fill();
  }

  function draw(): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'lighter';
    for (const target of targets) drawTarget(target);
    for (const target of targets) drawTargetCore(target);

    for (const ripple of ripples) {
      const p = clamp(ripple.age / ripple.life, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const radius = ripple.r0 + (ripple.r1 - ripple.r0) * eased;
      ctx.strokeStyle = `rgba(${ripple.color}, ${(ripple.alpha * (1 - p) * (1 - p)).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, ripple.width * (1 - p * 0.55));
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, radius, 0, TAU);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    for (const floater of floaters) {
      const p = clamp(floater.age / floater.life, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const alpha = p < 0.55 ? 1 : clamp(1 - (p - 0.55) / 0.45, 0, 1);
      const x = clamp(floater.x, 26, Math.max(26, width - 26));
      const y = floater.y - 28 * eased * unit;
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(floater.size * Math.max(0.9, unit))}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(8, 5, 18, 0.55)';
      ctx.strokeText(floater.text, x, y);
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  function frame(): void {
    raf = 0;
    if (disposed || phase !== 'playing') return;
    // Время раунда не зависит от частоты кадров даже на медленных экранах.
    const now = performance.now();
    step((now - lastTs) / 1000);
    lastTs = now;
    if (disposed || phase !== 'playing') return;
    draw();
    raf = window.requestAnimationFrame(frame);
  }

  function lockRound(locked: boolean): void {
    pending = locked;
    for (const button of [startBtn, resumeBtn, ...restartBtns]) button.disabled = locked;
  }

  async function startGame(event: Event): Promise<void> {
    if (disposed || pending || document.hidden || phase === 'playing') return;
    startError.remove();
    if (claimed) {
      seed = Math.floor(Math.random() * 0x100000000);
    } else {
      const button = event.currentTarget as HTMLButtonElement;
      const label = button.querySelector('span')!;
      const original = label.textContent;
      lockRound(true);
      label.textContent = 'Готовим раунд…';
      try {
        seed = await reward.start();
      } catch {
        if (!disposed) {
          startError.textContent = 'Не удалось начать раунд. Попробуй ещё раз.';
          button.before(startError);
        }
        return;
      } finally {
        if (!disposed) {
          label.textContent = original;
          lockRound(false);
        }
      }
      if (disposed) return;
    }
    cancelLoop();

    elapsed = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    hits = 0;
    misses = 0;
    caught.clear();
    proof.length = 0;
    passedBest = false;
    roundBest = best;
    targets = [];
    ripples = [];
    floaters = [];
    lastTs = performance.now();

    clearCanvas();
    applyPhase('playing');
    resetHud();
    showPanel(null);
    measure();
    updateTargets();
    draw();
    if (document.hidden) {
      pauseGame('hidden');
      return;
    }
    if (root.getBoundingClientRect().bottom > window.innerHeight) {
      root.scrollIntoView({ block: 'center' });
    }
    announce('Игра началась. Тридцать секунд.');
    root.focus({ preventScroll: true });
    raf = window.requestAnimationFrame(frame);
  }

  function pauseGame(reason: PauseReason): void {
    if (disposed || phase !== 'playing') return;
    cancelLoop();
    step((performance.now() - lastTs) / 1000);
    if (phase !== 'playing') return;
    pauseReason = reason;
    applyPhase('paused');
    if (reason === 'hidden') {
      pauseText.textContent = 'Игра остановилась, пока экран был скрыт. Время не утекло.';
    } else {
      pauseText.textContent = 'Время остановилось. Продолжи, когда будешь готов.';
    }
    showPanel('paused');
    announce('Пауза.');
    if (reason === 'manual' && !document.hidden) resumeBtn.focus({ preventScroll: true });
  }

  function resumeGame(): void {
    if (disposed || pending || phase !== 'paused' || document.hidden) return;
    startError.remove();
    pauseReason = 'manual';
    lastTs = performance.now();
    applyPhase('playing');
    showPanel(null);
    announce('Игра продолжается.');
    root.focus({ preventScroll: true });
    raf = window.requestAnimationFrame(frame);
  }

  async function finishGame(): Promise<void> {
    if (disposed || phase !== 'playing') return;
    cancelLoop();
    applyPhase('over');
    lastTs = 0;
    targets = [];
    ripples = [];
    floaters = [];
    clearCanvas();

    best = Math.max(best, readBest(key));
    const isRecord = score > best;
    if (isRecord) {
      best = score;
      writeBest(key, best);
    }
    const taps = hits + misses;
    const accuracy = taps > 0 ? `${Math.round((hits / taps) * 100)}%` : '—';

    finalScoreEl.textContent = String(score);
    finalAccuracyEl.textContent = accuracy;
    finalComboEl.textContent = maxCombo > 0 ? `×${maxCombo}` : '—';
    finalHitsEl.textContent = String(hits);
    recordBadge.classList.toggle('ny-arcade__record-badge--new', isRecord);
    recordLabel.textContent = isRecord ? 'Новый рекорд!' : 'Личный рекорд';
    recordValue.textContent = formatScore(best);
    recordValue.hidden = isRecord;
    bestRowEl.textContent = formatScore(best);

    showPanel('over');
    announce(`Время вышло. Счёт ${score}. ${isRecord ? 'Новый личный рекорд!' : `Личный рекорд ${best}.`}`);
    resultReward.classList.remove('ny-arcade__error');
    if (claimed) {
      resultReward.textContent = 'Игра на рекорд · без новых наград';
    } else if (hits < GOAL) {
      resultReward.textContent = `${hits}/${GOAL} огоньков. Поймай ${GOAL} за один раунд, чтобы получить 30 искр.`;
    } else {
      lockRound(true);
      resultReward.textContent = '10/10 · Начисляем 30 искр…';
      try {
        await reward.finish(seed, proof.slice());
        if (disposed) return;
        claimed = true;
        resultReward.textContent = '10/10 · +30 искр! Следующая награда завтра.';
      } catch {
        if (disposed) return;
        resultReward.classList.add('ny-arcade__error');
        resultReward.textContent = '10/10 · Не удалось подтвердить награду. Проверь баланс в меню.';
      } finally {
        if (!disposed) lockRound(false);
      }
    }
    if (!document.hidden && document.activeElement === root) againBtn.focus({ preventScroll: true });
  }

  function onPointerDown(event: PointerEvent): void {
    if (disposed || phase !== 'playing' || document.hidden) return;
    if (elapsed + (performance.now() - lastTs) / 1000 >= DURATION) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = (event.clientX - rect.left) * (width / rect.width);
    const y = (event.clientY - rect.top) * (height / rect.height);

    let hitIndex = -1;
    let hitDist = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (!target) continue;
      const dx = target.x - x;
      const dy = target.y - y;
      const dist = Math.hypot(dx, dy);
      const reach = targetRadius(target) + HIT_SLOP * unit;
      if (dist <= reach && dist < hitDist) {
        hitDist = dist;
        hitIndex = i;
      }
    }

    if (hitIndex >= 0) {
      const target = targets[hitIndex];
      if (target) registerHit(target, hitIndex);
    } else {
      registerMiss(x, y);
    }
    if (phase === 'playing') draw();
  }

  function onContextMenu(event: Event): void {
    if (phase === 'playing') event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (disposed || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const keyName = event.key.toLowerCase();
    const pauseKey = keyName === 'escape' || keyName === 'p' || keyName === 'з';
    if (!pauseKey) return;
    if (phase === 'playing') {
      event.preventDefault();
      pauseGame('manual');
    } else if (phase === 'paused') {
      event.preventDefault();
      resumeGame();
    }
  }

  function onVisibilityChange(): void {
    if (disposed) return;
    if (document.visibilityState === 'hidden' || document.hidden) {
      if (phase === 'playing') pauseGame('hidden');
      return;
    }
    if (phase === 'paused' && pauseReason === 'hidden') {
      pauseText.textContent = 'Время не утекло, пока экран был скрыт. Продолжи, когда будешь готов.';
      resumeBtn.focus({ preventScroll: true });
    }
  }

  function onPageHide(): void {
    if (phase === 'playing') pauseGame('hidden');
  }

  function onResize(): void {
    if (disposed) return;
    measure();
    if (phase === 'paused' || phase === 'playing') {
      updateTargets();
      draw();
    }
  }

  function leave(): void {
    if (disposed) return;
    back();
  }

  backBtn.addEventListener('click', leave);
  pauseBtn.addEventListener('click', () => pauseGame('manual'));
  startBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', resumeGame);
  for (const button of restartBtns) button.addEventListener('click', startGame);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(onResize);
    observer.observe(root);
  } else {
    window.addEventListener('resize', onResize);
  }

  body.append(root);
  measure();
  bestRowEl.textContent = formatScore(best);
  resetHud();
  applyPhase('ready');
  showPanel('ready');

  return () => {
    if (disposed) return;
    disposed = true;
    cancelLoop();
    observer?.disconnect();
    if (!observer) window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    root.remove();
  };
}
