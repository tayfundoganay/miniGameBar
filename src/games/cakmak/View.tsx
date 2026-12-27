import type { VersusViewProps } from '../../core/types';
import { AramizdaView } from '../aramizda/View';
import type { AramizdaAction, AramizdaState } from '../aramizda/logic';
import './style.css';

/** Aramızda Kim's screen with a flame that grows with every question. */
export function CakmakView(props: VersusViewProps<AramizdaState, AramizdaAction>) {
  const { round, questions, phase } = props.state;
  const heat = round < 3 ? 1 : round < questions.length - 3 ? 2 : 3;
  return (
    <div class={`cakmak heat-${heat}`}>
      {phase !== 'over' && (
        <div class="cakmak-heat" role="img" aria-label={`Ateş seviyesi ${heat}/3`}>
          {[1, 2, 3].map((i) => (
            <span key={i} class={i <= heat ? 'on' : ''}>
              🔥
            </span>
          ))}
        </div>
      )}
      <AramizdaView {...props} />
    </div>
  );
}
