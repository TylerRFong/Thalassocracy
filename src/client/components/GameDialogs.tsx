import { useState } from 'react';
import {
  bonusesOf,
  excessAfterGain,
  findOnBoard,
  paymentFor,
  playerVp,
  reserveProblem,
  shortfall,
  tokensAfterGain,
  validateDiscard,
} from '../../engine/game.ts';
import { GOODS, TOKEN_TYPES, type Colony, type Level, type TokenCounts, type TokenType } from '../../engine/types.ts';
import { LEVEL_NUMERAL, TOKEN_INFO } from '../theme.ts';
import { DiscardPicker } from './DiscardPicker.tsx';
import { useGame } from './gameContext.ts';
import { CrownIcon, SealIcon } from './Icons.tsx';
import { Modal } from './Modal.tsx';
import { CardBack, ColonyCard, CostPip, TokenChip } from './Pieces.tsx';

function Payment({ pay }: { pay: TokenCounts }) {
  const parts = TOKEN_TYPES.filter((t) => pay[t] > 0);
  if (parts.length === 0) return <span className="muted">nothing: your colonies cover it all</span>;
  return (
    <span className="payment">
      {parts.map((t) => (
        <CostPip key={t} good={t} n={pay[t]} />
      ))}
    </span>
  );
}

function findColony(ctx: ReturnType<typeof useGame>, colonyId: string) {
  const onBoard = findOnBoard(ctx.view, colonyId)?.colony;
  if (onBoard) return { colony: onBoard, where: 'board' as const };
  const mine = ctx.me?.reserved.find((r) => r.colony?.id === colonyId)?.colony;
  if (mine) return { colony: mine, where: 'mine' as const };
  for (const p of ctx.view.players) {
    const theirs = p.reserved.find((r) => r.colony?.id === colonyId)?.colony;
    if (theirs) return { colony: theirs, where: 'theirs' as const };
    const owned = p.colonies.find((c) => c.id === colonyId);
    if (owned) return { colony: owned, where: 'owned' as const };
  }
  return null;
}

/** Reserving gives a gold; at the token limit the player must also choose a token to return. */
function useGoldReturn() {
  const { view, me } = useGame();
  const [discard, setDiscard] = useState<TokenType[]>([]);
  const excess = me ? excessAfterGain(view, me, ['gold']) : 0;
  return {
    ready: !me || excess === 0 || validateDiscard(view, me, ['gold'], discard) === null,
    discard: excess > 0 ? { discard } : {},
    picker:
      me && excess > 0 ? (
        <DiscardPicker
          holdings={tokensAfterGain(me, ['gold'])}
          need={excess}
          limit={view.rules.maxTokens}
          value={discard}
          onChange={setDiscard}
        />
      ) : null,
  };
}

