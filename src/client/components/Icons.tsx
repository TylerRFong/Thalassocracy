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

export function ShipIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2.6 15.2 H21.4 L18.4 19.8 H5.6 Z" />
      <path d="M11.4 2.6 H12.6 V15.2 H11.4 Z" />
      <path d="M13.2 3.8 C17 6.4 18.6 9.8 18.6 13.8 H13.2 Z" opacity="0.85" />
      <path d="M10.8 5.6 C8 7.6 6.6 10.2 6.4 13.8 H10.8 Z" opacity="0.7" />
      <path d="M12.6 2.6 L16 3.6 L12.6 4.6 Z" />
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
