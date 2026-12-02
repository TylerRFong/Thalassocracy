import { bonusesOf, playerVp, tokenTotal } from '../../engine/game.ts';
import { GOODS, type PlayerState } from '../../engine/types.ts';
import { TOKEN_INFO } from '../theme.ts';
import { highlightFor, useGame } from './gameContext.ts';
import { GearIcon, SealIcon, ShipIcon, TokenIcon } from './Icons.tsx';
import { CardBack, ColonyCard, TokenChip } from './Pieces.tsx';

function PlayerCard({ player, index }: { player: PlayerState; index: number }) {
  const ctx = useGame();
  const { view } = ctx;
  const isCurrent = view.status === 'playing' && view.current === index;
  const bonuses = bonusesOf(player);
  const vp = playerVp(view, player);
  const held = tokenTotal(player);
  const isMe = ctx.me?.id === player.id;
  return (
    <li>
      <button
        type="button"
        className={`pcard${isCurrent ? ' is-current' : ''}${isMe ? ' is-me' : ''}`}
        style={{ '--flag': ctx.colorOf(player.id) } as React.CSSProperties}
        onClick={() => ctx.inspect({ kind: 'player', playerId: player.id })}
        aria-label={`${player.name}: ${vp} victory points. Show details.`}
      >
        <span className="pcard__head">
          <span className="pcard__order">{index + 1}</span>
          <span className="pcard__name">
            {player.name}
            {isMe ? <span className="tag">you</span> : null}
            {ctx.isBot(player.id) ? (
              <span className="tag tag--bot" title="Played by a bot">
                <GearIcon />
              </span>
            ) : null}
            {!ctx.isConnected(player.id) ? <span className="tag tag--away">away</span> : null}
          </span>
          <span className="pcard__vp" title="Victory points">
            {vp}
            <small>VP</small>
          </span>
        </span>
        {isCurrent ? (
          <span className="pcard__turn">
            <ShipIcon /> taking a turn
          </span>
        ) : null}
        <span className="pcard__grid" aria-label="Colonies and tokens by good">
          <span className="pcard__legend" aria-hidden="true">
            <span title="Colonies owned">col</span>
            <span title="Tokens held">tok</span>
          </span>
          {GOODS.map((g) => (
            <span key={g} className={`pcard__good pcard__good--${g}`} title={`${TOKEN_INFO[g].label}: ${bonuses[g]} colonies, ${player.tokens[g]} tokens`}>
              <span className="pcard__bonus">
                <TokenIcon type={g} />
                {bonuses[g]}
              </span>
              <span className="pcard__tokens">{player.tokens[g]}</span>
            </span>
          ))}
          <span className="pcard__good pcard__good--gold" title={`Gold: ${player.tokens.gold} tokens`}>
            <span className="pcard__bonus">
              <TokenIcon type="gold" />
            </span>
            <span className="pcard__tokens">{player.tokens.gold}</span>
          </span>
        </span>
        <span className="pcard__foot">
          <span title="Tokens held">
            {held}/{view.rules.maxTokens} tokens
          </span>
          <span title="Colonies owned">
            {player.colonies.length} {player.colonies.length === 1 ? 'colony' : 'colonies'}
          </span>
          <span title="Reserved colonies">{player.reserved.length} reserved</span>
          {player.alliances.length > 0 ? (
            <span className="pcard__alliances" title={`${player.alliances.length} alliance(s)`}>
              <SealIcon /> {player.alliances.length}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export function PlayerList() {
  const { view } = useGame();
  return (
    <section className="players" aria-label="Captains in turn order">
      <h2 className="section-label">Captains</h2>
      <ol className="players__list">
        {view.players.map((p, i) => (
          <PlayerCard key={p.id} player={p} index={i} />
        ))}
      </ol>
    </section>
  );
}

export function Harbour() {
  const ctx = useGame();
  const { me, view } = ctx;
  if (!me) {
    return (
      <section className="panel harbour harbour--spectator">
        <p>You are watching this game.</p>
      </section>
    );
  }
  const bonuses = bonusesOf(me);
  const vp = playerVp(view, me);
  const allianceVp = view.alliances.filter((a) => a.ownerId === me.id).reduce((n, a) => n + a.vp, 0);
  const held = tokenTotal(me);
  return (
    <section className="panel harbour" aria-label="Your harbour" style={{ '--flag': ctx.colorOf(me.id) } as React.CSSProperties}>
      <header className="harbour__head">
        <h2 className="panel__title">Your harbour</h2>
        <span
          className="harbour__vp"
          title={`${vp - allianceVp} VP from colonies${allianceVp ? `, ${allianceVp} from alliances` : ''}`}
        >
          <strong>{vp}</strong> VP
        </span>
        <span className={`harbour__limit${held >= view.rules.maxTokens ? ' is-full' : ''}`}>
          {held}/{view.rules.maxTokens} tokens
        </span>
      </header>
      <p className="harbour__caption">Buying power: colonies + tokens of each good</p>
      <div className="harbour__body">
        <div className="harbour__power" aria-label="Buying power by good">
          {GOODS.map((g) => (
            <div key={g} className="power" title={`${TOKEN_INFO[g].label}: ${bonuses[g]} from colonies + ${me.tokens[g]} tokens`}>
              <TokenChip type={g} size="sm" />
              <span className="power__total">{bonuses[g] + me.tokens[g]}</span>
              <span className="power__split">
                {bonuses[g]}+{me.tokens[g]}
              </span>
            </div>
          ))}
          <div className="power power--gold" title="Gold covers any missing good">
            <TokenChip type="gold" size="sm" />
            <span className="power__total">{me.tokens.gold}</span>
            <span className="power__split">wild</span>
          </div>
        </div>
        <div className="harbour__reserved">
          <h3 className="harbour__sub">
            Reserved {me.reserved.length}/{view.rules.maxReserved}
          </h3>
          {me.reserved.length === 0 ? (
            <p className="harbour__none">None yet. Reserving secures a colony for later and gives you a gold.</p>
          ) : null}
          <div className="harbour__cards" hidden={me.reserved.length === 0}>
            {me.reserved.map((r, i) =>
              r.colony ? (
                <ColonyCard
                  key={r.colony.id}
                  colony={r.colony}
                  size="sm"
                  highlight={highlightFor(ctx, r.colony)}
                  onClick={() => ctx.inspect({ kind: 'colony', colonyId: r.colony!.id })}
                  badge={r.hidden ? 'secret' : undefined}
                />
              ) : (
                <CardBack key={i} level={r.level} size="sm" />
              ),
            )}
            {Array.from({ length: view.rules.maxReserved - me.reserved.length }, (_, i) => (
              <div key={`slot-${i}`} className="card card--sm card--slot" aria-hidden="true" />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
