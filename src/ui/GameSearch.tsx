import { DIFFICULTIES, type Difficulty } from '../core/types';

export type DifficultyFilter = Difficulty | 'hepsi';

/** Search box with the difficulty menu beside it, above every list of games. */
export function GameSearch({ query, onQuery, difficulty, onDifficulty }: { query: string; onQuery: (q: string) => void; difficulty: DifficultyFilter; onDifficulty: (d: DifficultyFilter) => void }) {
  return (
    <div class="game-find">
      <div class="game-search">
        <span class="game-search-icon" aria-hidden="true">
          🔍
        </span>
        <input
          type="search"
          value={query}
          placeholder="Oyun ara…"
          aria-label="Oyun ara"
          enterKeyHint="search"
          onInput={(e) => onQuery((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Escape' && onQuery('')}
        />
        {query.trim() !== '' && (
          <button type="button" class="game-search-clear" aria-label="Aramayı temizle" onClick={() => onQuery('')}>
            ✕
          </button>
        )}
      </div>
      <select
        class={`find-select ${difficulty === 'hepsi' ? '' : 'on'}`}
        aria-label="Zorluk"
        value={difficulty}
        onChange={(e) => onDifficulty((e.target as HTMLSelectElement).value as DifficultyFilter)}
      >
        <option value="hepsi">Her zorluk</option>
        {DIFFICULTIES.map((d) => (
          <option key={d.id} value={d.id}>
            {d.icon} {d.label}
          </option>
        ))}
      </select>
    </div>
  );
}
