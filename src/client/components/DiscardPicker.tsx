import { TOKEN_TYPES, type TokenCounts, type TokenType } from '../../engine/types.ts';
import { TOKEN_INFO } from '../theme.ts';
import { TokenChip } from './Pieces.tsx';

/** Choose tokens to return to the supply when gaining tokens would go over the limit. */
export function DiscardPicker({
  holdings,
  need,
  limit,
  value,
  onChange,
}: {
  /** What the player would hold after gaining, before returning anything. */
  holdings: TokenCounts;
  need: number;
  limit: number;
  value: TokenType[];
  onChange: (next: TokenType[]) => void;
}) {
  const remaining = need - value.length;
  return (
    <div className="discard" role="group" aria-label="Tokens to return">
      <p className="discard__lead">
        That would give you {limit + need} tokens. Choose{' '}
        <strong>
          {need} to return
        </strong>{' '}
        to the supply{value.length > 0 && remaining > 0 ? ` (${remaining} more)` : ''}:
      </p>
      <div className="discard__have">
        {TOKEN_TYPES.filter((t) => holdings[t] > 0).map((t) => {
          const left = holdings[t] - value.filter((v) => v === t).length;
          return (
            <TokenChip
              key={t}
              type={t}
              size="sm"
              count={left}
              onClick={() => onChange([...value, t])}
              disabled={left <= 0 || remaining <= 0}
              label={`Return one ${TOKEN_INFO[t].label.toLowerCase()} (${left} left)`}
            />
          );
        })}
      </div>
      {value.length > 0 ? (
        <div className="discard__chosen">
          <span>Returning</span>
          {value.map((t, i) => (
            <TokenChip
              key={i}
              type={t}
              size="sm"
              selected
              label={`Keep this ${TOKEN_INFO[t].label.toLowerCase()} instead`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
