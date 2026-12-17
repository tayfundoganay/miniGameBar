import { CATEGORIES, DIFFICULTY_FACTOR, LEVEL_FACTOR, TOP_POINTS, describeWeight, formatWeight, weightOf } from '../core/scoring';
import { DIFFICULTIES, LEVEL_NAMES, type GameDefinition } from '../core/types';

/** Small "×1,5" badge with the breakdown as a tooltip. */
export function WeightTag({ game, level }: { game: GameDefinition; level?: number }) {
  const w = weightOf(game, level);
  return (
    <span class={`tag weight w-${w.category}`} title={`Puan çarpanı: ${describeWeight(game, level)}`}>
      {formatWeight(w.total)} puan
    </span>
  );
}

/** One line under a game's rules: its weight and why. */
export function WeightLine({ game, level }: { game: GameDefinition; level?: number }) {
  const w = weightOf(game, level);
  return (
    <p class="weight-line">
      <b>Puan çarpanı {formatWeight(w.total)}</b> <span class="muted">({describeWeight(game, level)})</span>
      <br />
      <small class="muted">
        1. olan {Math.round(TOP_POINTS * w.total)}, sonuncu {Math.round(w.total)} puan alır.
      </small>
    </p>
  );
}

/** Collapsible explanation of the scoring rules, shown under the leaderboard. */
export function ScoringGuide() {
  return (
    <details class="scoring-guide">
      <summary>Puanlama nasıl?</summary>
      <p>
        Her oyunda sıralamana göre puan alırsın: 1. olan <b>{TOP_POINTS}</b>, sonuncu <b>1</b>, aradakiler eşit aralıkla
        (beraberlikte iyi sıra paylaşılır, oyunu izleyen 0). Bu puan oyunun <b>çarpanı</b> ile çarpılır:
      </p>
      <p class="formula">çarpan = tür × zorluk × seviye</p>
      <table>
        <tbody>
          {Object.values(CATEGORIES).map((c) => (
            <tr key={c.label}>
              <td>
                {c.icon} {c.label}
                <br />
                <small class="muted">{c.hint}</small>
              </td>
              <td>{formatWeight(c.factor)}</td>
            </tr>
          ))}
          {DIFFICULTIES.map((d) => (
            <tr key={d.id}>
              <td>
                {d.icon} {d.label}
              </td>
              <td>{formatWeight(DIFFICULTY_FACTOR[d.id])}</td>
            </tr>
          ))}
          {LEVEL_NAMES.map((name, i) => (
            <tr key={name}>
              <td>
                {'★'.repeat(i + 1)} {name} <small class="muted">(seviyeli oyunlarda)</small>
              </td>
              <td>{formatWeight(LEVEL_FACTOR[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted">
        Örnek: Zor bir uzun oyunu Efsane seviyede kazanmak {formatWeight(1.5 * 1.4 * 1.2)} → {Math.round(10 * 1.5 * 1.4 * 1.2)}{' '}
        puan; kolay bir rekor yarışını kazanmak 10 puan.
      </p>
    </details>
  );
}
