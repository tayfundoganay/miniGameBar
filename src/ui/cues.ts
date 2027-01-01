import { humansOnline } from '../core/bots';
import { useEffect, useRef } from 'preact/hooks';
import type { RoomState } from '../core/roomState';
import { playersToMove } from '../core/turn';
import type { GameDefinition } from '../core/types';
import { buzz, playCue } from './sound';

const TITLE = 'Mini Oyun Bar';
const TURN = '🔔 Sıra sende';

/** Calls for a player who is looking elsewhere: a sound, a buzz, and the tab's title while the page is hidden. */
export function useCues(state: RoomState | null, game: GameDefinition | undefined, selfId: string): void {
  const round = state?.round;
  const playing = state?.phase === 'playing' && !!round;
  const seated = !!round?.participants.includes(selfId);
  const myTurn = playing && seated && !!game && playersToMove(game, round.game).includes(selfId);
  const online = state?.phase === 'lobby' ? humansOnline(state).length : null;

  const calls = useRef('');
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        document.title = TITLE;
        // Seen. A turn keeps waiting until the move is made.
        if (calls.current !== TURN) calls.current = '';
      } else if (calls.current) document.title = `${calls.current} · ${TITLE}`;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      document.title = TITLE;
    };
  }, []);
  /** What the tab says while the page is hidden; '' when nothing waits for the player. */
  const call = (text: string) => {
    const hidden = document.visibilityState === 'hidden';
    calls.current = hidden || text === TURN ? text : '';
    if (hidden) document.title = text ? `${text} · ${TITLE}` : TITLE;
  };

  // Not for what was already going on when the page opened.
  const first = useRef(true);
  const lastOnline = useRef(online);
  useEffect(() => {
    if (online !== null && lastOnline.current !== null && online > lastOnline.current) playCue('join');
    lastOnline.current = online;
  }, [online]);

  useEffect(() => {
    if (first.current) return;
    if (playing) {
      call(seated ? '▶ Oyun başladı' : '');
      // The first move has its own sound.
      if (seated && !myTurn) playCue('start');
    } else if (state?.phase === 'results' && round?.result) {
      call('🏁 Tur bitti');
      const { ranking } = round.result;
      playCue(ranking.length > 1 && ranking[0].includes(selfId) ? 'win' : 'end');
    } else call('');
  }, [state?.phase, round?.id]);

  useEffect(() => {
    if (!first.current && myTurn) {
      call(TURN);
      playCue('turn');
      buzz(40);
    } else if (!myTurn && calls.current === TURN) call('');
  }, [myTurn, round?.id]);

  // Last, so that the effects above still see the first state as the first.
  useEffect(() => {
    if (state) first.current = false;
  }, [state]);
}
