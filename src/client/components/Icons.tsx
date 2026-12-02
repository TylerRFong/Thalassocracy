import type { SVGProps } from 'react';
import type { TokenType } from '../../engine/types.ts';

type IconProps = SVGProps<SVGSVGElement> & { size?: number | string; title?: string };

function Svg({ size = '1em', title, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/** Details drawn over a silhouette in translucent black, so they read on any token colour. */
const DETAIL = { stroke: '#000', strokeOpacity: 0.32, fill: 'none', strokeLinecap: 'round' as const };

export function SpicesIcon(props: IconProps) {
  // Star anise: eight seed pods around a centre.
  return (
    <Svg {...props}>
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d="M12 11.2 C10.7 8.8 10.8 5.6 12 3.1 C13.2 5.6 13.3 8.8 12 11.2 Z"
          transform={`rotate(${i * 45} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="1.9" />
      {Array.from({ length: 8 }, (_, i) => (
        <ellipse key={i} cx="12" cy="6.6" rx="0.55" ry="0.95" transform={`rotate(${i * 45} 12 12)`} fill="#000" fillOpacity="0.3" />
      ))}
    </Svg>
  );
}

export function TeaIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12.6 21.2 C5.4 17.8 4.4 9.2 11.6 2.8 C19.4 8.2 19.6 16.8 12.6 21.2 Z" />
      <path d="M12.4 20.2 C12.1 14.8 12.2 9.4 11.7 4.6" {...DETAIL} strokeWidth="1.1" />
      <path d="M12.2 15.6 L8.6 12.6 M12.1 11.6 L9.3 9.2 M12.3 13.4 L15.6 10.6 M12.1 9.4 L14.6 7.4" {...DETAIL} strokeWidth="0.8" />
    </Svg>
  );
}

export function SugarIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3 L20.2 7.4 L12 11.8 L3.8 7.4 Z" />
      <path d="M3.8 7.4 L12 11.8 L12 21.2 L3.8 16.8 Z" opacity="0.78" />
      <path d="M20.2 7.4 L20.2 16.8 L12 21.2 L12 11.8 Z" opacity="0.56" />
      <path d="M12 3 L20.2 7.4 L12 11.8 L3.8 7.4 Z M12 11.8 V21.2" {...DETAIL} strokeWidth="0.7" />
    </Svg>
  );
}

export function IvoryIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.6 20.8 C3.8 12.8 8.4 5.6 19.6 2.9 C13.9 7.2 11.2 13 10.9 20.8 Z" />
      <path d="M4.5 17.4 L11 17.4 M4.4 19.1 L10.9 19.1" {...DETAIL} strokeWidth="0.9" />
      <path d="M9.6 8.4 C11.6 6.4 14 5 16.6 4.2" {...DETAIL} strokeOpacity="0.22" strokeWidth="0.8" />
    </Svg>
  );
}

export function CacaoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <g transform="rotate(-32 12 12)">
        <path d="M12 2.2 C17.6 6 17.6 18 12 21.8 C6.4 18 6.4 6 12 2.2 Z" />
        <path d="M12 3.6 C10.2 9 10.2 15 12 20.4 M12 3.6 C13.8 9 13.8 15 12 20.4 M12 3.6 C8 9 8 15 12 20.4 M12 3.6 C16 9 16 15 12 20.4" {...DETAIL} strokeWidth="0.75" />
      </g>
    </Svg>
  );
}

export function GoldIcon(props: IconProps) {
  // An anchor, struck into every Thalassocracy doubloon.
  return (
    <Svg {...props} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="4.6" r="2.1" />
      <path d="M12 6.8 V20.4 M8 9.6 H16" />
      <path d="M4.6 13.6 C5 18 8.4 20.4 12 20.4 C15.6 20.4 19 18 19.4 13.6" />
      <path d="M3.4 15.2 L4.6 13.2 L6.6 14.4 M20.6 15.2 L19.4 13.2 L17.4 14.4" />
    </Svg>
  );
}

const ICONS: Record<TokenType, (p: IconProps) => React.JSX.Element> = {
  spices: SpicesIcon,
  tea: TeaIcon,
  sugar: SugarIcon,
  ivory: IvoryIcon,
  cacao: CacaoIcon,
  gold: GoldIcon,
};

export function TokenIcon({ type, ...props }: IconProps & { type: TokenType }) {
  const Icon = ICONS[type];
  return <Icon {...props} />;
}

type Point = readonly [number, number];

interface SquareMast {
  x: number;
  top: number;
  width: number;
}

/** A lateen sail hangs from a diagonal yard: tack low and forward, peak high and aft, clew low and aft. */
interface LateenMast {
  x: number;
  top: number;
  base: number;
  tack: Point;
  peak: Point;
  clew: Point;
}

const SHIP_DECK = 15.6;
/** The raised aftcastle takes up at least a third of each hull. */
const AFTCASTLE_SHARE = 0.36;

/**
 * Deck-back ships for each colony level, stern to bow (the bow faces right). They share
 * one scale, so the ships grow with the level.
 */
const SHIPS: Record<
  1 | 2 | 3,
  { stern: number; bow: number; bowsprit: boolean; square: SquareMast[]; lateen: LateenMast[] }
> = {
  // A small one-masted ship.
  1: { stern: 7.4, bow: 24.6, bowsprit: true, square: [{ x: 18.6, top: 2.8, width: 9.2 }], lateen: [] },
  // A caravel with two lateen sails (and, like a caravel, no bowsprit).
  2: {
    stern: 4.4,
    bow: 27.6,
    bowsprit: false,
    square: [],
    lateen: [
      { x: 6.2, top: 6, base: 14.2, tack: [11.4, 12.8], peak: [2.4, 3.2], clew: [3.8, 12.6] },
      { x: 16.4, top: 3, base: SHIP_DECK, tack: [26.2, 13.8], peak: [9.4, 0.8], clew: [12.2, 13.3] },
    ],
  },
  // A carrack: square-rigged main and fore masts, and a lateen mizzen.
  3: {
    stern: 1.6,
    bow: 30.4,
    bowsprit: true,
    square: [
      { x: 16, top: 2.4, width: 7.6 },
      { x: 24, top: 4.4, width: 6.6 },
    ],
    lateen: [{ x: 4.2, top: 5.6, base: 14.2, tack: [10, 12.6], peak: [1.4, 3.6], clew: [2.2, 12.6] }],
  },
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A hull with a raised aftcastle; its length sets the size of the ship. */
function hullPath(stern: number, bow: number): string {
  const length = bow - stern;
  const castle = r2(stern + length * AFTCASTLE_SHARE);
  return (
    `M${stern} 14.2 H${castle} L${r2(castle + 0.4)} ${SHIP_DECK} H${bow} ` +
    `L${r2(bow - length * 0.118)} 20.6 H${r2(stern + length * 0.125)} Z`
  );
}

/** A square sail filled with wind: straight along the yard, billowing at the sides and foot. */
function squareSail(cx: number, top: number, bottom: number, width: number): string {
  const left = cx - width / 2;
  const right = cx + width / 2;
  const mid = (top + bottom) / 2;
  return (
    `M${left} ${top} Q${left - 0.7} ${mid} ${left + 0.4} ${bottom} ` +
    `Q${cx} ${bottom + 1.3} ${right - 0.4} ${bottom} Q${right + 0.7} ${mid} ${right} ${top} Z`
  );
}

/** A triangular lateen sail, its leech and foot bellied out a little. */
function lateenSail([tx, ty]: Point, [px, py]: Point, [cx, cy]: Point): string {
  const leech = `${r2((px + cx) / 2 - 1.2)} ${r2((py + cy) / 2)}`;
  const foot = `${r2((cx + tx) / 2)} ${r2((cy + ty) / 2 + 0.9)}`;
  return `M${tx} ${ty} L${px} ${py} Q${leech} ${cx} ${cy} Q${foot} ${tx} ${ty} Z`;
}

/** The yard a lateen sail hangs from, running a little past both ends of the sail. */
function lateenYard([tx, ty]: Point, [px, py]: Point): string {
  const len = Math.hypot(px - tx, py - ty);
  const ux = (px - tx) / len;
  const uy = (py - ty) / len;
  return `M${r2(tx - ux * 0.8)} ${r2(ty - uy * 0.8)} L${r2(px + ux * 0.8)} ${r2(py + uy * 0.8)}`;
}

/**
 * A ship for each colony level: a small one-masted ship (I), a caravel with two lateen sails
 * (II), and a carrack with two square-rigged masts and a lateen mizzen (III).
 */
export function ShipIcon({ level = 1, ...props }: IconProps & { level?: 1 | 2 | 3 }) {
  const ship = SHIPS[level];
  const masts = [...ship.square, ...ship.lateen];
  const main = masts.reduce((a, b) => (b.top < a.top ? b : a));
  return (
    <Svg viewBox="0 0 32 24" {...props}>
      <path d={hullPath(ship.stern, ship.bow)} />
      {ship.bowsprit ? (
        <path
          d={`M${r2(ship.bow - 1.2)} 15.8 L${r2(ship.bow + 1.2)} 12.6`}
          stroke="currentColor"
          strokeWidth="0.9"
          strokeLinecap="round"
          fill="none"
        />
      ) : null}
      {ship.lateen.map(({ x, top, base, tack, peak, clew }, i) => (
        <g key={`lateen-${i}`}>
          <rect x={x - 0.4} y={top} width={0.8} height={base - top} />
          <path d={lateenSail(tack, peak, clew)} opacity={i === ship.lateen.length - 1 ? 0.72 : 0.62} />
          <path d={lateenYard(tack, peak)} stroke="currentColor" strokeWidth="0.65" strokeLinecap="round" fill="none" />
        </g>
      ))}
      {ship.square.map(({ x, top, width }, i) => {
        const height = SHIP_DECK - top;
        const topsailTop = top + height * 0.13;
        const courseTop = top + height * 0.54;
        return (
          <g key={`square-${i}`}>
            <rect x={x - 0.4} y={top} width={0.8} height={height} />
            <path d={squareSail(x, topsailTop, top + height * 0.42, width * 0.76)} opacity="0.72" />
            <path d={squareSail(x, courseTop, SHIP_DECK - 1.9, width)} opacity="0.72" />
            <rect x={x - width * 0.38 - 0.6} y={topsailTop - 0.4} width={width * 0.76 + 1.2} height={0.8} rx={0.4} />
            <rect x={x - width / 2 - 0.6} y={courseTop - 0.4} width={width + 1.2} height={0.8} rx={0.4} />
          </g>
        );
      })}
      <path d={`M${main.x} ${main.top - 0.2} L${main.x + 3.4} ${main.top + 0.8} L${main.x} ${main.top + 1.8} Z`} />
      <path
        d="M1 22.6 q2 -1.1 4 0 t4 0 t4 0 t4 0 t4 0 t4 0 t4 0"
        stroke="currentColor"
        strokeWidth="0.7"
        strokeLinecap="round"
        fill="none"
        opacity="0.45"
      />
    </Svg>
  );
}

export function GearIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        fillRule="evenodd"
        d="M10.3 2.5h3.4l.5 2.4c.6.2 1.2.5 1.7.9l2.3-.8 1.7 2.9-1.8 1.6c.1.6.1 1.3 0 1.9l1.8 1.6-1.7 2.9-2.3-.8c-.5.4-1.1.7-1.7.9l-.5 2.4h-3.4l-.5-2.4c-.6-.2-1.2-.5-1.7-.9l-2.3.8-1.7-2.9 1.8-1.6c-.1-.6-.1-1.3 0-1.9L4.2 8.3l1.7-2.9 2.3.8c.5-.4 1.1-.7 1.7-.9zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"
        transform="translate(0 0.5)"
      />
    </Svg>
  );
}

export function CrownIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 8.2 L7.6 12 L12 4.6 L16.4 12 L21 8.2 L19.2 18 H4.8 Z" />
      <path d="M4.8 19.4 H19.2 V21 H4.8 Z" />
    </Svg>
  );
}

export function SealIcon(props: IconProps) {
  // Two interlocked rings: an alliance.
  return (
    <Svg {...props} fill="none" stroke="currentColor" strokeWidth="2.2">
      <circle cx="9" cy="12" r="5.6" />
      <circle cx="15" cy="12" r="5.6" />
    </Svg>
  );
}

export function CompassRose({ size = 120, ...rest }: IconProps) {
  const points = Array.from({ length: 16 }, (_, i) => i);
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true" {...rest}>
      <circle r="47" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="0.8" />
      <circle r="43" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="0.5" strokeDasharray="1.2 2.2" />
      {points.map((i) => {
        const long = i % 4 === 0;
        const mid = i % 2 === 0;
        const r = long ? 46 : mid ? 32 : 22;
        const w = long ? 6.5 : mid ? 4.5 : 3;
        return (
          <g key={i} transform={`rotate(${i * 22.5})`}>
            <path d={`M0 ${-r} L${w} 0 L0 0 Z`} fill="currentColor" opacity={long ? 0.95 : mid ? 0.7 : 0.5} />
            <path d={`M0 ${-r} L${-w} 0 L0 0 Z`} fill="currentColor" opacity={long ? 0.55 : mid ? 0.4 : 0.3} />
          </g>
        );
      })}
      <circle r="4" fill="var(--sea-900, #0b1a26)" stroke="currentColor" strokeWidth="1.2" />
      <text y="-36.5" textAnchor="middle" fontSize="7" fill="var(--sea-900, #0b1a26)" fontFamily="serif" fontWeight="bold">
        N
      </text>
    </svg>
  );
}
