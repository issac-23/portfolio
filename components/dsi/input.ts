/**
 * The console's buttons, and the one way a press reaches the screens. The
 * keys, a tap on the 3D model's A, B or D-pad, and the lab's tests all press
 * here, and whichever screen is up answers.
 *
 * A press is not a console move. Moving through a list is the screen's own
 * business (how long it is, how many columns, where focus goes), and a press
 * past the end changes no state at all. So the screen answers the press, makes
 * any move through the console itself (railTo, select), and reports back what
 * happened, which is what the lab's sounds follow.
 *
 * Kept apart from React and the DOM, so the unit tests can drive it.
 */

export type Dir = 'up' | 'down' | 'left' | 'right'
export type Button = 'a' | 'b' | Dir

/** What a press did: moved a selection, hit the end of a list, or was taken with nothing to report. */
export type Report = 'moved' | 'end' | 'pressed'

/** A screen's answer to a press, or null when the press is not for it. */
export type ButtonHandler = (b: Button) => Report | null

export function createInput() {
  const handlers: ButtonHandler[] = []
  const listeners = new Set<(b: Button, r: Report) => void>()
  return {
    /** Answers presses until the returned function is called. The newest handler is asked first. */
    handle(h: ButtonHandler) {
      handlers.unshift(h)
      return () => {
        const i = handlers.indexOf(h)
        if (i >= 0) handlers.splice(i, 1)
      }
    },
    /** What the press did, or null when no screen took it. */
    press(b: Button): Report | null {
      // A copy: a press can swap the screens, and so the handlers, while it runs.
      for (const h of [...handlers]) {
        const r = h(b)
        if (!r) continue
        listeners.forEach(l => l(b, r))
        return r
      }
      return null
    },
    /** Hears each press a screen took, with what it reported. */
    onInput(l: (b: Button, r: Report) => void) {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
  }
}
