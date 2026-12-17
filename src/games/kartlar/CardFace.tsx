import { SUITS, cardName, rankLabel, rankOf, suitOf, type Card } from './cards';
import './style.css';

interface Props {
  /** The card, or null for a face-down card. */
  card: Card | null;
  small?: boolean;
  /** Clickable (a button) when given. */
  onClick?: () => void;
  disabled?: boolean;
  /** Visual hint: this card can be played now. */
  playable?: boolean;
  /** Visual hint: winning / highlighted card. */
  glow?: boolean;
  /** Delay of the deal-in animation, ms. */
  delay?: number;
  title?: string;
}

/** A playing card drawn with CSS: corner rank + suit and a big suit in the middle. */
export function CardFace({ card, small, onClick, disabled, playable, glow, delay = 0, title }: Props) {
  const cls = [
    'pc-card',
    small ? 'small' : '',
    card === null ? 'back' : SUITS[suitOf(card)].red ? 'red' : 'black',
    playable ? 'playable' : '',
    glow ? 'glow' : '',
    onClick ? 'button' : '',
  ].join(' ');
  const style = { '--d': `${delay}ms` } as any;
  const body =
    card === null ? (
      <span class="pc-back" aria-hidden="true" />
    ) : (
      <>
        <span class="pc-corner" aria-hidden="true">
          <b>{rankLabel(rankOf(card))}</b>
          <i>{SUITS[suitOf(card)].icon}</i>
        </span>
        <span class="pc-pip" aria-hidden="true">
          {SUITS[suitOf(card)].icon}
        </span>
      </>
    );
  const label = card === null ? 'Kapalı kart' : cardName(card);
  if (onClick) {
    return (
      <button type="button" class={cls} style={style} onClick={onClick} disabled={disabled} aria-label={label} title={title ?? label}>
        {body}
      </button>
    );
  }
  return (
    <span class={cls} style={style} role="img" aria-label={label} title={title ?? label}>
      {body}
    </span>
  );
}
