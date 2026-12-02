import { bonusesOf } from '../../engine/game.ts';
import { LEVELS, type Level } from '../../engine/types.ts';
import { LEVEL_NUMERAL } from '../theme.ts';
import { highlightFor, useGame } from './gameContext.ts';
import { AllianceTile, CardBack, ColonyCard } from './Pieces.tsx';

export function Alliances() {
  const ctx = useGame();
  const progress = ctx.me ? bonusesOf(ctx.me) : undefined;
  return (
    <section className="alliances" aria-label="Alliances">
      <h2 className="section-label">Alliances</h2>
      <div className="alliances__list">
        {ctx.view.alliances.map((a) => (
          <AllianceTile
            key={a.id}
            alliance={a}
            progress={progress}
            ownerName={a.ownerId ? ctx.nameOf(a.ownerId) : undefined}
            ownerColor={a.ownerId ? ctx.colorOf(a.ownerId) : undefined}
          />
        ))}
      </div>
    </section>
  );
}

function deckCaption(count: number | null): string {
  return count === null ? 'Deck' : `${count} left`;
}

function ColonyRow({ level }: { level: Level }) {
  const ctx = useGame();
  const { view } = ctx;
  const slots = view.board[level];
  const count = view.deckCounts[level];
  return (
    <div className={`row row--${level}`} role="group" aria-label={`Level ${LEVEL_NUMERAL[level]} colonies`}>
      <div className="row__deck">
        {count === 0 ? (
          <div className="card card--md card--empty">Deck empty</div>
        ) : (
          <CardBack level={level} caption={deckCaption(count)} onClick={() => ctx.inspect({ kind: 'deck', level })} />
        )}
      </div>
      <div className="row__cards">
        {slots.map((colony, i) =>
          colony ? (
            <ColonyCard
              key={colony.id}
              colony={colony}
              highlight={highlightFor(ctx, colony)}
              onClick={() => ctx.inspect({ kind: 'colony', colonyId: colony.id })}
            />
          ) : (
            <div key={`empty-${i}`} className="card card--md card--empty">
              Sold out
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export function Board() {
  const { view } = useGame();
  // One deck plus the face-up colonies: lets the cards fill the row at every player count.
  const slots = view.rules.boardSize + 1;
  return (
    <section className="board" aria-label="Colonies" style={{ '--slots': slots } as React.CSSProperties}>
      <h2 className="section-label">Colonies for charter</h2>
      {[...LEVELS].reverse().map((level) => (
        <ColonyRow key={level} level={level} />
      ))}
    </section>
  );
}
