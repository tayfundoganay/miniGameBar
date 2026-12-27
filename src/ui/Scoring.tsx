import { CATEGORIES, COOP_TOP, DIFFICULTY_FACTOR, LEVEL_FACTOR, RUNNER_UP_CAP, SOLO_FIRST, TOP_POINTS, describeWeight, formatWeight, weightOf } from '../core/scoring';
import { DIFFICULTIES, LEVEL_NAMES, levelLabel, type GameDefinition } from '../core/types';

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
        Kazanan {Math.round(TOP_POINTS * w.total)} puan alır; diğerleri skorlarına göre {Math.round(w.total)} ile{' '}
        {Math.round(RUNNER_UP_CAP * w.total)} arası (kıl payı kaybeden en çok alır).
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
        Her oyunda <b>1 ile {TOP_POINTS}</b> arası puan alırsın. Kazanan <b>{TOP_POINTS}</b> alır; diğerleri oyundaki
        başarısına göre:
      </p>
      <p class="formula">puan = 1 + {RUNNER_UP_CAP - 1} × (senin skorun ÷ kazananın skoru)</p>
      <ul>
        <li>
          Kıl payı kaybeden de iyi puan alır: Şifre Kırıcı'da 30'a karşı 27 skor yaptıysan 6 puan (eskiden 1),
          eşit skorla kaybettiysen {RUNNER_UP_CAP}. Farklı kaybeden ise 1'e yakın alır.
        </li>
        <li>
          Kazanan dışında kimse {RUNNER_UP_CAP}'den fazla alamaz, yani kazanmak her zaman farkla öne geçirir; geride
          kalan öndekinden fazla alamaz.
        </li>
        <li>
          Skoru olmayan oyunlarda (Dörtle, Beşle, Köprü Kur, Sıcak Bomba gibi kazan/kaybet ya da elenme) sıralama
          geçerli: 1. olan {TOP_POINTS}, 2. olan {RUNNER_UP_CAP}, sonuncu 1, aradakiler eşit aralıkla. Kaç kişi oynarsa
          oynasın kazanmakla ikinci olmak arasındaki fark aynıdır.
        </li>
        <li>
          Beraberlikte paylaşılan sıraların puanı bölüşülür: berabere biten oyun galibiyetten az, mağlubiyetten çok
          kazandırır (ör. Dörtle'de beraberlik 5,5; skorlu oyunda ilk sırada beraberlik 8,5).
        </li>
        <li>
          Herkesin aynı takımda olduğu oyunlarda (Termometre, Kör Kaptan) puan takımın başarısına göredir: hiç
          başaramayan takım 1, kusursuz takım {COOP_TOP} alır, en iyi oyuncuya +1.
        </li>
        <li>Takım oyunlarında her takım tek oyuncu gibi puanlanır, takımdaki herkes takımın puanını alır.</li>
        <li>
          Rekor yarışını tek başına oynarsan kendi rekorunla yarışırsın: geçersen {TOP_POINTS}, altında kalırsan
          yaklaştığın kadar (en çok {RUNNER_UP_CAP}), ilk denemende {SOLO_FIRST}, hiç skor yapmazsan 0.
        </li>
        <li>Oyundan ayrılan 1, oyunu izleyen 0 alır.</li>
      </ul>
      <p>
        Bu puan oyunun <b>çarpanı</b> ile çarpılır:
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
                {levelLabel(i)} <small class="muted">(seviyeli oyunlarda)</small>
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
