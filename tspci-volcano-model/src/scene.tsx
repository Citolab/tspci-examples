// SPDX-License-Identifier: GPL-2.0-only
// Based on https://github.com/janfix/extension-wiquid-depp/tree/master/views/js/pciCreator/ims/Volcanismepci,
// © DEPP (Ministère de l'Éducation nationale) / Jean-Philippe Rivière (Wiquid)
// Modified by Stichting Cito Instituut voor Toetsontwikkeling, 2026

// The picture: a U-tube with water, the purée in the right branch, the tablet and the stopper in the left branch, and
// the outcome above the right branch. Everything is a function of a few numbers, so an animation only changes those.
// Drawn as a small lab set-up: glass with a highlight, water that is deeper towards the bend, a retort stand with a
// clamp behind the tube. The gradients get an id of their own per picture, for two pictures in one document.
import { useId } from "preact/hooks";
import { Outcome, Viscosity, outcomeAt, riseAt } from "./model";

/** The centre lines of the branches, the rim, the bottom of the straight parts and the width inside. */
const XL = 110;
const XR = 250;
const TOP = 60;
const BEND = 220;
const INNER = 36;
const HALF = INNER / 2;
const WATER = 160; // both water levels without purée
const PUREE = 60; // height of the purée column
const SHIFT = 15; // the purée pushes the right water down and the left water up by this much

export const PUREE_COLORS: Record<Viscosity, { fill: string; edge: string }> = {
  fluid: { fill: "#fde68a", edge: "#d6a514" },
  medium: { fill: "#fcd172", edge: "#c08a0a" },
  compact: { fill: "#f2bf5a", edge: "#9a6a06" },
};

export type SceneProps = {
  /** the purée in the tube, null: water only */
  viscosity: Viscosity | null;
  /** 0…1: how full the right branch is while pouring (1: poured) */
  pour: number;
  /** 0…1: the eruption (0: not started) */
  progress: number;
  tablets: number;
  outcome: Outcome | null;
  label: string;
};

/** A pseudo-random number 0…1 per index, the same on every render. */
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const U_PATH = (yl: number, yr: number) => `M${XL} ${yl} V${BEND} A${(XR - XL) / 2} ${(XR - XL) / 2} 0 0 0 ${XR} ${BEND} V${yr}`;

