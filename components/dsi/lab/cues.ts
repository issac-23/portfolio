import type { ConsoleState, Trigger } from '../console'
import type { Cue } from './sfx'

/**
 * The sounds a console move plays in the 3D lab, as a pure function of the
 * move: the state before, the state after, and the trigger that made it. The
 * host plays them for each move the console reports.
 *
 * POWER's own click is played on the press, taken or not, and the arrow keys'
 * move and bump are read off the lists, so neither is here.
 */
export function cuesFor(prev: ConsoleState, next: ConsoleState, t: Trigger): Cue[] {
  if (next.phase === 'booting' && prev.phase !== 'booting') return ['boot-chime']
  // Only the menu takes a launch, and only an open app takes back.
  if (t.type === 'launch') return ['confirm', 'whoosh']
  if (t.type === 'back') return ['back']
  return []
}
