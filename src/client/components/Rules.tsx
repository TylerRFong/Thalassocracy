import { DESIGN } from '../../engine/rules.ts';
import { GOODS } from '../../engine/types.ts';
import { TOKEN_INFO } from '../theme.ts';
import { Modal } from './Modal.tsx';
import { TokenChip } from './Pieces.tsx';

export function RulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How to play" onClose={onClose} wide className="rules">
      <p className="rules__lede">
        Build a maritime trading empire. Gather goods, found colonies that supply them, and form alliances. The first
        captain to reach <strong>{DESIGN.targetVp} victory points</strong> brings the game to its final round.
      </p>

      <div className="rules__goods">
        {GOODS.map((g) => (
          <span key={g} className="rules__good">
            <TokenChip type={g} size="sm" /> {TOKEN_INFO[g].label}
          </span>
        ))}
        <span className="rules__good">
          <TokenChip type="gold" size="sm" /> Gold (wild)
        </span>
      </div>

      <section>
        <h3>On your turn</h3>
        <p>Do exactly one of these. Each one ends your turn.</p>
        <ul>
          <li>
            <strong>Take goods:</strong> up to 3 goods of different kinds, or 2 goods of one kind if that good's supply
            is full.
          </li>
          <li>
            <strong>Reserve:</strong> take 1 gold and reserve a colony, either one face-up on the board or the top of a
            level's deck. You can hold up to {DESIGN.maxReserved} reserved colonies.
          </li>
          <li>
            <strong>Purchase:</strong> buy one colony from the board or from your reserve.
          </li>
        </ul>
        <p>
          You can hold at most {DESIGN.maxTokens} tokens, gold included. If taking tokens would put you over, return
          tokens of your choice to the supply to get back down to {DESIGN.maxTokens}.
        </p>
      </section>

      <section>
        <h3>Colonies</h3>
        <p>
          Each colony supplies one good: once you own it, it counts as a permanent extra token of that good whenever you
          buy. Pay the rest of a colony's price with goods tokens, and use gold for anything you're missing. A colony
          taken from the board is replaced immediately.
        </p>
        <table className="rules__table">
          <thead>
            <tr>
              <th>Level</th>
              <th>Kinds of goods</th>
              <th>Total cost</th>
              <th>Victory points</th>
            </tr>
          </thead>
          <tbody>
            {([1, 2, 3] as const).map((level) => {
              const spec = DESIGN.levels[level];
              return (
                <tr key={level}>
                  <td>{['I', 'II', 'III'][level - 1]}</td>
                  <td>
                    {spec.distinctGoods[0]}–{spec.distinctGoods[1]}
                  </td>
                  <td>
                    {spec.totalCost[0]}–{spec.totalCost[1]}
                  </td>
                  <td>
                    {spec.vp[0]}–{spec.vp[1]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>Every colony costs at least {DESIGN.minLargestCost} of one of its goods, so no price is a flat 1-1-1.</p>
      </section>

      <section>
        <h3>Alliances</h3>
        <p>
          Each alliance needs either 3 colonies of each of 3 goods, or 4 colonies of each of 2 goods. You form it
          automatically the moment your colonies qualify, and it is worth {DESIGN.allianceVp} victory points. Each
          alliance can only be formed once.
        </p>
      </section>

      <section>
        <h3>Winning</h3>
        <p>
          When someone reaches {DESIGN.targetVp} or more victory points, the current round is completed so that everyone
          has played the same number of turns. Then the most victory points wins. Ties go to the captain with the fewest
          colonies; if still tied, they share the victory.
        </p>
      </section>

      <section className="rules__notes">
        <h3>Prototype notes</h3>
        <ul>
          <li>Colonies are generated endlessly, so a level's row is always refilled.</li>
          <li>A colony reserved blind from a deck stays hidden from opponents until the game ends.</li>
          <li>Gold only comes from reserving, so with no gold left you can't reserve.</li>
          <li>When returning tokens, any of yours can go back, including gold and the tokens you just took.</li>
          <li>A colony's victory points follow from how hard its price is to pay: a larger total, or one concentrated on a single good.</li>
          <li>
            You may pass if you can't (or won't) do anything else. If every player passes in a row, nothing can change any
            more, so the game is scored as it stands.
          </li>
        </ul>
      </section>
    </Modal>
  );
}