export const Scene = ({ viscosity, pour, progress, tablets, outcome, label }: SceneProps) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ref = (name: string) => `url(#${name}-${uid})`;
  const colors = viscosity ? PUREE_COLORS[viscosity] : PUREE_COLORS.fluid;
  const height = viscosity ? PUREE * pour : 0;
  const shift = viscosity ? SHIFT * pour : 0;
  const started = progress > 0 && viscosity !== null && outcome !== null;
  const pureeTop0 = WATER + shift - height;
  // the gas pushes everything up on the right by `lift` (to the rim at most)
  const lift = started ? riseAt(progress) * (pureeTop0 - TOP) : 0;
  const leftWater = WATER - shift + lift;
  const rightWater = WATER + shift - lift;
  const pureeTop = rightWater - height;
  const e = started ? outcomeAt(progress) : 0;

  // the tablet drops in the first quarter, the stopper closes behind it
  const drop = started ? Math.min(1, progress / 0.2) : 0;
  const stopperY = started ? TOP - 34 + Math.min(1, Math.max(0, (progress - 0.12) / 0.12)) * 26 : 0;
  const fizz = started ? Math.max(0, Math.min(1, (progress - 0.2) / 0.8)) : 0;

  const bubbles = [];
  if (started && progress > 0.22) {
    const n = 5 + tablets * 4;
    const span = BEND - leftWater;
    for (let i = 0; i < n; i++) {
      const t = (progress * (6 + rand(i) * 4) + rand(i + 50)) % 1;
      const y = BEND + 10 - t * (span + 10);
      if (y < leftWater + 2) continue;
      const r = 1.6 + rand(i + 200) * 2.4;
      const cx = XL - HALF + 6 + rand(i + 100) * (INNER - 12) + Math.sin(t * 18 + i) * 1.2;
      bubbles.push(
        <g key={i}>
          <circle cx={cx} cy={y} r={r} fill="#ffffff" fill-opacity="0.55" stroke="#3b82f6" stroke-opacity="0.75" stroke-width="0.8" />
          <circle cx={cx - r * 0.35} cy={y - r * 0.35} r={r * 0.3} fill="#ffffff" />
        </g>,
      );
    }
  }

  // the outcome above the right branch
  let outcomeShapes = null;
  if (started && outcome && e > 0) {
    const fill = colors.fill;
    const edge = colors.edge;
    if (outcome === "flow") {
      const down = e * 150;
      outcomeShapes = (
        <g>
          <path d={`M${XR + HALF + 4} ${TOP + 2} V${TOP + down}`} stroke={edge} stroke-width="11" stroke-linecap="round" fill="none" />
          <path d={`M${XR - HALF - 4} ${TOP + 2} V${TOP + down * 0.7}`} stroke={edge} stroke-width="10" stroke-linecap="round" fill="none" />
          <path d={`M${XR + HALF + 4} ${TOP + 2} V${TOP + down}`} stroke={fill} stroke-width="8.6" stroke-linecap="round" fill="none" />
          <path d={`M${XR - HALF - 4} ${TOP + 2} V${TOP + down * 0.7}`} stroke={fill} stroke-width="7.6" stroke-linecap="round" fill="none" />
          <path d={`M${XR + HALF + 2} ${TOP + 6} V${TOP + down - 2}`} stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.6" stroke-linecap="round" fill="none" />
          <ellipse cx={XR} cy={TOP} rx={HALF + 6} ry={4 + 6 * Math.min(1, e * 3)} fill={fill} stroke={edge} stroke-width="1.5" />
          <ellipse cx={XR - 6} cy={TOP - 1.5} rx={HALF * 0.5} ry={1.2 + 2 * Math.min(1, e * 3)} fill="#ffffff" fill-opacity="0.5" />
        </g>
      );
    } else if (outcome === "dome") {
      const h = 8 + 42 * e;
      const w = HALF + 4 + 8 * e;
      outcomeShapes = (
        <g>
          <path d={`M${XR - w} ${TOP + 3} C${XR - w} ${TOP - h * 1.25} ${XR + w} ${TOP - h * 1.25} ${XR + w} ${TOP + 3} Z`}
            fill={fill} stroke={edge} stroke-width="1.5" />
          <path d={`M${XR - w} ${TOP + 3} C${XR - w} ${TOP - h * 1.25} ${XR + w} ${TOP - h * 1.25} ${XR + w} ${TOP + 3} Z`} fill={ref("round")} />
          <path d={`M${XR - 8} ${TOP - h * 0.55} q6 -6 14 -2 M${XR - 12} ${TOP - h * 0.2} q8 -4 18 0`} stroke={edge} stroke-width="1" fill="none" />
        </g>
      );
    } else {
      // a short dome, then it bursts: blobs fly out in arcs and the dome is torn open
      const burst = Math.max(0, (e - 0.25) / 0.75);
      const h = burst > 0 ? 18 * (1 - burst * 0.6) : 8 + 40 * e;
      const blobs = [];
      if (burst > 0) {
        for (let i = 0; i < 9; i++) {
          const angle = -Math.PI / 2 + (rand(i + 300) - 0.5) * 1.9;
          const speed = 90 + rand(i + 400) * 70;
          const x = XR + Math.cos(angle) * speed * burst;
          const y = Math.max(-34, TOP - 10 + Math.sin(angle) * speed * burst + 150 * burst * burst);
          blobs.push(<circle key={i} cx={x} cy={y} r={3 + rand(i + 500) * 4} fill={fill} stroke={edge} stroke-width="1" />);
        }
        for (let i = 0; i < 4; i++) {
          const r = 10 + 22 * burst * (0.6 + rand(i + 600) * 0.4);
          blobs.push(<circle key={`p${i}`} cx={XR + (rand(i + 700) - 0.5) * 50} cy={Math.max(-20, TOP - 20 - 50 * burst * (0.5 + rand(i + 800)))} r={r}
            fill={ref("smoke")} fill-opacity={0.9 * (1 - burst * 0.5)} />);
        }
      }
      outcomeShapes = (
        <g>
          <path d={`M${XR - HALF - 4} ${TOP + 3} C${XR - HALF - 4} ${TOP - h * 1.25} ${XR + HALF + 4} ${TOP - h * 1.25} ${XR + HALF + 4} ${TOP + 3} Z`}
            fill={fill} stroke={edge} stroke-width="1.5" />
          {blobs}
        </g>
      );
    }
  }

  // the jar while pouring
  const jar = viscosity && pour < 1 ? (
    <g transform={`translate(${XR + 34} ${TOP - 40}) rotate(${-20 - 70 * Math.min(1, pour * 2.5)})`}>
      <rect x="-16" y="-22" width="32" height="44" rx="6" fill="#eef7fd" stroke="#7b8ea3" stroke-width="2" />
      <rect x="-12" y={-18 + 36 * pour} width="24" height={36 * (1 - pour)} rx="2" fill={colors.fill} />
      <rect x="-12" y="-17" width="4" height="34" rx="2" fill="#ffffff" fill-opacity="0.7" />
      <rect x="-18" y="-26" width="36" height="6" rx="2" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5" />
    </g>
  ) : null;
  const stream = viscosity && pour > 0.15 && pour < 0.95 ? (
    <path d={`M${XR + 6} ${TOP - 42} V${pureeTop}`} stroke={colors.fill} stroke-width={viscosity === "fluid" ? 6 : 9} stroke-linecap="round" />
  ) : null;

  const pureeShape = `M${XR - HALF} ${rightWater} V${Math.max(TOP, pureeTop) + 4} q${HALF} -8 ${INNER} 0 V${rightWater} Z`;
  // the surface of the water hangs a little in the middle; what is above it shows through
  const meniscus = (x: number, y: number, above: string) => (
    <g>
      <path d={`M${x - HALF} ${y - 0.5} h${INNER} q-${HALF} 7 -${INNER} 0 Z`} fill={above} />
      <path d={`M${x - HALF} ${y} q${HALF} 7 ${INNER} 0`} fill="none" stroke="#2563eb" stroke-opacity="0.7" stroke-width="1.4" />
    </g>
  );
  const bendR = (XR - XL) / 2;

  return (
    <svg viewBox="0 -40 360 360" role="img" aria-label={label} class="w-full h-auto" data-testid="scene">
      <defs>
        <linearGradient id={`water-${uid}`} gradientUnits="userSpaceOnUse" x1="0" y1={TOP} x2="0" y2={BEND + bendR + HALF}>
          <stop offset="0" stop-color="#b3d6fd" />
          <stop offset="1" stop-color="#6aa9f4" />
        </linearGradient>
        <linearGradient id={`steel-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#8793a5" />
          <stop offset="0.45" stop-color="#e7ecf2" />
          <stop offset="1" stop-color="#7b8798" />
        </linearGradient>
        <linearGradient id={`bench-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#e3e8ef" />
          <stop offset="1" stop-color="#b9c3d0" />
        </linearGradient>
        <linearGradient id={`cork-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#b06a2c" />
          <stop offset="0.4" stop-color="#c98444" />
          <stop offset="1" stop-color="#8a4a17" />
        </linearGradient>
        {/* light from the left on something round: laid over a fill of any colour */}
        <linearGradient id={`round-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.1" />
          <stop offset="0.28" stop-color="#ffffff" stop-opacity="0.38" />
          <stop offset="0.6" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="1" stop-color="#000000" stop-opacity="0.14" />
        </linearGradient>
        <radialGradient id={`smoke-${uid}`}>
          <stop offset="0.3" stop-color="#94a3b8" stop-opacity="0.5" />
          <stop offset="1" stop-color="#94a3b8" stop-opacity="0" />
        </radialGradient>
        <radialGradient id={`ground-${uid}`}>
          <stop offset="0" stop-color="#0f172a" stop-opacity="0.22" />
          <stop offset="1" stop-color="#0f172a" stop-opacity="0" />
        </radialGradient>
      </defs>
      {/* the bench, and the shadow of the set-up on it */}
      <rect x="14" y="311" width="332" height="9" rx="3" fill={ref("bench")} />
      <rect x="14" y="311" width="332" height="1.5" rx="0.75" fill="#f8fafc" />
      <ellipse cx="180" cy="311" rx="118" ry="5" fill={ref("ground")} />
      {/* the retort stand: its foot, the rod, and the clamp that holds the tube from behind */}
      <rect x="138" y="303" width="84" height="8" rx="2.5" fill="#64748b" />
      <rect x="138" y="303" width="84" height="2" rx="1" fill="#94a3b8" />
      <rect x="177" y="36" width="6" height="268" rx="3" fill={ref("steel")} />
      <rect x={XL} y="126" width={XR - XL} height="7" rx="2" fill="#64748b" />
      <rect x="170" y="119" width="20" height="21" rx="3.5" fill="#475569" />
      <circle cx="180" cy="129.5" r="3.4" fill="#94a3b8" stroke="#334155" stroke-width="1" />
      {/* the glass: a thick light stroke, its inside white */}
      <path d={U_PATH(TOP, TOP)} fill="none" stroke="#8fa3ba" stroke-width={INNER + 8} />
      <path d={U_PATH(TOP, TOP)} fill="none" stroke="#f6f9fd" stroke-width={INNER} />
      {/* gas under the stopper */}
      {started && <rect x={XL - HALF} y={TOP} width={INNER} height={Math.max(0, leftWater - TOP)} fill="#e2e8f0" />}
      {/* water */}
      <path d={U_PATH(leftWater, rightWater)} fill="none" stroke={ref("water")} stroke-width={INNER} />
      {meniscus(XL, leftWater, started ? "#e2e8f0" : "#f6f9fd")}
      {!(viscosity && height > 0) && meniscus(XR, rightWater, "#f6f9fd")}
      {/* the purée column */}
      {viscosity && height > 0 && (
        <g>
          <path d={pureeShape} fill={colors.fill} stroke={colors.edge} stroke-width="1.2" />
          {viscosity !== "fluid" &&
            Array.from({ length: viscosity === "compact" ? 14 : 7 }, (_, i) => (
              <circle key={i} cx={XR - HALF + 4 + rand(i + 900) * (INNER - 8)} cy={Math.max(TOP, pureeTop) + 8 + rand(i + 950) * Math.max(0, height - 12)}
                r="1.6" fill={colors.edge} fill-opacity="0.5" />
            ))}
        </g>
      )}
      {bubbles}
      {/* the tablet(s) */}
      {started &&
        Array.from({ length: tablets }, (_, i) => {
          const y = TOP - 30 + drop * (BEND - TOP + 34) - i * 9;
          const size = 1 - fizz * 0.75;
          const x = XL - 10 * size + (i - (tablets - 1) / 2) * 6;
          return (
            <g key={i}>
              <rect x={x} y={y - 4 * size} width={20 * size} height={8 * size} rx={3 * size} fill="#ffffff" stroke="#64748b" stroke-width="1.2" />
              <path d={`M${x + 3 * size} ${y + 1.6 * size} h${14 * size}`} stroke="#cbd5e1" stroke-width={1.6 * size} stroke-linecap="round" />
            </g>
          );
        })}
      {/* the light on the glass: along the left of each branch and round the outside of the bend */}
      <g fill="none" stroke="#ffffff" stroke-linecap="round">
        <path d={`M${XL - HALF + 5} ${TOP + 10} V${BEND - 6}`} stroke-opacity="0.6" stroke-width="3.2" />
        <path d={`M${XR - HALF + 5} ${TOP + 10} V${BEND - 14}`} stroke-opacity="0.6" stroke-width="3.2" />
        <path d={`M${XL - HALF + 5} ${BEND + 8} A${bendR + HALF - 5} ${bendR + HALF - 5} 0 0 0 ${XL + bendR - 30} ${BEND + bendR + 10}`} stroke-opacity="0.45" stroke-width="2.6" />
        <path d={`M${XR + HALF - 4} ${TOP + 16} V${BEND - 30}`} stroke-opacity="0.35" stroke-width="1.6" />
      </g>
      {/* the stopper */}
      {started && (
        <g>
          <path d={`M${XL - HALF - 3} ${stopperY} h${INNER + 6} l-3 30 h-${INNER} Z`} fill={ref("cork")} stroke="#6b3410" stroke-width="1.5" stroke-linejoin="round" />
          {Array.from({ length: 7 }, (_, i) => (
            <circle key={i} cx={XL - HALF + 3 + rand(i + 20) * (INNER - 6)} cy={stopperY + 5 + rand(i + 40) * 20} r="1" fill="#6b3410" fill-opacity="0.45" />
          ))}
        </g>
      )}
      {/* the rims of the glass */}
      <path d={`M${XL - HALF - 6} ${TOP} h${INNER + 12} M${XR - HALF - 6} ${TOP} h${INNER + 12}`} stroke="#6f8196" stroke-width="3.4" stroke-linecap="round" />
      <path d={`M${XL - HALF - 4} ${TOP - 0.8} h10 M${XR - HALF - 4} ${TOP - 0.8} h10`} stroke="#ffffff" stroke-opacity="0.8" stroke-width="1" stroke-linecap="round" />
      {stream}
      {jar}
      {outcomeShapes}
    </svg>
  );
};