export function ColonyDialog({ colonyId, onClose }: { colonyId: string; onClose: () => void }) {
  const ctx = useGame();
  const { view, me, myTurn, selection } = ctx;
  const goldReturn = useGoldReturn();
  const found = findColony(ctx, colonyId);
  if (!found) {
    return (
      <Modal title="Colony" onClose={onClose}>
        <p>That colony is no longer available.</p>
      </Modal>
    );
  }
  const { colony, where } = found;
  const purchasable = where === 'board' || where === 'mine';
  const pay = me ? paymentFor(me, colony.cost) : null;
  const missing = me ? shortfall(me.tokens, bonusesOf(me), colony.cost) : 0;
  const reserveBlock = me && where === 'board' ? reserveProblem(view, me) : 'Not on the board.';
  const canAct = view.status === 'playing' && myTurn && me !== null;
  const canReserve = canAct && where === 'board' && reserveBlock === null;

  return (
    <Modal title={colony.name} onClose={onClose} className="colony-dialog">
      <div className="colony-dialog__grid">
        <ColonyCard colony={colony} size="lg" />
        <div className="colony-dialog__info">
          <p>
            A level {LEVEL_NUMERAL[colony.level]} colony supplying <strong>{TOKEN_INFO[colony.good].plural}</strong>.
            Owning it counts as one {TOKEN_INFO[colony.good].label.toLowerCase()} toward every future purchase.
          </p>
          <dl className="facts">
            <dt>Worth</dt>
            <dd>
              {colony.vp} victory point{colony.vp === 1 ? '' : 's'}
            </dd>
            <dt>Price</dt>
            <dd>
              <span className="payment">
                {GOODS.filter((g) => colony.cost[g] > 0).map((g) => (
                  <CostPip key={g} good={g} n={colony.cost[g]} />
                ))}
              </span>
            </dd>
            {me && purchasable ? (
              <>
                <dt>You would pay</dt>
                <dd>
                  {pay ? (
                    <Payment pay={pay} />
                  ) : (
                    <span className="short">
                      {missing} more {missing === 1 ? 'good' : 'goods'} needed
                    </span>
                  )}
                </dd>
              </>
            ) : null}
            {where === 'theirs' ? (
              <>
                <dt>Status</dt>
                <dd>Reserved by another captain</dd>
              </>
            ) : null}
            {where === 'owned' ? (
              <>
                <dt>Status</dt>
                <dd>Already chartered</dd>
              </>
            ) : null}
          </dl>

          {canReserve ? goldReturn.picker : null}
          {canAct && purchasable ? (
            <div className="dialog-actions">
              {purchasable ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!pay}
                  title={pay ? 'Purchase this colony. Ends your turn.' : `You need ${missing} more goods.`}
                  onClick={() => ctx.act({ type: 'buy', colonyId: colony.id })}
                >
                  Purchase
                </button>
              ) : null}
              {where === 'board' ? (
                <button
                  type="button"
                  className="btn"
                  disabled={!canReserve || !goldReturn.ready}
                  title={reserveBlock ?? 'Take 1 gold and reserve this colony. Ends your turn.'}
                  onClick={() => ctx.act({ type: 'reserve', colonyId: colony.id, ...goldReturn.discard })}
                >
                  Reserve &amp; take <TokenChip type="gold" size="xs" />
                </button>
              ) : null}
            </div>
          ) : null}
          {canAct && pay && purchasable && selection.length > 0 ? (
            <p className="muted small">Purchasing is your whole turn: the goods you selected won&rsquo;t be taken.</p>
          ) : null}
          {canAct && where === 'board' && reserveBlock ? <p className="muted small">Can&rsquo;t reserve: {reserveBlock}</p> : null}
          {view.status === 'playing' && !myTurn && purchasable && me ? (
            <p className="muted small">You can act on your turn.</p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

export function DeckDialog({ level, onClose }: { level: Level; onClose: () => void }) {
  const ctx = useGame();
  const { view, me, myTurn } = ctx;
  const goldReturn = useGoldReturn();
  const block = me ? reserveProblem(view, me) : 'Spectators cannot reserve.';
  const count = view.deckCounts[level];
  const canAct = myTurn && view.status === 'playing';
  return (
    <Modal title={`Level ${LEVEL_NUMERAL[level]} deck`} onClose={onClose} className="deck-dialog">
      <div className="colony-dialog__grid">
        <CardBack level={level} size="lg" caption={count === null ? 'Endless' : `${count} left`} />
        <div className="colony-dialog__info">
          <p>
            Reserve the top colony of this deck without seeing it first. You take 1 gold, and the colony stays hidden from
            the other captains until you purchase it or the game ends.
          </p>
          <dl className="facts">
            <dt>Costs</dt>
            <dd>
              {view.rules.levels[level].totalCost[0]}–{view.rules.levels[level].totalCost[1]} goods
            </dd>
            <dt>Worth</dt>
            <dd>
              {view.rules.levels[level].vp[0]}–{view.rules.levels[level].vp[1]} VP
            </dd>
          </dl>
          {canAct && !block ? goldReturn.picker : null}
          {canAct ? (
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={block !== null || !goldReturn.ready}
                onClick={() => ctx.act({ type: 'reserveBlind', level, ...goldReturn.discard })}
              >
                Reserve blind &amp; take <TokenChip type="gold" size="xs" />
              </button>
            </div>
          ) : null}
          {canAct && block ? <p className="muted small">Can&rsquo;t reserve: {block}</p> : null}
        </div>
      </div>
    </Modal>
  );
}

export function PlayerDialog({ playerId, onClose }: { playerId: string; onClose: () => void }) {
  const ctx = useGame();
  const { view } = ctx;
  const player = view.players.find((p) => p.id === playerId);
  if (!player) return null;
  const vp = playerVp(view, player);
  const alliances = view.alliances.filter((a) => a.ownerId === player.id);
  const byGood = GOODS.map((g) => ({ good: g, colonies: player.colonies.filter((c) => c.good === g) }));
  return (
    <Modal title={player.name} onClose={onClose} wide className="player-dialog">
      <p className="player-dialog__summary">
        <span className="seal seal--md">{vp}</span> victory points · {player.colonies.length} colonies ·{' '}
        {player.turns} turns played
      </p>
      <div className="player-dialog__tokens">
        {TOKEN_TYPES.map((t) => (
          <TokenChip key={t} type={t} size="sm" count={player.tokens[t]} />
        ))}
      </div>
      <h3>Colonies</h3>
      {player.colonies.length === 0 ? <p className="muted">None yet.</p> : null}
      <div className="player-dialog__colonies">
        {byGood
          .filter((group) => group.colonies.length > 0)
          .map((group) => (
            <div key={group.good} className="player-dialog__group">
              {group.colonies.map((c: Colony) => (
                <ColonyCard key={c.id} colony={c} size="sm" />
              ))}
            </div>
          ))}
      </div>
      <h3>Reserved</h3>
      {player.reserved.length === 0 ? <p className="muted">None.</p> : null}
      <div className="player-dialog__colonies">
        {player.reserved.map((r, i) =>
          r.colony ? <ColonyCard key={r.colony.id} colony={r.colony} size="sm" /> : <CardBack key={i} level={r.level} size="sm" caption="hidden" />,
        )}
      </div>
      {alliances.length > 0 ? (
        <>
          <h3>Alliances</h3>
          <ul className="player-dialog__alliances">
            {alliances.map((a) => (
              <li key={a.id}>
                <SealIcon /> {a.name} (+{a.vp} VP)
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Modal>
  );
}

export function GameOverDialog({
  isHost,
  onRematch,
  onLobby,
  onLeave,
  onClose,
}: {
  isHost: boolean;
  onRematch: () => void;
  onLobby: (() => void) | null;
  onLeave: () => void;
  onClose: () => void;
}) {
  const ctx = useGame();
  const result = ctx.view.result;
  if (!result) return null;
  const winners = result.winners.map((id) => ctx.nameOf(id));
  const iWon = ctx.me ? result.winners.includes(ctx.me.id) : false;
  const title =
    winners.length > 1 ? `Shared victory: ${winners.join(' & ')}` : iWon ? 'Victory is yours!' : `${winners[0]} rules the waves`;
  const top = result.standings[0];
  const tieBroken = top && result.standings.some((s) => s.vp === top.vp && s.rank > 1);
  return (
    <Modal title={title} onClose={onClose} className="gameover">
      <p className="gameover__reason">
        {result.reason === 'stalemate'
          ? 'Every captain passed in a row, so the game was scored as it stood.'
          : `After ${ctx.view.round} rounds, the final round is complete.`}
        {tieBroken ? ' Tied on points: the captain with fewer colonies wins.' : ''}
      </p>
      <table className="standings">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Captain</th>
            <th scope="col">VP</th>
            <th scope="col">Colonies</th>
            <th scope="col">Alliances</th>
          </tr>
        </thead>
        <tbody>
          {result.standings.map((s) => (
            <tr key={s.playerId} className={s.rank === 1 ? 'is-winner' : ''}>
              <td>{s.rank === 1 ? <CrownIcon className="gameover__crown" /> : s.rank}</td>
              <td>
                <span className="standings__flag" style={{ background: ctx.colorOf(s.playerId) }} />
                {s.name}
              </td>
              <td>
                <strong>{s.vp}</strong>
              </td>
              <td>
                {s.colonies} <span className="muted">({s.colonyVp} VP)</span>
              </td>
              <td>{s.allianceVp} VP</td>
            </tr>
          ))}
        </tbody>
      </table>
      {ctx.view.seed !== null ? <p className="muted small">Game seed {ctx.view.seed}</p> : null}
      <div className="dialog-actions">
        {isHost ? (
          <button type="button" className="btn btn--primary" onClick={onRematch}>
            Rematch
          </button>
        ) : (
          <span className="muted">Waiting for the host to start a rematch…</span>
        )}
        {isHost && onLobby ? (
          <button type="button" className="btn" onClick={onLobby}>
            Back to harbour
          </button>
        ) : null}
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          View the board
        </button>
        <button type="button" className="btn btn--ghost" onClick={onLeave}>
          Leave
        </button>
      </div>
    </Modal>
  );
}
