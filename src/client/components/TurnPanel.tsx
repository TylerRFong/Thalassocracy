import { excessAfterGain, paymentFor, tokenTotal, tokensAfterGain, validateDiscard, validateTake } from '../../engine/game.ts';
import { GOODS, LEVELS, type Colony, type Good } from '../../engine/types.ts';
import { TOKEN_INFO, goodsPhrase } from '../theme.ts';
import { DiscardPicker } from './DiscardPicker.tsx';
import { useGame, withSelection } from './gameContext.ts';
import { GearIcon, ShipIcon } from './Icons.tsx';
import { TokenChip } from './Pieces.tsx';

function Supply() {
  const ctx = useGame();
  const { view, me, myTurn, selection } = ctx;
  const picking = myTurn && me !== null;

  const add = (good: Good) => {
    if (!me) return;
    const next = [...selection, good];
    const problem = validateTake(view, me, next);
    if (problem) ctx.flash(problem);
    else ctx.setSelection(next);
  };

  return (
    <div className="supply" aria-label="Supply">
      {GOODS.map((g) => {
        const left = view.supply[g] - selection.filter((s) => s === g).length;
        return (
          <div key={g} className="supply__stack">
            <TokenChip
              type={g}
              size="lg"
              count={left}
              onClick={picking ? () => add(g) : undefined}
              disabled={picking && left <= 0}
              dim={left <= 0}
              label={`${TOKEN_INFO[g].label}: ${left} in supply${picking ? '. Click to select.' : ''}`}
            />
            <span className="supply__label">{TOKEN_INFO[g].label}</span>
          </div>
        );
      })}
      <div className="supply__stack supply__stack--gold">
        <TokenChip
          type="gold"
          size="lg"
          count={view.supply.gold}
          dim={view.supply.gold <= 0}
          label={`Gold: ${view.supply.gold} in supply. Gold is taken by reserving a colony.`}
        />
        <span className="supply__label">Gold</span>
      </div>
    </div>
  );
}

function SelectionTray() {
  const ctx = useGame();
  const { selection } = ctx;
  const slots = Math.max(3, selection.length);
  return (
    <div className="tray" aria-label="Selected goods">
      {Array.from({ length: slots }, (_, i) => {
        const good = selection[i];
        return good ? (
          <TokenChip
            key={i}
            type={good}
            size="md"
            selected
            label={`Remove ${TOKEN_INFO[good].label}`}
            onClick={() => ctx.setSelection(selection.filter((_, j) => j !== i))}
          />
        ) : (
          <span key={i} className="tray__slot" aria-hidden="true" />
        );
      })}
    </div>
  );
}

function affordableCount(me: Pick<Parameters<typeof paymentFor>[0], 'tokens' | 'colonies'>, colonies: Colony[]): number {
  return colonies.filter((c) => paymentFor(me, c.cost)).length;
}

export function TurnPanel() {
  const ctx = useGame();
  const { view, me, myTurn, selection, discard } = ctx;
  const current = view.players[view.current]!;
  const held = me ? tokenTotal(me) : 0;

  let body: React.ReactNode;
  if (view.status === 'finished') {
    body = <p className="turn__hint">The game is over.</p>;
  } else if (!myTurn || !me) {
    body = (
      <p className="turn__waiting">
        {ctx.isBot(current.id) ? <GearIcon className="spin" /> : <ShipIcon className="bob" />}
        <span>
          <strong style={{ color: ctx.colorOf(current.id) }}>{current.name}</strong> is taking their turn…
        </span>
      </p>
    );
  } else {
    const board = LEVELS.flatMap((l) => view.board[l].filter((c): c is Colony => c !== null));
    const reserved = me.reserved.flatMap((r) => (r.colony ? [r.colony] : []));
    const canBuy = affordableCount(me, [...board, ...reserved]);
    const takeProblem = selection.length > 0 ? validateTake(view, me, selection) : null;
    const excess = selection.length > 0 && !takeProblem ? excessAfterGain(view, me, selection) : 0;
    const discardReady = excess === 0 || validateDiscard(view, me, selection, discard) === null;
    const nextTurn =
      selection.length > 0 && !takeProblem && discardReady
        ? affordableCount(withSelection(me, selection, discard), board) - affordableCount(me, board)
        : 0;
    body = (
      <>
        <p className="turn__hint">
          Do one thing: take up to 3 different goods (or 2 of one good if all {view.rules.goodsPerType} are in the
          supply),{' '}
          {canBuy > 0 ? (
            <>
              purchase one of the <strong>{canBuy}</strong> {canBuy === 1 ? 'colony' : 'colonies'} you can afford
              (glowing),
            </>
          ) : (
            'purchase a colony you can afford,'
          )}{' '}
          or reserve a colony and take a gold.
        </p>
        <SelectionTray />
        {takeProblem ? <p className="field-error">{takeProblem}</p> : null}
        {excess > 0 ? (
          <DiscardPicker
            holdings={tokensAfterGain(me, selection)}
            need={excess}
            limit={view.rules.maxTokens}
            value={discard}
            onChange={ctx.setDiscard}
          />
        ) : null}
        {nextTurn > 0 ? (
          <p className="turn__note">
            With these you could afford {nextTurn} more {nextTurn === 1 ? 'colony' : 'colonies'} next turn (dashed
            outline).
          </p>
        ) : null}
        <div className="turn__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={selection.length === 0 || takeProblem !== null || !discardReady}
            onClick={() =>
              ctx.act({ type: 'take', tokens: selection, ...(excess > 0 ? { discard } : {}) })
            }
          >
            Take {selection.length > 0 ? goodsPhrase(selection) : 'goods'}
            {excess > 0 ? <span className="nowrap">, return {excess}</span> : null}
          </button>
          {selection.length > 0 ? (
            <button type="button" className="btn" onClick={() => ctx.setSelection([])}>
              Clear
            </button>
          ) : null}
        </div>
        <div className="turn__secondary">
          <span className="muted small">Taking, reserving or purchasing ends your turn.</span>
          <button type="button" className="link-btn" onClick={() => ctx.act({ type: 'pass' })}>
            Pass
          </button>
        </div>
      </>
    );
  }

  return (
    <section className={`panel turn${myTurn ? ' is-mine' : ''}`} aria-label="Trade">
      <header className="turn__head">
        <h2 className="panel__title">{myTurn ? 'Your turn' : 'Trade'}</h2>
        {me && view.status === 'playing' ? (
          <span className={`turn__count${held >= view.rules.maxTokens ? ' is-full' : ''}`}>
            {held}/{view.rules.maxTokens} tokens
          </span>
        ) : null}
      </header>
      <Supply />
      <div className="turn__body" aria-live="polite">
        {body}
      </div>
    </section>
  );
}
