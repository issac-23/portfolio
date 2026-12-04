import type { ConsoleState, Trigger } from '../console'
import type { Report } from '../input'
import type { Cue } from './sfx'

/**
 * The sounds a console move plays in the 3D lab, as a pure function of the
 * move: the state before, the state after, and the trigger that made it. The
 * host plays them for each move the console reports.
 *
 * POWER's own click is played on the press, taken or not, so it is not here.
 * The D-pad's move and bump are no console move: they come from what the rail
 * or a list reports for the press, in pressCue below.
 */
export function cuesFor(prev: ConsoleState, next: ConsoleState, t: Trigger): Cue[] {
  if (next.phase === 'booting' && prev.phase !== 'booting') return ['boot-chime']
  // Only the menu takes a launch, and only an open app takes back.
  if (t.type === 'launch') return ['confirm', 'whoosh']
  if (t.type === 'back') return ['back']
  return []
}

/** The sound a button press plays, from what the screen reported for it. A and B sound through their moves above. */
export function pressCue(r: Report): Cue | null {
  return r === 'moved' ? 'move' : r === 'end' ? 'bump' : null
}
