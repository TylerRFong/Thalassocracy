import type { ReactNode } from 'react';
import { GOODS, type Alliance, type Colony, type GoodCounts, type Level, type TokenType } from '../../engine/types.ts';
import { LEVEL_NUMERAL, TOKEN_INFO } from '../theme.ts';
import { ShipIcon, TokenIcon } from './Icons.tsx';

export function TokenChip({
  type,
  count,
  size = 'md',
  onClick,
  disabled,
  selected,
  label,
  dim,
}: {
  type: TokenType;
  count?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  label?: string;
  dim?: boolean;
}) {
  const className = `chip chip--${type} chip--${size}${selected ? ' is-selected' : ''}${dim ? ' is-dim' : ''}`;
  const title = label ?? `${TOKEN_INFO[type].label}${count !== undefined ? `: ${count}` : ''}`;
  const body = (
    <>
      <TokenIcon type={type} className="chip__icon" />
      {count !== undefined ? <span className="chip__count">{count}</span> : null}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} disabled={disabled} title={title} aria-label={title}>
        {body}
      </button>
    );
  }
  return (
    <span className={className} title={title} role="img" aria-label={title}>
      {body}
    </span>
  );
}

/** A compact "3 × spice" cost pip. */
export function CostPip({ good, n, label, title }: { good: TokenType; n: number; label?: string; title?: string }) {
  return (
    <span className={`pip pip--${good}`} title={title ?? `${n} ${TOKEN_INFO[good].plural}`}>
      <span className="pip__dot">
        <TokenIcon type={good} />
      </span>
      <span className="pip__n">{label ?? n}</span>
    </span>
  );
}

export function CostList({ cost }: { cost: GoodCounts }) {
  return (
    <span className="cost">
      {GOODS.filter((g) => cost[g] > 0).map((g) => (
        <CostPip key={g} good={g} n={cost[g]} />
      ))}
    </span>
  );
}

export function VpSeal({ vp, size = 'md' }: { vp: number; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`seal seal--${size}`} title={`${vp} victory point${vp === 1 ? '' : 's'}`}>
      {vp}
    </span>
  );
}

export type CardHighlight = 'affordable' | 'reachable' | null;

export function ColonyCard({
  colony,
  highlight = null,
  onClick,
  size = 'md',
  badge,
}: {
  colony: Colony;
  highlight?: CardHighlight;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  badge?: ReactNode;
}) {
  const className = `card card--${size} card--${colony.good}${highlight ? ` is-${highlight}` : ''}${onClick ? ' is-interactive' : ''}`;
  const label = `${colony.name}, level ${colony.level} ${TOKEN_INFO[colony.good].label.toLowerCase()} colony, ${colony.vp} VP`;
  const content = (
    <>
      <span className="card__band">
        <TokenIcon type={colony.good} className="card__band-icon" />
        <span className="card__good">{TOKEN_INFO[colony.good].label}</span>
        <span className="card__level">{LEVEL_NUMERAL[colony.level]}</span>
      </span>
      <span className="card__watermark" aria-hidden="true">
        <TokenIcon type={colony.good} />
      </span>
      <span className="card__name">{colony.name}</span>
      <span className="card__foot">
        <CostList cost={colony.cost} />
        {colony.vp > 0 ? <VpSeal vp={colony.vp} /> : null}
      </span>
      {badge ? <span className="card__badge">{badge}</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" className={className} onClick={onClick} aria-label={label}>
      {content}
    </button>
  ) : (
    <span className={className} aria-label={label} role="img">
      {content}
    </span>
  );
}

export function CardBack({
  level,
  caption,
  onClick,
  size = 'md',
  highlight,
}: {
  level: Level;
  caption?: ReactNode;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  highlight?: boolean;
}) {
  const className = `card card--${size} card--back card--back-${level}${onClick ? ' is-interactive' : ''}${highlight ? ' is-reachable' : ''}`;
  const content = (
    <>
      <span className="card__back-art" aria-hidden="true">
        <ShipIcon level={level} />
      </span>
      <span className="card__back-level">{LEVEL_NUMERAL[level]}</span>
      {caption ? <span className="card__back-caption">{caption}</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" className={className} onClick={onClick} aria-label={`Level ${level} deck`}>
      {content}
    </button>
  ) : (
    <span className={className} role="img" aria-label={`Hidden level ${level} colony`}>
      {content}
    </span>
  );
}

export function AllianceTile({
  alliance,
  progress,
  ownerName,
  ownerColor,
}: {
  alliance: Alliance;
  /** The viewer's colonies per good, to show progress. */
  progress?: GoodCounts;
  ownerName?: string;
  ownerColor?: string;
}) {
  const needs = GOODS.filter((g) => alliance.requires[g] > 0);
  const summary = needs.map((g) => `${alliance.requires[g]} ${TOKEN_INFO[g].plural}`).join(', ');
  return (
    <div
      className={`alliance${alliance.ownerId ? ' is-claimed' : ''}`}
      style={ownerColor ? ({ '--owner': ownerColor } as React.CSSProperties) : undefined}
      title={`${alliance.name}: own colonies supplying ${summary}. Worth ${alliance.vp} VP.`}
    >
      <div className="alliance__head">
        <span className="alliance__name">{alliance.name}</span>
        <VpSeal vp={alliance.vp} size="sm" />
      </div>
      {alliance.ownerId ? (
        <div className="alliance__owner">
          Formed by <strong>{ownerName}</strong>
        </div>
      ) : (
        <div className="alliance__needs">
          {needs.map((g) => {
            const need = alliance.requires[g];
            const have = progress ? Math.min(progress[g], need) : undefined;
            return (
              <span key={g} className={`alliance__need${have !== undefined && have >= need ? ' is-met' : ''}`}>
                <CostPip
                  good={g}
                  n={need}
                  label={have !== undefined ? `${have}/${need}` : `×${need}`}
                  title={`${need} ${TOKEN_INFO[g].plural} colonies${have !== undefined ? ` (you have ${have})` : ''}`}
                />
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
