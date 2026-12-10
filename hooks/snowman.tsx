import type { ClientModule, RenderElement } from 'claude-code'

import { fieldDepth, hash } from './field'
import { CW, SNOWMAN_W, propBoxes, snowman } from './frame'
import { PH, PW, SEAM, SNOW_EDGE, SNOW_TAPER, clamp, round } from './geometry'
import { SNOWMAN_DEFAULTS, propsOf } from './props'
import type { SnowmanProps } from './props'

// ---------------------------------------------------------------------------
// The snowman: it stands in the snow field wherever one lies, settled or not.
//
// Drawn by a Client of its own, under the snow's: the field lies over its
// foot, the flakes fall in front of it, and their falling never redraws it.
// In the snow's own drawing it was one drawing too large: with the field and
// the flakes, a region some 330 columns wide or past 600 went over what the
// engine draws, and the snow was gone.
// ---------------------------------------------------------------------------

// How far its foot is sunk in the field, in sprite pixels: the round
// underside of its body is out of sight.
const SNOWMAN_SINK = 3

// Its middle is between these parts of the way across the region: well to
// the right, off the middle of the box, and short of the field's end.
const SNOWMAN_FROM = 0.68
const SNOWMAN_TO = 0.88
// What its place is drawn with, beside the field's seed: a number of its
// own. The field takes 1 to 6 (field.ts) and the sky's lot 7 (weather.ts);
// drawn with the lot, it stood in the left of its stretch whenever it snowed
// and at the right end of it in the thaw.
const PLACE = 8

// Where it stands over a region so many columns wide: its box's left edge in
// columns and its foot's height in rows; null where the region has no room
// for it. On the field's flat, clear of its bank at the right and of the
// left end, where the cat starts, by a cat's width: the snowman is not
// behind it. Where in its stretch of that, the seed says: each field has its
// snowman somewhere of its own.
function placeOf(seed: number, columns: number, isSettled: boolean): { left: number; bottom: number } | null {
  const half = (SNOWMAN_W * PW) / 2
  const least = SNOW_EDGE + SNOW_TAPER + CW * PW + half
  const most = columns - SNOW_EDGE - SNOW_TAPER - half
  if (most < least) return null
  const first = clamp(columns * SNOWMAN_FROM, least, most)
  const last = clamp(columns * SNOWMAN_TO, first, most)
  const middle = first + hash(seed, PLACE) * (last - first)
  // On whole sprite pixels, as the cat's own are.
  const left = Math.round((middle - half) / PW) * PW
  // The field under it, at its lowest: it stands in the snow, not over a dip.
  let depth = Infinity
  for (let px = 0; px <= SNOWMAN_W; px++) depth = Math.min(depth, fieldDepth(left / PW + px, seed, columns, isSettled))
  return { left, bottom: Math.max(0, depth - SNOWMAN_SINK) * PH }
}

// Its boxes, and the field and width they were placed for: it changes only
// on a resize or with the field.
let drawnFor = ''
let drawn: RenderElement[] = []

const snowmanClient: ClientModule<SnowmanProps> = (props, surface) => {
  const { terrain, thaw } = propsOf(SNOWMAN_DEFAULTS, props)
  const { Box } = surface.elements
  const { columns } = surface
  const key = `${terrain},${columns},${thaw}`
  if (key !== drawnFor) {
    drawnFor = key
    const place = columns > 0 ? placeOf(terrain, columns, thaw) : null
    const man = snowman()
    // Each of its pixels the size of the cat's, placed up from the region's
    // bottom edge, which stays put as the region grows or shrinks.
    const pw = PW / man.res
    const ph = PH / man.res
    drawn = place
      ? propBoxes(man, false).map(r => (
          <Box
            position="absolute"
            left={round(place.left + r.x * pw)}
            bottom={round(place.bottom + (man.rows - r.y - r.h) * ph)}
            width={round(r.w * pw + SEAM)}
            height={round(r.h * ph + SEAM)}
            backgroundColor={r.c}
          />
        ))
      : []
  }
  return (
    <Box width="100%" height="100%">
      {drawn}
    </Box>
  )
}

export default snowmanClient
