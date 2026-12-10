import type { ClientPointerEvent } from 'claude-code'

import { LEAF_DIP, PLANTED, LEAF, PH, PW, SNOW_EDGE, SNOW_TAPER, clamp, round, tipDip } from './geometry'
import { REGION_ROWS, RENEW_MS, ask, rowsFor } from './region'
import type { CatMessage } from '../types'
import type { CatProps } from './props'
import {
  BALL,
  CAP_STAGES,
  CH,
  CW,
  DOT,
  DUST_SIZES,
  DW,
  FACE_TICKS,
  FH,
  FLY_H,
  FLY_W,
  FPH,
  FPW,
  FW,
  GALLOP,
  HANG_H,
  HEART_LIFE,
  HW,
  INITIAL_VIEW,
  SCRUFF_X,
  SCRUFF_Y,
  STAR,
  STAR_LIFE,
  TICK_MS,
  at,
  capRise,
  frameOf,
} from './frame'
import type { Kind, Point, View } from './frame'

// How the cat behaves: what it does on each tick and with the pointer, and
// what it asks of the region. It reaches where it runs only through its
// env: the surface adapter (cat.tsx) in the app, plain values in a test.

// ---------------------------------------------------------------------------
// Behaviour.
// ---------------------------------------------------------------------------

export type Pose =
  | 'sit'
  | 'lick'
  | 'bob'
  | 'stretch'
  | 'walk'
  | 'stand'
  | 'yarn'
  | 'peek'
  | 'wave'
  | 'sleep'
  | 'wake'
  // Petting: purring where it sits, or after a long pet now and then a
  // grumpy tail flick before it walks off.
  | 'pet'
  | 'flick'
  // The laser dot: after it while it shows, then a look round for it.
  | 'laser'
  | 'search'
  // A butterfly visiting.
  | 'bug'
  // Claude at work: at the laptop, startled by an error, a spin for passing
  // tests.
  | 'type'
  | 'startle'
  | 'spin'
  // Picked up by the scruff and dragged; let go, it falls, lands squashed
  // flat and shakes its fur out.
  | 'carry'
  | 'drop'
  | 'land'
  | 'shake'
  // Snowed under, or soaked by the rain: it shakes it off.
  | 'shed'

/**
 * A pose's rules, its tick and its drawing: one entry each in POSES, so a new
 * pose is added in one place and the compiler asks for every one.
 */
export type PoseRules = {
  /**
   * Claude at work: type-over, the laptop takes it over and errors and test
   * runs get a reaction; react, only those; ignore, it is busy with the
   * person, or asleep, and none of it is remarked.
   */
  work: 'type-over' | 'react' | 'ignore'
  /** Held, falling or getting over the fall: no petting, no ball or dot. */
  isHandled?: true
  /** Up off the ground: it needs a taller region. */
  isHopping?: true
  /** Asleep: its own tick alone, no blinking and no petting to answer. */
  isDormant?: true
  /** What it keeps on coming into the pose; all else of these goes. */
  keeps?: { yarn?: true; hunt?: true; lift?: true }
  /** Its tick; left out, it lasts its time and then it sits. */
  step?: () => void
  /** How it is drawn, over the base view; left out, the base view. */
  view?: (v: View) => View
}

export type Sim = {
  x: number
  facing: 1 | -1
  pose: Pose
  t: number
  dur: number
  clock: number
  idle: number
  blink: number
  blinkIn: number
  ox: number
  oy: number
  lookHold: number
  target: number
  seed: number
  quiet: number
}

export type Yarn = {
  ballX: number
  /** Height of the ball's bottom above the prompt's edge, in rows. */
  ballY: number
  v: number
  vy: number
  spin: number
  bounces: number
  bats: number
  phase: 'fall' | 'bat' | 'roll'
  pt: number
  isMoving: boolean
  /** Dropped by a click: the cat runs for it and nothing else interrupts. */
  isThrown: boolean
}

/**
 * The laser dot, while the pointer is held down after a drag from empty
 * space, and the cat's chase of it: run up, stalk, leap, pin or miss.
 */
export type Laser = {
  /** The dot's centre: columns across, rows above the prompt's edge. */
  x: number
  y: number
  /** Held down still; once let go the dot is gone and a leap finishes. */
  isOn: boolean
  /** watch: only following it with its eyes (a butterfly out of play). */
  phase: 'chase' | 'crouch' | 'leap' | 'pin' | 'miss' | 'watch'
  pt: number
  /** The leap: from and to (columns), and its height (rows). */
  from: number
  to: number
  height: number
  /** Where the stalk was aimed: the dot moving far off it calls it off. */
  aim: number
  /** Ticks before the next leap. */
  cool: number
  isRunning: boolean
  isMoving: boolean
}

// A press on empty space turns into a drag past this far: a laser dot,
// not a ball.
export const DRAG_X = 1
export const DRAG_Y = 0.5
// Where the fore paws come down, in the sprite's pixels from its left.
export const LASER_PAW = 46
// Further than this (columns), it runs; nearer, it stalks and leaps.
export const LEAP_MAX = 6
export const CROUCH_TICKS = 8
export const LEAP_TICKS = 4
export const LEAP_COOL = 5
export const MISS_TICKS = 6
export const SEARCH_TICKS = 15
// The dot is caught if it lies this near the paws (columns) and this low.
export const PIN_NEAR = 1.2
export const GROUND_DOT = 0.6
// How high the fore paws reach mid-leap, standing (rows), and the most a
// leap rises.
export const PAW_ROWS = 0.83
export const REACH = 1

/**
 * A butterfly visiting: it plays round the cat, which stalks and leaps at it;
 * caught, it slips out from under the paws; or it rests on a sleeping cat's
 * head. Then it flies off.
 */
export type Fly = {
  /** Centre: columns across, rows above the prompt's edge. */
  x: number
  y: number
  /** The height it drifts toward. */
  baseY: number
  vx: 1 | -1
  t: number
  /**
   * play: fluttering round the cat. dodge: up out of reach of a leap that
   * misses. held: still in the air under a leap that will catch it. caught:
   * under the paws. toPerch, perch: to and on a sleeping cat's head. leave:
   * off the side.
   */
  phase: 'play' | 'dodge' | 'held' | 'caught' | 'toPerch' | 'perch' | 'leave'
  pt: number
  hover: number
  pounces: number
  /** Ticks it has played near the cat: its stay counts from arriving. */
  stay: number
}

export const FLY_SPEED = 0.3
// Further than this from the cat (columns), it comes at twice the speed.
export const FLY_FAR = 7
// A stalk of a butterfly holds while it drifts this far (columns) from the aim.
export const FLY_AIM = 3

/** What sets one stalk apart from another: the laser dot's, a butterfly's. */
export type StalkRules = {
  /** How far (columns) what it stalks may move off the aim before the crouch is given up. */
  aimSlack: number
  /** Far off, it runs for it; otherwise it only edges closer. */
  canRun: boolean
  /** It may crouch for another leap. */
  mayPounce: boolean
}

// The laser dot: run for it, and pounce as often as it likes.
export const LASER_RULES: StalkRules = { aimSlack: 1.5, canRun: true, mayPounce: true }
export const FLY_LEAVE_SPEED = 0.5
// Ticks it plays before leaving, leaps it waits out, the share of leaps
// that catch it.
export const FLY_STAY = 150
export const FLY_POUNCES = 3
export const FLY_CATCH = 0.4
// Columns away within which the cat goes after it.
export const FLY_NOTICE = 15
export const FLY_HELD = 10
export const FLY_DODGE = 15
export const FLY_PERCH = 45
// A visit to a sleeping cat, per tick asleep: about one in five minutes.
export const SLEEP_FLY_CHANCE = 1 / 3000
// In the rain: it sits so many times as long; its ball, a stretch and a
// look over the edge are so much as likely as anything else it does; and
// wet enough to drip, it is so many times as likely to lick itself.
export const RAIN_SIT = 1.5
export const RAIN_LESS = 0.5
export const RAIN_LICK = 2

// Claude at work. The laptop stays out this long after the last tool that
// changes things; a startle, then none for a while (failing tests aside);
// a spin for passing tests.
export const TYPING_LINGER = 30
// Fur on end and ears flat this long (ticks), then a shake of the head.
export const STARTLE_SHOCK = 9
export const STARTLE_TICKS = STARTLE_SHOCK + 3
export const STARTLE_COOL = 300
export const SPIN_TICKS = 15

// A press on the cat dragged this far picks it up by the scruff; less is a click.
export const CARRY_X = 0.6
export const CARRY_Y = 0.3
// The swing as it is carried, a damped pendulum about the scruff: the pull
// back to hanging straight, the damping, how hard the hand's moves (columns a
// tick) push it, and the most it swings (radians, about 23°). Moved steadily
// it leans back from the way it goes.
export const SWING_PULL = 0.3
export const SWING_DAMP = 0.2
export const SWING_PUSH = 0.1
export const SWING_MAX = 0.4
// Swings shown in steps this fine (radians).
export const SWING_STEP = 0.04
// The tail swings after the body, looser: the same, for the tail's angle, and
// how far its tip goes (sprite pixels for each radian it trails, and at most).
export const TAIL_PULL = 0.3
export const TAIL_DAMP = 0.1
export const TAIL_PUSH = 0.08
export const TAIL_REACH = 10
export const TAIL_MAX = 5
// Let go: it hangs on a moment as it starts to drop, then falls (rows a tick,
// a tick) with its legs out, lands squashed flat, shakes its fur out (the
// shake, then a pleased squint), then stays where it was put a while before
// wandering again.
export const LET_GO_TICKS = 2
export const FALL = 0.1
export const LAND_TICKS = 3
export const SHAKE_FUR_TICKS = 7
export const SHAKE_TICKS = SHAKE_FUR_TICKS + 3
// How far the body sways in the shake (columns) and the head the other way.
export const SHAKE_SWAY = 0.15
export const SHAKE_HEAD = 1.5
export const PUT_DOWN_IDLE: [number, number] = [200, 400]
// The region is made tall for carrying while the pointer is over the cat, and
// this long after (ticks): the desktop does not resize it mid-drag, so it has
// to be tall before the press.
export const READY_TICKS = 10

export const NEAR = 12
export const RUN_STEP = 1.2
export const WALK_STEP = 0.2
export const GRAVITY = 0.06
export const BOUNCE = 0.45
export const ROLL = 0.3
export const SLEEP_TICKS = 1800
// In the rain it is sleepier: quiet this long, it sleeps.
export const RAIN_SLEEP_TICKS = 1200
export const CLICK_WAIT = 4
export const HAPPY_TICKS = 5
export const EYE_ROWS = 1.4
export const MID = (CW / 2) * PW
export const PAW_TIP = 44
// Petting. A stroke is the pointer turning back over the cat after moving
// at least this far one way (columns across, rows up and down); this many
// turns within the window, and the cat is being petted until a short while
// after the last turn.
export const STROKE_X = 0.3
export const STROKE_Y = 0.15
export const STROKE_TURNS = 3
export const STROKE_WINDOW = 15
export const PET_HOLD = 12
// Petted this long without a break: it purrs on, or now and then is fed up.
export const PET_LONG = 60
export const PURR_ON_CHANCE = 0.7
// Fed up: a tail flick, a walk off, then only flicks for this long.
export const FLICK_TICKS = 12
export const GRUMPY_TICKS = 100
// A heart every so many ticks: sitting, asleep.
export const HEART_EVERY = 7
export const SLEEP_HEART_EVERY = 14
export const TWITCH_TICKS = 3
// While the cat needs a taller region it asks again this often (ticks).
export const RENEW_TICKS = RENEW_MS / TICK_MS
// Paw prints, where snow lies. Walking, a print each time it has gone this
// far (columns), under its fore feet (sprite pixels from its left), a near
// foot's and a far foot's by turns: the hind feet step into them.
export const STRIDE = 7 * PW
export const WALK_PAW = 32
// The most there are: the oldest go as new ones come, the last of them
// fainter, so a long trail thins out behind it. Each is a box of the cat's
// drawing, which has few to spare at a gallop, hatted.
export const MAX_PRINTS = 24
export const PRINT_THIN = 4
// None at the field's ends, where it is too thin to take one (columns in).
export const PRINT_EDGE = SNOW_EDGE + SNOW_TAPER / 2
// While it snows a print fills in: fainter after this many ticks, fainter
// again, and gone. Under a clear sky nothing fills it.
export const PRINT_FILL = [450, 700, 900] as const
// Snow gathers on its head while it snows and the head is up, still or
// nearly: after this many ticks a dusting, then a mound, then a heap.
export const CAP_AT = [80, 300, 700] as const
// What its head may be doing with snow on it; any other way, it is off.
const BEARS_SNOW: ReadonlySet<Kind> = new Set(['sit', 'side', 'sleep', 'yarn', 'laptop', 'crouch'])
// Off its head it falls in clumps (rows a tick, a tick), gone at the field.
export const CLUMP_FALL = 0.04
export const CLUMP_GONE = 0.3
// Heaped as high as it gets for this long (ticks), awake and sitting with
// time on its hands, it shakes the heap off itself: as it shakes its fur out
// after a fall, the snow still on for the first shakes, then flung off to
// both sides in a fan (columns a tick at the outermost; up, rows a tick,
// half of it at the outermost and five halves in the middle).
export const CAP_HOLD = 120
export const SHED_TICKS = SHAKE_TICKS
// Out in the rain it gets wet (ticks): after so long drops fall from its
// head, one every so many ticks, a side at a time; then oftener; then,
// soaked, it shakes itself dry as it shakes snow off, and so many drops fly.
export const WET_AT = [100, 220] as const
export const DRIP_EVERY = [36, 20] as const
export const SOAKED = 350
export const SPRAY = 9
// Where a drop leaves the head: how far from its middle (columns), at its
// edge, and how far under it (sprite pixels).
export const DRIP_OUT = 1.5
export const DRIP_UNDER = 4
// Wet through to the second stage, it sneezes: first when it has been so
// wet this long, and then every so often, for as long as it is. A sneeze
// is a breath in, head back; the sneeze, head down and eyes shut, and so
// many drops out from under its nose; and back up.
export const SNEEZE_AFTER = 30
// Out in the rain with no leaf over it, its ears are laid back so far, of
// the way to flat: a little less than a startled cat's.
export const EARS_BACK = 0.85
export const SNEEZE_EVERY = 300
export const SNEEZE_IN = 3
export const SNEEZE_HOLD = 3
export const SNEEZE_TICKS = 8
export const SNEEZE_SPRAY = 3
// Its nose, below the middle of its eyes, the head down for the sneeze (sprite pixels).
const SNEEZE_NOSE = 5.5
// Sat in the rain this long (ticks), it takes a leaf up over itself: so many
// ticks on its way up, and as many on its way down before what it does next.
// Under it the cat gets no wetter, and the rain runs off the leaf's low
// corner, a drop every so many ticks: it gathers there first, a bead so many
// ticks before it falls, and full so many before.
export const LEAF_AFTER = 20
export const LEAF_RISE = 2
export const LEAF_DRIP = 16
export const LEAF_BEAD = [6, 3] as const
// Under its leaf it watches one drop in so many, the first of them the
// first: its eyes on the bead as it gathers, and after it as it falls.
export const LEAF_WATCH = 3
// Under its leaf its head is ducked so far (sprite pixels): far enough that
// its ears are all but whole under the leaf's edge, not cut off half way up.
export const LEAF_DUCK = 4
// And one drop in so many, the fourth the first, it bats: a paw up to the
// bead as it gathers, at it, and the drop falls so much sooner for it. The
// paw is this long on its way up, and as long on its way down; at the bead
// a tick, and up yet for the tick the drop is let go.
export const LEAF_BAT = 6
export const BAT_FIRST = 3
export const BAT_EARLY = 3
export const BAT_RISE = 2
// Held up, rain pools on the leaf: more of it, held up so long in all, sit
// after sit; and brimming, it is poured off when held up this long.
export const POOL_AT = [60, 130, 200] as const
export const POOL_FULL = 240
// Pouring it off: the leaf's tip is this long on its way down, this long
// down, and as long on its way back up as down; and down, the rain runs off
// it, a drop every so often.
export const POUR_OVER = 2
export const POUR_HOLD = 10
export const POUR_EVERY = 2
export const POUR_TICKS = POUR_OVER * 2 + POUR_HOLD
export const SHED_FLING = 2
export const FLING_OUT = 0.3
export const FLING_UP = 0.1
export const TAIL_SEQ = [0, 1, 1, 0, -1, -1]
export const BOB = [0, 1, 1, 0, 0, -1, -1, 0]

export const clampUnit = (n: number) => clamp(n, -1, 1)


/** What the cat's behaviour needs from where it runs. */
export type CatEnv = {
  /** The region, in cells. */
  size(): { columns: number; rows: number }
  /** The viewer asks for less motion. */
  isMotionReduced(): boolean
  /** What Claude is up to, as the hooks module last said. */
  props(): CatProps
  /** The cat as it should be drawn now. */
  show(view: View): void
  /** A word for the hooks module: the rows the region needs, and whether the cat is idle. */
  tell(message: CatMessage): void
  /** Where its random choices start from. */
  seed?: number
}

/** The cat's behaviour: moved on a tick at a time, and told of the pointer. */
export type Cat = {
  tick(): void
  pointer(e: ClientPointerEvent): void
  /** What it is doing now. */
  pose(): Pose
}

// Where its random choices start from, unless told otherwise.
const SEED = 20261208

export function createCat(env: CatEnv): Cat {
  const sim: Sim = {
    x: 0,
    facing: 1,
    pose: 'sit',
    t: 0,
    dur: 0,
    clock: 0,
    idle: 80,
    blink: 0,
    blinkIn: 30,
    ox: 0,
    oy: 0,
    lookHold: 0,
    target: 0,
    seed: env.seed ?? SEED,
    quiet: 0,
  }
  let last = ''
  let shown: View = INITIAL_VIEW
  let pointerX: number | null = null
  let yarnState: Yarn | null = null
  /** Dust puffs: centre column, rise in rows, ticks lived (below 0: not yet). */
  let dust: { x: number; y: number; age: number; drift: number }[] = []
  let faceT = -1
  let happyT = 0
  let clicks = 0
  let clickWait = 0
  let lastDone = env.props().done
  let lastOops = env.props().oops
  let lastPass = env.props().pass
  let lastFail = env.props().fail
  let typingHold = 0
  let startleCool = 0
  /** Stars from a happy spin: centre column, rows up, velocity, ticks lived. */
  let stars: { x: number; y: number; vx: number; vy: number; age: number }[] = []
  let wasBusy = env.props().busy

  // Petting. now: ticks since start, for timing strokes.
  let now = 0
  let strokeTurns: number[] = []
  let lastPx: number | null = null
  let lastPy = 0
  let legX = 0
  let legY = 0
  let petHold = 0
  let petT = 0
  let grumpyT = 0
  let flickT = 0
  let twitchT = 0
  let wasNear = false
  /** Hearts: centre column, bottom in rows, ticks lived, wobble phase. */
  let hearts: { x: number; y: number; age: number; phase: number }[] = []
  // The rows last asked of the region, the tick they were asked at, and
  // whether the cat was last said to be idle.
  let askedRows = REGION_ROWS
  let askedAt = 0
  let saidIdle = false
  let saidShelter = -1
  let saidFacing: 1 | -1 = 1
  let saidPlanted = false
  let saidDip = 0

  // A press on empty space, until it is let go (a ball) or dragged (a dot).
  let press: { x: number; y: number } | null = null
  let laser: Laser | null = null
  /** Rows the cat is off the ground mid-leap. */
  let lift = 0
  let fly: Fly | null = null
  /** The cat's stalk of the butterfly. */
  let hunt: Laser | null = null
  // A press on the cat, until it is dragged far enough to pick it up.
  let grab: { x: number; y: number } | null = null
  // Held by the scruff: the hand (columns across, rows above the prompt's
  // edge) and the swing at the feet with its speed.
  // ta and tva: the tail's own angle and speed.
  let carry: { x: number; h: number; lastX: number; a: number; va: number; ta: number; tva: number } | null = null
  // Falling once let go: rows above the edge, and speed.
  let fallLift = 0
  let fallVy = 0
  // Ticks the region stays ready to carry: the pointer was over the cat.
  let readyT = 0
  /** Paw prints in the snow, oldest first: middle column, the near feet's row or the far, ticks snowed on. */
  let prints: { x: number; row: 0 | 1; age: number }[] = []
  // Walking: how far since the last print, whose turn the next is, where it
  // stood a tick ago and whether it was off the ground then.
  let stride = 0
  let printRow: 0 | 1 = 0
  let groundX = 0
  let wasAloft = false
  /** Ticks of snow gathered on its head. */
  let capT = 0
  /** Clumps of it falling off: middle column, rows up, velocity, side in sprite pixels. Drops of rain off a wet cat, too. */
  let clumps: { x: number; y: number; vx: number; vy: number; size: 1 | 2 }[] = []
  /** Ticks of rain on it, the ticks since a drop last fell from it, and the side the next falls from. */
  let wetT = 0
  let dripT = 0
  // The drops that have run off the leaf since it was taken up.
  let leafDrips = 0
  // How long the leaf has been held up since the rain on it was last poured
  // off, and how far into pouring it off the cat is, or -1.
  let poolT = 0
  let pourT = -1
  let dripSide: 1 | -1 = 1
  // How long until it sneezes next, wet as it is; and how far into a
  // sneeze it is, or -1.
  let sneezeIn = SNEEZE_AFTER
  let achooT = -1
  /** Ticks it has sat in the rain, this time. */
  let leafT = 0

  const rand = () => {
    sim.seed = (Math.imul(sim.seed, 1664525) + 1013904223) >>> 0
    return sim.seed / 4294967296
  }
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
  const room = () => Math.max(0, env.size().columns - CW * PW)
  const ballRoom = () => Math.max(0, env.size().columns - BALL * PW)
  const rows = () => env.size().rows || REGION_ROWS
  const isLooking = () => sim.lookHold > 0 || pointerX !== null

  // Where the ball sits against the batting paw, and the reverse.
  const ballAtPaw = (x: number, dir: 1 | -1) => (dir === 1 ? x + PAW_TIP * PW : x + (CW - PAW_TIP - BALL) * PW)
  const catForBall = (ballX: number, dir: 1 | -1) =>
    dir === 1 ? ballX - PAW_TIP * PW : ballX - (CW - PAW_TIP - BALL) * PW
  const ballSide = (y: Yarn): 1 | -1 => (y.ballX + (BALL * PW) / 2 >= sim.x + MID ? 1 : -1)

  // Duck behind the prompt's edge, peek over it looking both ways, climb out.
  const peekView = (v: View): View => {
    const t = sim.t
    const look = (ox: number): View => ({
      ...v,
      kind: 'peek',
      ox: isLooking() ? v.ox : ox,
      oy: isLooking() ? v.oy : 0,
    })
    if (t <= 5) return { ...v, sink: t * 8 }
    if (t <= 14) return { ...v, sink: CH }
    if (t <= 20) return { ...look(0), peekY: (20 - t) * 4 }
    if (t <= 28) return look(-1)
    if (t <= 36) return look(1)
    if (t <= 40) return look(0)
    return { ...v, sink: Math.max(0, (46 - t) * 3) }
  }

  // Pupils on the ball, as seen on screen.
  const eyesOnBall = (y: Yarn) => {
    const dx = y.ballX + (BALL * PW) / 2 - (sim.x + MID)
    const height = y.ballY + (BALL * PH) / 2
    return {
      ox: Math.abs(dx) < 0.6 ? 0 : Math.sign(dx),
      oy: height > EYE_ROWS + 0.4 ? -1 : height < EYE_ROWS - 0.4 ? 1 : 0,
    }
  }

  // Pupils on a spot (columns across, rows up), as seen on screen.
  const eyesOn = (x: number, height: number) => {
    const dx = x - (sim.x + MID)
    return {
      ox: Math.abs(dx) < 0.6 ? 0 : Math.sign(dx),
      oy: height > EYE_ROWS + 0.4 ? -1 : height < EYE_ROWS - 0.4 ? 1 : 0,
    }
  }

  // A stalk, of the laser dot or a butterfly: running or edging up, the
  // crouch, the leap, pinning it.
  const stalkView = (v: View, l: Laser): View => {
    const t = sim.t
    switch (l.phase) {
      case 'leap':
        return { ...v, kind: 'run', legs: 2, lift: round(lift) }
      case 'crouch':
        // The rump wiggles, the tail tip twitches.
        return { ...v, kind: 'crouch', pawT: Math.floor(l.pt / 2) % 2, tail: sim.clock % 2 === 0 ? 1 : -1 }
      case 'pin':
        // Looking down at the paws, in front of it.
        return { ...v, kind: 'pin', ox: sim.facing, oy: 1 }
      case 'miss':
      case 'watch':
        return v
      default:
        if (l.isRunning) return { ...v, kind: 'run', legs: t % 4 }
        if (l.isMoving) return { ...v, kind: 'side', turn: 0.6, legs: Math.floor(t / 2) % 4 }
        return v
    }
  }

  // The pose's own drawing (POSES), over the base view.
  const poseView = (v: View): View => POSES[sim.pose].view?.(v) ?? v

  // Bobbing as it flies, still where it rests; wings beating fast in the air,
  // slowly at rest, folded under the paws.
  const flyView = (f: Fly): NonNullable<View['fly']> => {
    const isStill = f.phase === 'perch' || f.phase === 'held' || f.phase === 'caught'
    const y = clamp(f.y + (isStill ? 0 : Math.sin(f.t * 0.6) * 0.25), 0.2, rows() - 0.2)
    const isOpen = f.phase === 'caught' ? false : f.phase === 'perch' ? Math.floor(f.t / 4) % 2 === 0 : f.t % 2 === 0
    return { x: round(f.x - (FLY_W * PW) / 2), y: round(y - (FLY_H * PH) / 2), isOpen }
  }

  // Where a foot is, from how far along the sprite it is drawn (sprite pixels).
  const footX = (px: number) => sim.x + (sim.facing === 1 ? px : CW - px) * PW

  // A print where a foot came down: only in snow, and not at the field's ends.
  const addPrint = (x: number, row: 0 | 1) => {
    if (!env.props().snow) return
    if (x < PRINT_EDGE || x > env.size().columns - PRINT_EDGE) return
    prints.push({ x, row, age: 0 })
    if (prints.length > MAX_PRINTS) prints.shift()
  }

  // The prints of a tick gone by: walking, one a stride; falling snow fills
  // the old ones in. A gallop and a landing leave their own (gallop,
  // advanceLeap, stepDrop).
  const stepPrints = () => {
    const moved = Math.abs(sim.x - groundX)
    const isAloft = lift > 0
    // On its feet, at a walk: not carried or falling, not in a leap or just
    // down from one, and no faster than it edges up on a butterfly.
    const isAfoot = !isAloft && !wasAloft && carry === null && sim.pose !== 'drop'
    groundX = sim.x
    wasAloft = isAloft
    if (!env.props().snow) {
      if (prints.length > 0) prints = []
      stride = 0
      return
    }
    if (isAfoot && moved > 0 && moved <= 2.5 * WALK_STEP) {
      stride += moved
      if (stride >= STRIDE) {
        stride = 0
        addPrint(footX(WALK_PAW), printRow)
        printRow = printRow === 0 ? 1 : 0
      }
    }
    if (prints.length === 0 || env.props().thaw) return
    for (const p of prints) p.age++
    if (prints[0]!.age >= PRINT_FILL[2]) prints = prints.filter(p => p.age < PRINT_FILL[2])
  }

  // How far a print is filled in: by the snow on it, and the oldest of a full
  // trail by their turn to go.
  const printStage = (age: number, newer: number) =>
    Math.max(
      age >= PRINT_FILL[1] ? 2 : age >= PRINT_FILL[0] ? 1 : 0,
      newer >= MAX_PRINTS - PRINT_THIN ? 2 : newer >= MAX_PRINTS - 2 * PRINT_THIN ? 1 : 0,
    )

  // Snow falls, and gathers: not in the thaw.
  const isSnowing = () => env.props().snow && !env.props().thaw
  const capStage = () => CAP_AT.filter(t => capT >= t).length
  // A head drawn so keeps its snow: up and still enough, on the ground, and
  // no hand stroking it.
  const bearsSnow = (v: View) =>
    BEARS_SNOW.has(v.kind) && v.lift === 0 && v.sink === 0 && !v.isPuffed && v.face < 0 && petHold === 0

  // Where its head is now, as it was last drawn: its middle (column), and
  // the height of a spot so many sprite pixels over that (rows).
  const headSpot = (over: number): [number, number] => {
    const f = frameOf(shown, env.isMotionReduced())
    const [ex, ey] = f.eye
    return [shown.x + (f.dx + ex) * PW, (f.h - (ey - over)) * PH + shown.lift]
  }

  // Off the top of its head: so many of them, spread across it and thrown a
  // little apart. Flung, shaken off: out to both sides and up before they
  // fall, in a fan, the middle ones thrown highest and the outer ones furthest.
  const scatter = (count: number, isFlung: boolean, size: (i: number) => 1 | 2) => {
    const [x, y] = headSpot(9)
    const last = count - 1
    for (let i = 0; i <= last; i++) {
      // From one side of the head to the other: -0.5 to 0.5.
      const out = i / last - 0.5
      const vx = out * (isFlung ? 2 * FLING_OUT : 0.14)
      const vy = isFlung ? -FLING_UP * (2.5 - 4 * Math.abs(out)) : -0.02 * (1 - Math.abs(out))
      clumps.push({ x: x + out * 1.1, y, vx, vy, size: size(i) })
    }
  }

  // Off its head, all of it: clumps fall from where the head is now, more
  // the more had gathered; flung, more again.
  const dropCap = (isFlung = false) => {
    const stage = capStage()
    capT = 0
    if (stage === 0) return
    scatter(stage + (isFlung ? 3 : 1), isFlung, i => (i % 2 === 0 ? 2 : 1))
  }

  // Rain falls on it: not where snow does, the sky has one or the other.
  const isRaining = () => env.props().rain && !env.props().snow
  // Rain there is to see: asked for less motion, none falls.
  const isRainy = () => isRaining() && !env.isMotionReduced()
  // How long quiet before it sleeps: sooner in the rain.
  const sleepAfter = () => (isRainy() ? RAIN_SLEEP_TICKS : SLEEP_TICKS)
  const wetStage = () => WET_AT.filter(t => wetT >= t).length
  const isSoaked = () => wetT >= SOAKED

  // A head it can sneeze with: up and still enough, as one that keeps its
  // snow is, and awake. A sleeping cat is not drawn again but to breathe.
  const canSneeze = (v: View) => !POSES[sim.pose].isDormant && bearsSnow(v)
  // Wet enough, it sneezes every so often: over whatever it is doing, in
  // none of its time and by none of its random choices. Not where no rain is
  // seen to fall. Where its head is not one to sneeze with, it waits.
  const stepSneeze = () => {
    if (!isRainy() || wetStage() < 2) {
      sneezeIn = SNEEZE_AFTER
      achooT = -1
      return
    }
    if (achooT < 0) {
      if (--sneezeIn > 0 || !canSneeze(shown)) return
      sneezeIn = SNEEZE_EVERY
      achooT = 0
      return
    }
    achooT++
    // The sneeze: drops out from under its nose, the way it faces, low.
    if (achooT === SNEEZE_IN && canSneeze(shown)) {
      const [x, y] = headSpot(-SNEEZE_NOSE)
      for (let i = 0; i < SNEEZE_SPRAY; i++) {
        clumps.push({ x: x + shown.facing * 0.8, y, vx: shown.facing * (0.1 + i * 0.07), vy: -0.012 * (1 + (i % 2)), size: 1 })
      }
    }
    if (achooT >= SNEEZE_TICKS) achooT = -1
  }
  // The head, sneezing: back as it breathes in, down and its eyes shut as it
  // sneezes, and on its way back up.
  const sneezeView = (v: View): View => {
    if (achooT < SNEEZE_IN) return { ...v, headDy: v.headDy - 1, eyes: 'blink' }
    if (achooT < SNEEZE_IN + SNEEZE_HOLD) return { ...v, headDy: v.headDy + 2, eyes: 'closed' }
    return { ...v, headDy: v.headDy + 1, eyes: 'blink' }
  }

  // Shaken dry: the rain on it flies off in drops, if it was wet enough to drip.
  const shakeDry = () => {
    const stage = wetStage()
    wetT = 0
    dripT = 0
    if (stage > 0) scatter(SPRAY, true, i => (i % 2 === 0 ? 2 : 1))
  }

  // Sitting in the rain, the leaf it holds over itself: none at first, then
  // on its way up, then up; and down again in time for what it does next,
  // or for falling asleep, which it does when it would have.
  // How long it will sit yet, before it does something else or sleeps.
  const sitLeft = () => Math.min(sim.idle, env.props().busy ? Infinity : sleepAfter() - sim.quiet)
  const leafStage = (): 0 | 1 | 2 => {
    if (sim.pose !== 'sit' || leafT < LEAF_AFTER) return 0
    const left = sitLeft()
    if (left <= 1) return 0
    return leafT < LEAF_AFTER + LEAF_RISE || left <= 1 + LEAF_RISE ? 1 : 2
  }

  // Where the leaf is while it is up, for the rain to end on: its middle
  // (column), or -1. Held up over it as it sits, or stuck in the ground over it as it sleeps.
  // Asleep in the rain, the leaf is stuck in the ground by it, bent over it.
  const isCovered = () => sim.pose === 'sleep' && isRainy()
  const poolStage = () => POOL_AT.filter(t => poolT >= t).length as 0 | 1 | 2 | 3
  // Whether the nth drop off the leaf, since it was taken up, is one it bats.
  const isBatted = (n: number) => n >= 0 && n % LEAF_BAT === BAT_FIRST
  // The paw at the bead: on its way up as the bead gathers, at it the tick
  // before the drop is let go and the tick it is, and on its way down after.
  const batStage = (): 0 | 1 | 2 => {
    const touch = LEAF_DRIP - BAT_EARLY - 1
    if (isBatted(leafDrips) && dripT >= touch - BAT_RISE) return dripT >= touch ? 2 : 1
    if (isBatted(leafDrips - 1) && dripT <= BAT_RISE) return dripT === 0 ? 2 : 1
    return 0
  }
  // Tipping the leaf: on its way over, over, on its way back.
  const pourStage = (): 0 | 1 | 2 => (pourT < 0 ? 0 : pourT < POUR_OVER || pourT >= POUR_OVER + POUR_HOLD ? 1 : 2)
  const shelter = () => {
    const cx = leafStage() === 2 ? LEAF.cx : isCovered() ? PLANTED.cx : -1
    return cx < 0 ? -1 : round(round(sim.x) + (sim.facing === 1 ? cx : CW - cx) * PW)
  }

  // The rain on it, by how it was last drawn: wetter by the tick, whatever it
  // does, until it shakes; and wet enough, a head that is up and still drips,
  // a drop let go from one side of it and then the other. Not asleep: a
  // sleeping cat is not drawn again but to breathe. Under its leaf it gets no
  // wetter and its head does not drip: the rain runs off the leaf's edge.
  const stepWet = () => {
    stepSneeze()
    leafT = isRaining() && sim.pose === 'sit' ? leafT + 1 : 0
    if (shown.leaf !== 2) {
      leafDrips = 0
      // Taken down as it was being poured, what was on it is off it.
      if (pourT >= 0) poolT = 0
      pourT = -1
    }
    if (!isRaining()) {
      wetT = 0
      poolT = 0
      return
    }
    if (shown.leaf === 2) {
      const drop = (lower: number) =>
        clumps.push({ x: shown.x + (shown.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW, y: (LEAF.tipUp - lower - 2) * PH, vx: 0, vy: 0, size: 2 })
      if (pourT >= 0) {
        // Tipped over, the pool runs off the tip, lower as it is.
        const down = pourT - POUR_OVER
        if (down >= 0 && down < POUR_HOLD && down % POUR_EVERY === 0) drop(tipDip(LEAF_DIP[2]))
        if (++pourT < POUR_TICKS) return
        pourT = -1
        poolT = 0
        return
      }
      poolT++
      // Batted, the drop is off the leaf sooner.
      const isBat = isBatted(leafDrips)
      if (++dripT < LEAF_DRIP - (isBat ? BAT_EARLY : 0)) return
      dripT = 0
      leafDrips++
      // From where the bead hung, full, under the leaf's corner.
      drop(0)
      // Brimming, and time yet to sit: it tips the leaf, once that drop is
      // off it. Not with a paw up at it: the next drop will do.
      if (!isBat && poolT >= POOL_FULL && sitLeft() > POUR_TICKS + LEAF_RISE + 2) pourT = 0
      return
    }
    // Under the leaf stuck in the ground over it, it gets no wetter either,
    // and that is another leaf: nothing pooled on it.
    if (shown.leaf === 3) {
      poolT = 0
      return
    }
    if (!isSoaked()) wetT++
    const stage = wetStage()
    if (stage === 0 || POSES[sim.pose].isDormant || !bearsSnow(shown)) {
      dripT = 0
      return
    }
    if (++dripT < DRIP_EVERY[stage - 1]!) return
    dripT = 0
    const [x, y] = headSpot(-DRIP_UNDER)
    clumps.push({ x: x + dripSide * DRIP_OUT, y, vx: 0, vy: 0, size: 2 })
    dripSide = dripSide === 1 ? -1 : 1
  }

  // Heaped as high as it gets, and has been a while.
  const isSnowedUnder = () => capT >= CAP_AT[CAP_STAGES - 1]! + CAP_HOLD

  const stepClumps = () => {
    if (clumps.length === 0) return
    for (const c of clumps) {
      c.vy += CLUMP_FALL
      c.x += c.vx
      c.y -= c.vy
    }
    // Gone at the field, and at the region's sides.
    clumps = clumps.filter(c => c.y > CLUMP_GONE && c.x >= PW && c.x <= env.size().columns - PW)
  }

  // The snow on its head, by how it was last drawn: gathering, or off.
  const stepCap = () => {
    stepClumps()
    if (!isSnowing()) capT = 0
    else if (!bearsSnow(shown)) dropCap()
    else if (!isSnowedUnder()) capT++
  }

  const view = (): View => {
    const busy = env.props().busy
    const y = yarnState
    const base: View = {
      ...INITIAL_VIEW,
      x: round(sim.x),
      facing: sim.facing,
      // Busy and not following the pointer: eyes up on the conversation.
      ox: isLooking() ? sim.ox : 0,
      oy: isLooking() ? sim.oy : busy ? -1 : 0,
      tail: env.isMotionReduced()
        ? 0
        : (TAIL_SEQ[Math.floor(sim.clock / (busy ? 2 : 3)) % TAIL_SEQ.length] ?? 0),
      eyes: sim.blink > 0 ? 'blink' : 'open',
      ball: y ? { x: round(y.ballX), y: round(y.ballY), spin: round(y.spin) } : null,
      dust: dust
        .filter(d => d.age >= 0)
        .map(d => ({ x: round(d.x - (DW * PW) / 2), y: round(d.y), s: d.age })),
      hearts: hearts.map(h => ({
        x: round(h.x + Math.sin(h.phase + h.age * 0.9) * 0.25 - (HW * PW) / 2),
        y: round(h.y),
        s: h.age,
      })),
      dot: laser?.isOn
        ? {
            x: round(clamp(laser.x, 0, env.size().columns) - (DOT * PW) / 2),
            y: round(Math.max(0, laser.y - (DOT * PH) / 2)),
            glow: sim.clock % 4 < 2,
          }
        : null,
      fly: fly ? flyView(fly) : null,
      stars: stars.map(st => ({
        x: round(st.x - (STAR * PW) / 2),
        y: round(Math.max(0, st.y - (STAR * PH) / 2)),
        s: st.age,
      })),
      face: faceT,
      snow: env.props().snow,
      rain: env.props().rain,
      hat: env.props().hat,
      prints: prints.map((p, i) => ({ x: round(p.x), row: p.row, s: printStage(p.age, prints.length - 1 - i) })),
      clumps: clumps.map(c => ({ x: round(c.x - (c.size * PW) / 2), y: round(c.y), size: c.size })),
    }
    let v = poseView(base)
    // Fed up: the tail lashes side to side.
    if ((sim.pose === 'flick' || flickT > 0) && v.kind !== 'sleep') v = { ...v, tail: sim.clock % 2 === 0 ? 2 : -2 }
    // What has gathered on its head, where the head as drawn now keeps it.
    if (capT >= CAP_AT[0] && bearsSnow(v)) v = { ...v, cap: capStage() }
    // A click on the cat: a short, pleased squint over whatever it is doing.
    if (happyT > 0 && v.eyes !== 'closed') v = { ...v, eyes: 'happy' }
    // A sneeze, over that too.
    if (achooT >= 0 && canSneeze(v)) v = sneezeView(v)
    // Out in the rain with no leaf over it, its ears are laid back, whatever
    // it is doing: sat before its leaf is up, nodding, at its ball, at the
    // laptop, on its feet. Up again under the leaf. Not off the ground, or
    // pleased, or its face up close.
    const isBared = v.leaf !== 2 && v.leaf !== 3 && v.kind !== 'sleep'
    return isRainy() && isBared && v.lift === 0 && v.face < 0 && v.eyes !== 'happy' ? { ...v, earsBack: EARS_BACK } : v
  }

  const push = () => {
    const v = view()
    const key = JSON.stringify(v)
    if (key === last) return
    last = key
    shown = v
    env.show(v)
  }

  // Into a pose: what it does not keep (POSES) goes.
  const begin = (pose: Pose, dur: number) => {
    const keeps = POSES[pose].keeps ?? {}
    if (!keeps.yarn) yarnState = null
    if (!keeps.hunt) hunt = null
    if (!keeps.lift) lift = 0
    sim.pose = pose
    sim.t = 0
    sim.dur = dur
  }

  const settle = () => {
    begin('sit', 0)
    // In the rain it sits the longer, under its leaf.
    sim.idle = Math.round(between(60, 150) * (env.props().busy ? 2 : 1) * (isRainy() ? RAIN_SIT : 1))
  }

  const newYarn = (ballX: number, ballY: number, phase: Yarn['phase'], isThrown: boolean): Yarn => ({
    ballX,
    ballY,
    v: 0,
    vy: 0,
    spin: 0,
    bounces: 0,
    bats: 0,
    phase,
    pt: 0,
    isMoving: false,
    isThrown,
  })

  const startYarn = () => {
    const dir: 1 | -1 = sim.x < room() / 2 ? 1 : -1
    sim.facing = dir
    begin('yarn', 0)
    yarnState = newYarn(ballAtPaw(sim.x, dir), 0, 'bat', false)
  }

  // A click on empty space: a ball drops from there and the cat runs for it.
  // Not while it is held, falling or getting over the fall: it would leave
  // that mid-air.
  const throwBall = (px: number, py: number) => {
    if (isHandled()) return
    const x = clamp(px - (BALL * PW) / 2, 0, ballRoom())
    const height = clamp(rows() - py - (BALL * PH) / 2, 0, Math.max(0, rows() - BALL * PH))
    sim.quiet = 0
    leaveFly()
    begin('yarn', 0)
    yarnState = newYarn(x, height, 'fall', true)
    sim.facing = ballSide(yarnState)
  }

  const walkSomewhere = () => {
    const space = room()
    let target = rand() * space
    if (Math.abs(target - sim.x) < 5) target = sim.x < space / 2 ? space : 0
    sim.target = target
    sim.facing = target > sim.x ? 1 : -1
    begin('walk', 0)
  }

  const stretch = () => {
    sim.facing = rand() < 0.5 ? 1 : -1
    begin('stretch', 26)
  }

  const next = () => {
    // Every action the cat can take just now is equally likely, under a
    // clear sky or in the snow. In the rain it is less for play and for
    // showing itself: its ball, a stretch and a look over the edge are half
    // as likely; wet, it licks itself twice as readily; and no bug is about
    // to chase.
    const isWet = isRainy()
    const less = isWet ? RAIN_LESS : 1
    const actions: [act: () => void, weight: number][] = [
      [startYarn, less],
      [() => begin('lick', 32), isWet && wetStage() > 0 ? RAIN_LICK : 1],
      [() => begin('bob', 24), 1],
    ]
    if (room() > 6) actions.push([walkSomewhere, 1])
    if (!env.props().busy) {
      actions.push([stretch, less], [() => begin('peek', 46), less])
      if (!fly && !isWet) actions.push([startBug, 1])
    }
    // One of them, by its weight: with all as likely, the one it always was.
    let at = rand() * actions.reduce((sum, [, weight]) => sum + weight, 0)
    const chosen = actions.find(([, weight]) => (at -= weight) < 0) ?? actions[actions.length - 1]!
    chosen[0]()
  }

  const wake = () => {
    sim.quiet = 0
    // It wakes with a stretch, whatever petting was going on as it slept.
    petHold = 0
    strokeTurns = []
    // A butterfly resting on its head takes off.
    leaveFly()
    begin('wake', 22)
  }

  // Gravity and two shrinking bounces in the air; on the ground it rolls on
  // and slows down, bouncing back off the ends.
  const moveBall = (y: Yarn) => {
    if (y.ballY > 0 || y.vy !== 0) {
      y.vy += GRAVITY
      y.ballY -= y.vy
      y.spin += 0.25
      if (y.ballY <= 0) {
        y.ballY = 0
        if (y.bounces < 2 && y.vy > 0.08) {
          y.vy = -y.vy * BOUNCE
          y.bounces++
        } else {
          y.vy = 0
        }
      }
    }
    if (y.phase === 'fall' && y.ballY === 0 && y.vy === 0) {
      // Landed: roll on a little, away from the cat.
      y.phase = 'roll'
      y.v = ROLL * ballSide(y)
    }
    if (y.v !== 0) {
      const hi = ballRoom()
      y.ballX += y.v
      y.spin += y.v * 2.5
      y.v *= 0.86
      if (y.ballX < 0 || y.ballX > hi) {
        y.ballX = clamp(y.ballX, 0, hi)
        y.v = -y.v * 0.5
      }
      if (Math.abs(y.v) < 0.03) y.v = 0
    }
  }

  // The hind feet push off in the gallop's second frame: two puffs kick up
  // behind them, the second a tick later and further back.
  const kickDust = () => {
    const footPx = GALLOP[1]!.feet[1][0]
    const foot = sim.x + (sim.facing === 1 ? footPx : CW - footPx) * PW
    const back = -sim.facing
    dust.push({ x: foot, y: 0, age: 0, drift: 0.12 * back })
    dust.push({ x: foot + 1.1 * back, y: 0.05, age: -1, drift: 0.18 * back })
  }

  // A tick of a gallop. The hind feet push off in its second frame: two
  // puffs, and over snow their prints; the fore feet come down in its
  // fourth, and leave theirs.
  const gallop = () => {
    const frame = sim.t % 4
    if (frame !== 1 && frame !== 3) return
    if (frame === 1) kickDust()
    const [far, near] = frame === 1 ? [0, 1] : [2, 3]
    addPrint(footX(GALLOP[frame]!.feet[far]![0]), 1)
    addPrint(footX(GALLOP[frame]!.feet[near]![0]), 0)
  }

  // Puffs drift back and up a little, then are gone.
  const stepDust = () => {
    if (dust.length === 0) return
    for (const d of dust) {
      d.age++
      if (d.age > 0) {
        d.x += d.drift
        d.y += 0.04
      }
    }
    dust = dust.filter(d => d.age < DUST_SIZES.length)
  }

  const stepYarn = () => {
    const y = yarnState
    if (!y) return settle()
    moveBall(y)
    if (y.phase === 'bat') {
      y.pt++
      if (y.pt === 3) {
        y.v = 0.55 * sim.facing
        y.bats++
      }
      if (y.pt >= 6) y.phase = 'roll'
      return
    }
    const dir = ballSide(y)
    const want = clamp(catForBall(y.ballX, dir), 0, room())
    const d = want - sim.x
    const step = y.isThrown && y.bats === 0 ? RUN_STEP : WALK_STEP
    if (Math.abs(d) > step) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += step * sim.facing
      y.isMoving = true
      if (step === RUN_STEP) gallop()
      return
    }
    sim.x = want
    y.isMoving = false
    sim.facing = dir
    if (y.phase === 'fall' || y.v !== 0) return
    if (y.bats >= 3) return settle()
    y.phase = 'bat'
    y.pt = 0
  }

  const startFace = () => {
    if (sim.pose === 'sleep') settle()
    sim.quiet = 0
    dust = []
    hearts = []
    petHold = 0
    laser = null
    press = null
    lift = 0
    fly = null
    hunt = null
    // It ducks behind the prompt: what had gathered on its head is left there.
    capT = 0
    clumps = []
    faceT = 0
    tellRegion()
  }

  // A heart rises from the top of the head, wherever the head is.
  const addHeart = () => {
    const f = frameOf(shown, env.isMotionReduced())
    const [ex, ey] = f.eye
    hearts.push({
      x: shown.x + (f.dx + ex) * PW + (rand() - 0.5) * 1.2,
      y: Math.max(0, (f.h - (ey - 9)) * PH),
      age: 0,
      phase: rand() * 6,
    })
  }

  const stepHearts = () => {
    if (hearts.length === 0) return
    for (const h of hearts) {
      h.age++
      h.y += 0.1
    }
    hearts = hearts.filter(h => h.age < HEART_LIFE)
  }

  // The rows the cat needs now, for everything it is up to at once.
  const neededRows = () => {
    const isLeapingAt = (l: Laser | null) => l !== null && (l.phase === 'crouch' || l.phase === 'leap')
    const isLeaping = isLeapingAt(laser) || isLeapingAt(hunt)
    const isHopping = POSES[sim.pose].isHopping === true
    return rowsFor({
      face: faceT >= 0,
      // Carried or falling, it needs the room above the prompt; so it does
      // while a press or the pointer over it may pick it up.
      carry: carry !== null || sim.pose === 'drop' || grab !== null || readyT > 0,
      // Hearts rise or petting may make more; a leap, a hop, stars.
      tall: hearts.length > 0 || petHold > 0 || isLeaping || isHopping || stars.length > 0,
    })
  }

  // Asleep with nobody near: nothing of the cat moves but its breath, and
  // the snow or the rain may fall in steps.
  const isIdle = () => sim.pose === 'sleep' && pointerX === null

  // Tells the hooks module what it keeps for the cat, in one word (a second
  // post in the same frame would replace the first): the rows the region
  // needs, and whether the cat is idle. Once as either changes, and again
  // now and then while the region needs more than its own rows: it goes
  // back down on its own if the word stops.
  const tellRegion = () => {
    const rows = neededRows()
    const idle = isIdle()
    const under = shelter()
    const isDue = rows > REGION_ROWS && now - askedAt >= RENEW_TICKS
    // Which way it faces is said only under a leaf, which leans by it.
    const isTurned = under >= 0 && sim.facing !== saidFacing
    const planted = isCovered()
    // How far the leaf it holds is tipped: the rain's drops end on it as it is.
    const dip = under >= 0 && !planted ? LEAF_DIP[pourStage()] : 0
    if (rows === askedRows && idle === saidIdle && under === saidShelter && planted === saidPlanted && dip === saidDip && !isTurned && !isDue) return
    askedRows = rows
    saidIdle = idle
    saidShelter = under
    saidFacing = sim.facing
    saidPlanted = planted
    saidDip = dip
    askedAt = now
    env.tell(ask(rows, idle, under, sim.facing, planted, dip))
  }

  // Held by the scruff: the scruff at the hand, the feet no lower than the
  // prompt's edge, the head no higher than the region's top.
  // Feet no lower than the prompt's edge, the frame no higher than the region.
  const carriedLift = (c: NonNullable<typeof carry>) =>
    clamp(c.h - (HANG_H - SCRUFF_Y) * PH, 0, Math.max(0, rows() - HANG_H * PH))

  const moveCarried = (px: number, py: number) => {
    if (!carry) return
    carry.x = px
    carry.h = rows() - py
    sim.x = clamp(px - SCRUFF_X * PW, 0, room())
  }

  // Picked up: whatever it was playing at stops, and it hangs from the hand.
  const startCarry = (px: number, py: number) => {
    grab = null
    press = null
    laser = null
    clicks = 0
    clickWait = 0
    happyT = 0
    petHold = 0
    petT = 0
    grumpyT = 0
    flickT = 0
    strokeTurns = []
    lastPx = null
    leaveFly()
    sim.quiet = 0
    sim.blink = 0
    begin('carry', 0)
    carry = { x: px, h: 0, lastX: px, a: 0, va: 0, ta: 0, tva: 0 }
    moveCarried(px, py)
    tellRegion()
  }

  // Put down where it is: a little stay before it wanders off again.
  const putDown = () => {
    settle()
    sim.idle = between(...PUT_DOWN_IDLE)
  }

  // Let go: it falls from where it hung, or is simply set down.
  const dropCarry = () => {
    const c = carry
    if (!c) return
    carry = null
    const height = carriedLift(c)
    if (env.isMotionReduced()) return putDown()
    // Set down on the ground: no fall, only the landing.
    if (height <= 0) return begin('land', LAND_TICKS)
    fallLift = height
    fallVy = 0
    begin('drop', 0)
  }

  // The swing: the hand's moves push the feet the other way, and they swing
  // back and settle.
  const stepCarry = () => {
    const c = carry
    if (!c) return settle()
    // A fling counts no more than a brisk move.
    const moved = clamp(c.x - c.lastX, -2, 2)
    c.lastX = c.x
    c.va = clamp(c.va - SWING_PULL * c.a - SWING_DAMP * c.va - SWING_PUSH * moved, -SWING_MAX, SWING_MAX)
    const a = c.a + c.va
    // Out as far as it goes: it stops there and swings back.
    if (Math.abs(a) > SWING_MAX) c.va = 0
    c.a = clamp(a, -SWING_MAX, SWING_MAX)
    // The tail trails the body, and the hand's moves flick it too.
    c.tva = clamp(c.tva - TAIL_PULL * (c.ta - c.a) - TAIL_DAMP * c.tva - TAIL_PUSH * moved, -1, 1)
    const trail = c.ta + c.tva - c.a
    const most = TAIL_MAX / TAIL_REACH
    if (Math.abs(trail) > most) c.tva = 0
    c.ta = c.a + clamp(trail, -most, most)
  }

  // Down, and on landing a puff of dust at each side of its feet.
  const stepDrop = () => {
    if (sim.t <= LET_GO_TICKS) return
    fallVy += FALL
    fallLift -= fallVy
    if (fallLift > 0) return
    fallLift = 0
    for (const side of [-1, 1]) {
      dust.push({ x: sim.x + (27 + side * 6) * PW, y: 0, age: 0, drift: 0.12 * side })
      // Over snow, all four feet: the outer two nearer, the inner two beyond.
      addPrint(sim.x + (27 + side * 8.5) * PW, 0)
      addPrint(sim.x + (27 + side * 3.2) * PW, 1)
    }
    begin('land', LAND_TICKS)
  }

  // Fed up: off a few columns, away from the hand.
  const walkAway = () => {
    const away: 1 | -1 = pointerX !== null && pointerX > sim.x + MID ? -1 : 1
    let target = clamp(sim.x + away * between(3, 6), 0, room())
    if (Math.abs(target - sim.x) < 1) target = clamp(sim.x - away * between(3, 6), 0, room())
    if (Math.abs(target - sim.x) < 1) return settle()
    sim.target = target
    sim.facing = target > sim.x ? 1 : -1
    begin('walk', 0)
  }

  // A toy it is after: a thrown ball or the laser dot. Nothing else (petting,
  // the wave on a long turn) interrupts that.
  const isPlaying = () => yarnState?.isThrown === true || sim.pose === 'laser'

  // Held, falling or getting over the fall: petting does not reach it, and
  // no ball or dot takes it away.
  const isHandled = () => POSES[sim.pose].isHandled === true
  const canPet = () => !isPlaying() && !isHandled()

  // Claude at work. Counters seen while the cat could not react are taken as
  // read, so nothing old turns up later.
  const syncWork = () => {
    lastOops = env.props().oops
    lastPass = env.props().pass
    lastFail = env.props().fail
    typingHold = 0
    stars = []
  }

  const startle = () => {
    startleCool = STARTLE_COOL
    begin('startle', STARTLE_TICKS)
  }

  // Before the sleep branch, so counters move on even while it sleeps. What
  // the person is doing with it comes first: those go unremarked, not queued.
  const workStep = () => {
    if (env.props().typing) typingHold = TYPING_LINGER
    else if (typingHold > 0) typingHold--
    if (startleCool > 0) startleCool--
    const canReact = !isPlaying() && POSES[sim.pose].work !== 'ignore'
    const isOops = env.props().oops > lastOops
    const isPass = env.props().pass > lastPass
    const isFail = env.props().fail > lastFail
    lastOops = env.props().oops
    lastPass = env.props().pass
    lastFail = env.props().fail
    if (!canReact) return
    // Failing tests always startle; any other error, once in a while.
    if (isFail || (isOops && startleCool === 0)) startle()
    else if (isPass) begin('spin', SPIN_TICKS)
    else if (typingHold > 0 && POSES[sim.pose].work === 'type-over' && !(sim.pose === 'yarn' && yarnState?.isThrown)) {
      sim.ox = 0
      sim.oy = 0
      sim.lookHold = 0
      begin('type', 0)
    }
  }

  // Stars thrown off by a happy spin, drifting out and falling back.
  const addStars = () => {
    const height = (CH * PH) / 2 + lift
    for (const dir of [-1, 1]) {
      stars.push({ x: sim.x + MID, y: height, vx: dir * (0.25 + rand() * 0.25), vy: 0.08 + rand() * 0.06, age: 0 })
    }
  }

  const stepStars = () => {
    if (stars.length === 0) return
    for (const st of stars) {
      st.age++
      st.x += st.vx
      st.y = Math.max(0, st.y + st.vy)
      st.vy -= 0.01
    }
    // Off the region's edges, gone.
    const half = (STAR * PW) / 2
    stars = stars.filter(st => st.age < STAR_LIFE && st.x >= half && st.x <= env.size().columns - half)
  }

  // Where the fore paws come down, and where the cat stands to bring them
  // down on a spot.
  const pawX = () => sim.x + (sim.facing === 1 ? LASER_PAW : CW - LASER_PAW) * PW
  const catForSpot = (x: number, dir: 1 | -1) => (dir === 1 ? x - LASER_PAW * PW : x - (CW - LASER_PAW) * PW)
  const dotHeight = (py: number) => clamp(rows() - py, 0, rows())

  const newStalk = (x: number, y: number): Laser => ({
    x,
    y,
    isOn: true,
    phase: 'chase',
    pt: 0,
    from: 0,
    to: 0,
    height: 0,
    aim: 0,
    cool: 0,
    isRunning: false,
    isMoving: false,
  })

  // Not while it is held, falling or getting over the fall, as for a ball.
  const startLaser = (px: number, py: number) => {
    if (isHandled()) return
    sim.quiet = 0
    petHold = 0
    leaveFly()
    // The ball goes; a sleeping cat is up and after it, no stretch.
    begin('laser', 0)
    laser = newStalk(px, dotHeight(py))
  }

  // Let go: the dot is gone. A leap in the air lands first.
  const endLaser = () => {
    if (laser) laser.isOn = false
  }

  const toSearch = () => {
    laser = null
    lift = 0
    begin('search', SEARCH_TICKS)
  }

  const isOnPaws = (l: Laser) => Math.abs(l.x - pawX()) <= PIN_NEAR && l.y <= GROUND_DOT

  // Leaps, the laser dot's and the butterfly's: up off the crouch toward
  // where the paws should come down, an arc as high as the target needs.
  const beginLeap = (l: Laser, want: number) => {
    l.phase = 'leap'
    l.pt = 0
    l.from = sim.x
    // Forward only: a spot just behind the paws is a leap straight up.
    const reach = clamp(want - sim.x, -LEAP_MAX, LEAP_MAX)
    l.to = Math.sign(reach) === -sim.facing ? sim.x : sim.x + reach
    l.height = l.y <= GROUND_DOT ? 0.5 : clamp(l.y - PAW_ROWS, 0.3, REACH)
  }

  // One tick of a leap; true once it has landed.
  const advanceLeap = (l: Laser): boolean => {
    l.pt++
    const u = Math.min(1, l.pt / LEAP_TICKS)
    sim.x = l.from + (l.to - l.from) * u
    lift = l.height * 4 * u * (1 - u)
    if (u < 1) return false
    lift = 0
    l.cool = LEAP_COOL
    l.pt = 0
    // Down on its fore paws, side by side: over snow, their prints.
    addPrint(pawX() - 1.5 * PW, 1)
    addPrint(pawX() + 1.5 * PW, 0)
    return true
  }

  // A stalk's tick begins: the wait before another leap runs down, and it is
  // neither running nor edging closer until it does so again.
  const beginStalkTick = (l: Laser) => {
    if (l.cool > 0) l.cool--
    l.isRunning = false
    l.isMoving = false
  }

  // A pause after a miss; true while it lasts, then back to the chase.
  const isPausing = (l: Laser): boolean => {
    if (l.phase !== 'miss') return false
    if (++l.pt < MISS_TICKS) return true
    l.phase = 'chase'
    return false
  }

  // One tick of the approach to what it stalks, the laser dot or a
  // butterfly: hold the crouch and spring, or crouch for it, or close in.
  // 'sprang' as a leap begins. What differs between the two is in the rules.
  const approach = (l: Laser, rules: StalkRules): 'sprang' | undefined => {
    const dir: 1 | -1 = l.x >= sim.x + MID ? 1 : -1
    const want = clamp(catForSpot(l.x, dir), 0, room())
    const d = want - sim.x
    const isInReach = l.y <= PAW_ROWS + REACH + 0.3

    if (l.phase === 'crouch') {
      // Moved well off where it was aimed, or out of reach: after it again.
      if (Math.abs(want - l.aim) > rules.aimSlack || !isInReach) {
        l.phase = 'chase'
      } else {
        if (++l.pt < CROUCH_TICKS) return undefined
        beginLeap(l, want)
        return 'sprang'
      }
    }

    // Far off: run for it, kicking up dust.
    if (rules.canRun && Math.abs(d) > LEAP_MAX) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += RUN_STEP * sim.facing
      l.isRunning = true
      gallop()
      return undefined
    }
    // Near and low enough: stalk it.
    if (Math.abs(d) <= LEAP_MAX && isInReach && l.cool === 0 && rules.mayPounce) {
      sim.facing = dir
      l.phase = 'crouch'
      l.pt = 0
      l.aim = want
      return undefined
    }
    // Near but too high, or just landed, or out of pounces: edge closer, and
    // watch.
    if (Math.abs(d) > 0.3) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += 2 * WALK_STEP * sim.facing
      l.isMoving = true
    } else {
      sim.facing = dir
    }
    return undefined
  }

  // Off the side, away from the cat: scared off, or done playing.
  const leaveFly = () => {
    const f = fly
    if (!f || f.phase === 'leave') return
    f.phase = 'leave'
    f.pt = 0
    f.vx = f.x < sim.x + MID ? -1 : 1
  }

  // Where a butterfly rests on a sleeping cat: on top of its head.
  const perchSpot = (): Point => {
    const f = frameOf(shown, env.isMotionReduced())
    const [ex, ey] = f.eye
    // On whatever snow has gathered there.
    return [shown.x + (f.dx + ex) * PW, (f.h - (ey - 8 - capRise(shown.cap))) * PH + (FLY_H * PH) / 2]
  }

  const startBug = () => {
    const isFromLeft = rand() < 0.5
    fly = {
      x: isFromLeft ? -1 : env.size().columns + 1,
      y: 1.8,
      baseY: 1 + rand() * 1.5,
      vx: isFromLeft ? 1 : -1,
      t: 0,
      phase: 'play',
      pt: 0,
      hover: 0,
      pounces: 0,
      stay: 0,
    }
    begin('bug', 0)
    hunt = newStalk(fly.x, fly.y)
  }

  const startPerch = () => {
    // In from the nearer side, so it is not long on its way.
    const isFromLeft = sim.x + MID < env.size().columns / 2
    fly = {
      x: isFromLeft ? -1 : env.size().columns + 1,
      y: 2,
      baseY: 2,
      vx: isFromLeft ? 1 : -1,
      t: 0,
      phase: 'toPerch',
      pt: 0,
      hover: 0,
      pounces: 0,
      stay: 0,
    }
  }

  // The butterfly's own flight, every tick it is here, whatever the cat does.
  const stepFly = () => {
    const f = fly
    if (!f) return
    f.t++
    f.pt++
    const catC = sim.x + MID
    switch (f.phase) {
      case 'play': {
        const isFar = Math.abs(f.x - catC) > FLY_FAR
        if (isFar) {
          // Coming in: straight for the cat, quicker.
          f.vx = f.x < catC ? 1 : -1
          f.x += f.vx * FLY_SPEED * 2
        } else if (f.hover > 0) {
          f.hover--
        } else {
          // Round and about the cat, now and then turning or hanging still;
          // dawdling while the cat crouches for it.
          if (rand() < 0.04) f.vx = f.vx === 1 ? -1 : 1
          f.x += f.vx * FLY_SPEED * (hunt?.phase === 'crouch' ? 0.3 : 1)
          if (rand() < 0.02) f.hover = between(5, 10)
        }
        if (rand() < 0.03) f.baseY = 0.6 + rand() * 1.9
        if (Math.abs(f.x - catC) <= FLY_NOTICE && ++f.stay > FLY_STAY) leaveFly()
        break
      }
      case 'dodge':
        f.x += f.vx * FLY_SPEED * 1.5
        f.baseY = 2.6
        if (f.pt >= FLY_DODGE) {
          f.phase = 'play'
          f.pt = 0
          f.baseY = 1 + rand() * 1.5
        }
        break
      case 'held':
        break
      case 'caught':
        if (f.pt >= FLY_HELD) leaveFly()
        break
      case 'toPerch': {
        const [hx, hy] = perchSpot()
        const dx = hx - f.x
        const speed = Math.abs(dx) > FLY_FAR ? FLY_SPEED * 2 : FLY_SPEED
        f.x += Math.sign(dx) * Math.min(Math.abs(dx), speed)
        f.baseY = hy
        if (Math.abs(dx) <= 0.05 && Math.abs(f.y - hy) < 0.15) {
          f.phase = 'perch'
          f.pt = 0
          twitchT = TWITCH_TICKS
        }
        break
      }
      case 'perch': {
        const [hx, hy] = perchSpot()
        f.x = hx
        f.y = hy
        if (f.pt >= FLY_PERCH) leaveFly()
        break
      }
      case 'leave':
        f.x += f.vx * FLY_LEAVE_SPEED
        f.baseY = 2.7
        if (f.x < -1.5 || f.x > env.size().columns + 1.5) fly = null
        break
    }
    if (fly && f.phase !== 'held' && f.phase !== 'caught' && f.phase !== 'perch') f.y += (f.baseY - f.y) * 0.12
  }

  // The cat's side of a visit: watch it, edge closer, stalk and leap.
  const stepBug = () => {
    const f = fly
    const l = hunt
    if (!f || !l) {
      hunt = null
      lift = 0
      return settle()
    }
    beginStalkTick(l)
    l.x = f.x
    l.y = f.y
    const dir: 1 | -1 = f.x >= sim.x + MID ? 1 : -1

    if (l.phase === 'leap') {
      if (!advanceLeap(l)) return
      if (f.phase === 'held') {
        // Caught: under the paws, to slip out in a moment.
        f.phase = 'caught'
        f.pt = 0
        f.x = pawX()
        f.y = 0.2
        l.phase = 'pin'
      } else {
        l.phase = 'miss'
        if (f.pounces >= FLY_POUNCES) leaveFly()
      }
      return
    }
    if (l.phase === 'pin') {
      if (f.phase === 'caught') return
      l.phase = 'watch'
    }
    if (isPausing(l)) return
    // Leaving, or up out of reach: watch it.
    if (f.phase !== 'play') {
      if (f.phase === 'leave') l.phase = 'watch'
      sim.facing = dir
      return
    }
    l.phase = l.phase === 'watch' ? 'chase' : l.phase
    // Too far off to bother with yet: watch it come.
    if (Math.abs(f.x - (sim.x + MID)) > FLY_NOTICE) {
      sim.facing = dir
      return
    }

    // No running at a butterfly: it edges closer, quietly.
    if (approach(l, { aimSlack: FLY_AIM, canRun: false, mayPounce: f.pounces < FLY_POUNCES }) !== 'sprang') return
    f.pounces++
    // Caught or not is settled as it springs: held still, or darting up.
    if (rand() < FLY_CATCH) {
      f.phase = 'held'
    } else {
      f.phase = 'dodge'
      f.vx = rand() < 0.5 ? -1 : 1
    }
    f.pt = 0
  }

  const stepLaser = () => {
    const l = laser
    if (!l) return settle()
    beginStalkTick(l)

    if (l.phase === 'leap') {
      if (!advanceLeap(l)) return
      if (!l.isOn) return toSearch()
      l.phase = isOnPaws(l) ? 'pin' : 'miss'
      return
    }
    if (!l.isOn) return toSearch()
    if (l.phase === 'pin') {
      if (isOnPaws(l)) return
      l.phase = 'chase'
    }
    if (isPausing(l)) return
    approach(l, LASER_RULES)
  }

  const petStep = () => {
    if (petHold === 0 || !canPet()) return
    if (grumpyT > 0) {
      flickT = 4
      return
    }
    // Waving after a long turn finishes first; then it is petted.
    if (sim.pose !== 'pet' && sim.pose !== 'flick' && sim.pose !== 'wave') {
      begin('pet', 0)
      petT = 0
    }
  }

  // A stroke: the pointer moving over the cat turns back after going far
  // enough one way, across or up and down.
  const stroke = (px: number, py: number) => {
    if (lastPx === null || !isOnCat(px, py)) {
      lastPx = isOnCat(px, py) ? px : null
      lastPy = py
      legX = 0
      legY = 0
      return
    }
    const dx = px - lastPx
    const dy = py - lastPy
    lastPx = px
    lastPy = py
    let isTurn = false
    if (dx !== 0) {
      if (legX === 0 || Math.sign(dx) === Math.sign(legX)) legX += dx
      else {
        isTurn = Math.abs(legX) >= STROKE_X
        legX = dx
      }
    }
    if (dy !== 0) {
      if (legY === 0 || Math.sign(dy) === Math.sign(legY)) legY += dy
      else {
        isTurn = isTurn || Math.abs(legY) >= STROKE_Y
        legY = dy
      }
    }
    if (!isTurn) return
    strokeTurns = [...strokeTurns.filter(t => now - t <= STROKE_WINDOW), now]
    if (strokeTurns.length >= STROKE_TURNS) {
      petHold = PET_HOLD
      sim.quiet = 0
      // Petting it scares a butterfly off.
      leaveFly()
    }
  }

  const blinkStep = () => {
    if (sim.blink > 0) sim.blink--
    else if (--sim.blinkIn <= 0) {
      sim.blink = 2
      sim.blinkIn = between(25, 60)
    }
  }

  // ---------------------------------------------------------------------------
  // The poses: each one's rules, its tick and how it is drawn, in one place.
  // ---------------------------------------------------------------------------

  // Most poses last their time and then it sits.
  const untilDone = () => {
    if (sim.t >= sim.dur) settle()
  }

  // Bowing low, then up again: a stretch, and waking with one.
  const bowView = (v: View): View => {
    const isBowing = sim.t >= 3 && sim.t < sim.dur - 3
    return { ...v, kind: isBowing ? 'stretch' : 'side', turn: 0.3 }
  }

  // A shake, at a tick of it: the body swaying one way and the head the
  // other, the tail lashing, eyes shut; its fur on end, where it is.
  const shakeView = (v: View, t: number, isPuffed: boolean): View => {
    const way = t % 2 === 0 ? 1 : -1
    return { ...v, x: round(v.x + way * SHAKE_SWAY), headDx: -way * SHAKE_HEAD, tail: way * 2, eyes: 'blink', isPuffed }
  }

  const POSES: Record<Pose, PoseRules> = {
    sit: {
      work: 'type-over',
      step: () => {
        if (!env.props().busy && sim.quiet >= sleepAfter()) begin('sleep', 0)
        else if (--sim.idle <= 0) next()
        // Snowed under, or soaked by the rain, it shakes it off, where the
        // shake is over before it would do anything else or fall asleep: it
        // is no later for it.
        else if ((isSnowedUnder() || isSoaked()) && sim.idle > SHED_TICKS && (env.props().busy || sim.quiet + SHED_TICKS + 1 < sleepAfter())) {
          begin('shed', SHED_TICKS)
        }
      },
      // In the rain, under its leaf, ducked a little; and at the leaf's low
      // corner the drop that is gathering to fall, hung under it. The rain
      // pools on the leaf, and brimming, the cat tips the leaf and pours it
      // off the tip: in the time it sits, none of its own. One drop in so
      // many it bats, a paw up to the bead, and that one falls sooner. One drop
      // in so many it watches, unless it is watching the pointer: up at the
      // bead as it gathers, on the leaf's low side, and after it as it falls.
      view: v => {
        const leaf = leafStage()
        if (leaf === 0) return v
        const pour = leaf === 2 ? pourStage() : 0
        // Tipped back up, the pool is off it.
        const pool = pourT >= POUR_OVER + POUR_HOLD ? 0 : poolStage()
        const held = { ...v, leaf, headDy: leaf === 2 ? LEAF_DUCK : 0, pool, pour }
        if (leaf !== 2) return held
        // Pouring, it looks up at the leaf's low side, where the rain runs off.
        if (pour !== 0) return isLooking() ? held : { ...held, ox: v.facing, oy: -1 }
        const tip = v.x + (v.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW
        const isWatched = (n: number) => n >= 0 && n % LEAF_WATCH === 0
        const isBead = dripT >= LEAF_DRIP - LEAF_BEAD[0]
        const fallen = v.clumps.find(c => Math.abs(c.x + (c.size * PW) / 2 - tip) < PW)
        const gaze = isLooking()
          ? null
          : isBead && isWatched(leafDrips)
            ? -1
            : fallen && isWatched(leafDrips - 1)
              ? fallen.y > EYE_ROWS + 0.4
                ? -1
                : fallen.y < EYE_ROWS - 0.4
                  ? 1
                  : 0
              : null
        // Reaching for the bead it cranes up after its paw: its head is ducked
        // the less, the further up the paw is.
        const bat = batStage()
        const watching = { ...(gaze === null ? held : { ...held, ox: v.facing, oy: gaze }), bat, headDy: held.headDy - bat }
        if (!isBead) return watching
        const size = dripT < LEAF_DRIP - LEAF_BEAD[1] ? 1 : 2
        return { ...watching, clumps: [...v.clumps, { x: round(tip - (size * PW) / 2), y: round((LEAF.tipUp - size) * PH), size }] }
      },
    },
    lick: {
      work: 'type-over',
      view: v => ({ ...v, headDy: 1, eyes: 'happy', paw: 'lick', pawT: Math.floor(sim.t / 4) % 2 }),
    },
    bob: {
      work: 'type-over',
      view: v => ({ ...v, headDx: BOB[Math.floor(sim.t / 2) % BOB.length] ?? 0 }),
    },
    stretch: { work: 'type-over', view: bowView },
    walk: {
      work: 'type-over',
      step: () => {
        if (Math.abs(sim.target - sim.x) <= WALK_STEP) {
          sim.x = sim.target
          begin('stand', 10)
        } else {
          sim.x += WALK_STEP * sim.facing
        }
      },
      view: v => ({ ...v, kind: 'side', turn: 0.6, legs: Math.floor(sim.t / 2) % 4 }),
    },
    stand: {
      work: 'type-over',
      view: v => ({ ...v, kind: 'side', turn: 0.1 }),
    },
    yarn: {
      work: 'type-over',
      keeps: { yarn: true },
      step: () => stepYarn(),
      view: v => {
        const y = yarnState
        if (!y) return v
        const look = eyesOnBall(y)
        if (y.isMoving) {
          // A thrown ball gets a gallop; following its own batted ball, a walk.
          if (y.isThrown && y.bats === 0) return { ...v, ...look, kind: 'run', legs: sim.t % 4 }
          return { ...v, ...look, kind: 'side', turn: 0.6, legs: Math.floor(sim.t / 2) % 4 }
        }
        const isBatting = y.phase === 'bat' && y.pt >= 2 && y.pt <= 4
        return { ...v, ...look, kind: 'yarn', paw: isBatting ? 'bat' : 'none' }
      },
    },
    peek: { work: 'type-over', view: v => peekView(v) },
    wave: {
      work: 'react',
      view: v => ({ ...v, paw: 'wave', pawT: Math.floor(sim.t / 2) % 2 }),
    },
    sleep: {
      work: 'ignore',
      isDormant: true,
      // A hand coming near only flicks an ear; petting it, it sleeps on,
      // smiling. A click or Claude starting work wakes it.
      step: () => {
        const isNear = pointerX !== null && Math.abs(pointerX - (sim.x + MID)) <= NEAR
        if (isNear && !wasNear) twitchT = TWITCH_TICKS
        else if (twitchT > 0) twitchT--
        wasNear = isNear
        if (petHold > 0 && sim.clock % SLEEP_HEART_EVERY === 0) addHeart()
        // Now and then a butterfly comes to rest on its head.
        // No butterfly comes in the rain.
        if (!fly && !env.props().busy && !isRainy() && rand() < SLEEP_FLY_CHANCE) startPerch()
      },
      view: v => ({
        ...v,
        kind: 'sleep',
        eyes: 'closed',
        // Curled up, neither the tail nor where the eyes point is drawn:
        // left to change, each would redraw the same picture.
        tail: 0,
        ox: 0,
        oy: 0,
        breath: env.isMotionReduced() ? 0 : Math.floor(sim.clock / 15) % 2,
        // In the rain the leaf it held is stuck in the ground over it: it
        // sleeps dry.
        leaf: isCovered() ? 3 : 0,
        isSmiling: petHold > 0,
        isTwitching: twitchT > 0,
      }),
    },
    wake: { work: 'ignore', view: bowView },
    pet: {
      work: 'ignore',
      step: () => {
        if (petHold === 0) {
          petT = 0
          settle()
          return
        }
        if (sim.t % HEART_EVERY === 1) addHeart()
        if (++petT >= PET_LONG) {
          petT = 0
          if (rand() >= PURR_ON_CHANCE) {
            grumpyT = GRUMPY_TICKS
            begin('flick', FLICK_TICKS)
          }
        }
      },
      view: v => {
        // Head tipped toward the hand, a purring shiver, a slow tail.
        const lean = pointerX === null ? 0 : clampUnit((pointerX - (sim.x + MID)) / 3)
        return {
          ...v,
          eyes: 'happy',
          turn: round(lean * 0.35 * sim.facing),
          headDx: round(lean * 1.5 * sim.facing + (sim.clock % 2)),
          tail: TAIL_SEQ[Math.floor(sim.clock / 6) % TAIL_SEQ.length] ?? 0,
        }
      },
    },
    // Its tail lashes: drawn over every pose while flickT runs (view()).
    flick: {
      work: 'ignore',
      step: () => {
        if (sim.t >= sim.dur) walkAway()
      },
    },
    laser: {
      work: 'ignore',
      keeps: { lift: true },
      step: () => stepLaser(),
      view: v => (laser ? stalkView(v, laser) : v),
    },
    search: {
      work: 'ignore',
      view: v => {
        // Where did it go? A look one way, the other, and back.
        const look = sim.t < 5 ? -1 : sim.t < 10 ? 1 : -1
        return { ...v, ox: look, oy: 0, turn: round(look * 0.3 * sim.facing) }
      },
    },
    bug: {
      work: 'type-over',
      keeps: { hunt: true, lift: true },
      step: () => stepBug(),
      view: v => {
        const f = fly
        if (!hunt || !f) return v
        // Eyes on the butterfly, wherever the pointer is.
        return stalkView({ ...v, ...eyesOn(f.x, f.y) }, hunt)
      },
    },
    type: {
      work: 'react',
      step: () => {
        if (typingHold === 0) settle()
      },
      // Eyes down on the screen, paws taking turns, the glow now and then
      // flickering.
      view: v => ({
        ...v,
        kind: 'laptop',
        ox: 0,
        oy: 1,
        pawT: Math.floor(sim.t / 2) % 2,
        legs: sim.clock % 23 < 2 ? 1 : 0,
      }),
    },
    startle: {
      work: 'react',
      isHopping: true,
      view: v => {
        // Up off the ground with its fur on end, then a shake of the head.
        const t = sim.t
        const isShocked = t < STARTLE_SHOCK
        return {
          ...v,
          eyes: isShocked ? 'shock' : v.eyes,
          isPuffed: isShocked,
          lift: t < 5 ? round(0.5 * Math.sin((Math.PI * t) / 5)) : 0,
          headDx: t >= STARTLE_SHOCK ? (t % 2 === 0 ? 1.5 : -1.5) : 0,
        }
      },
    },
    spin: {
      work: 'react',
      isHopping: true,
      step: () => {
        if (sim.t % 3 === 1) addStars()
        untilDone()
      },
      view: v => {
        // Round once, hopping: front, side, back, the other side, front.
        const t = sim.t
        const lift = round(0.35 * Math.abs(Math.sin((Math.PI * t) / 3)))
        switch (Math.min(4, Math.floor(t / 3))) {
          case 1:
            return { ...v, kind: 'side', facing: 1, turn: 0.6, lift, eyes: 'happy' }
          case 2:
            return { ...v, kind: 'back', lift }
          case 3:
            return { ...v, kind: 'side', facing: -1, turn: 0.6, lift, eyes: 'happy' }
          default:
            return { ...v, eyes: 'happy', lift }
        }
      },
    },
    carry: {
      work: 'ignore',
      isHandled: true,
      step: () => stepCarry(),
      view: v =>
        carry
          ? {
              ...v,
              kind: 'hang',
              lift: round(carriedLift(carry)),
              swing: env.isMotionReduced() ? 0 : round(Math.round(carry.a / SWING_STEP) * SWING_STEP),
              // The tip, across the screen from the body's line, as drawn.
              tail:
                sim.facing *
                clamp(Math.round(v.tail * 0.5 + (carry.ta - carry.a) * TAIL_REACH), -TAIL_MAX, TAIL_MAX),
              ox: 0,
              oy: 0,
            }
          : v,
    },
    drop: {
      work: 'ignore',
      isHandled: true,
      step: () => stepDrop(),
      view: v => ({ ...v, kind: sim.t < LET_GO_TICKS ? 'hang' : 'fall', lift: round(fallLift), ox: 0, oy: 0 }),
    },
    land: {
      work: 'ignore',
      isHandled: true,
      step: () => {
        if (sim.t >= sim.dur) begin('shake', SHAKE_TICKS)
      },
      view: v => ({ ...v, kind: 'land', eyes: 'blink', ox: 0, oy: 0 }),
    },
    shake: {
      work: 'ignore',
      isHandled: true,
      // Out in the rain, the shake dries it too.
      step: () => {
        if (sim.t === SHED_FLING) shakeDry()
        if (sim.t >= sim.dur) putDown()
      },
      view: v => {
        const t = sim.t
        if (t >= SHAKE_FUR_TICKS) return { ...v, eyes: 'happy' }
        return shakeView(v, t, t < SHAKE_FUR_TICKS - 1)
      },
    },
    shed: {
      work: 'react',
      // Its wait for what it does next runs on as it shakes, as if it sat.
      step: () => {
        sim.idle--
        if (sim.t === SHED_FLING) {
          dropCap(true)
          shakeDry()
        }
        if (sim.t >= sim.dur) begin('sit', 0)
      },
      // The first shakes with the snow, or the rain, still on; as it flies off, fur on
      // end; then a pleased squint.
      view: v => {
        const t = sim.t
        if (t >= SHAKE_FUR_TICKS) return { ...v, eyes: 'happy' }
        return shakeView(v, t, t >= SHED_FLING && t < SHAKE_FUR_TICKS - 1)
      },
    },
  }

  // No isWindowFocused gate: clicking the cat moves focus into its own region,
  // which reads as the window losing focus and froze the cat mid-motion.
  const tick = () => {
    now++
    sim.x = Math.min(sim.x, room())
    if (sim.lookHold > 0 && --sim.lookHold === 0) {
      sim.ox = 0
      sim.oy = 0
    }
    if (happyT > 0) happyT--
    if (readyT > 0) readyT--
    if (clickWait > 0 && --clickWait === 0) clicks = 0
    if (faceT >= 0) {
      if (++faceT >= FACE_TICKS) faceT = -1
      syncWork()
      tellRegion()
      return push()
    }
    if (env.isMotionReduced()) {
      // Still sat, or held up without a swing.
      if (sim.pose !== 'sit' && !(sim.pose === 'carry' && carry)) settle()
      dust = []
      hearts = []
      petHold = 0
      laser = null
      press = null
      lift = 0
      fly = null
      hunt = null
      // No snow falls and no rain: none gathers, and what had is gone.
      capT = 0
      wetT = 0
      leafT = 0
      clumps = []
      syncWork()
      tellRegion()
      return push()
    }
    sim.clock++
    sim.t++
    stepDust()
    stepHearts()
    stepFly()
    stepStars()
    stepPrints()
    stepCap()
    stepWet()
    if (petHold > 0) petHold--
    if (grumpyT > 0) grumpyT--
    if (flickT > 0) flickT--

    const busy = env.props().busy
    const isBusyPlaying = isPlaying()
    if (busy !== wasBusy) {
      wasBusy = busy
      if (busy && sim.pose === 'sleep') wake()
      // Claude starting work sends a butterfly off.
      if (busy) leaveFly()
    }
    workStep()
    if (env.props().done !== lastDone) {
      const isNew = env.props().done > lastDone
      lastDone = env.props().done
      if (isNew && sim.pose !== 'sleep' && sim.pose !== 'wake' && !isBusyPlaying && !isHandled()) {
        sim.facing = 1
        begin('wave', 24)
      }
    }
    sim.quiet = busy || pointerX !== null ? 0 : sim.quiet + 1

    // Asleep: nothing but its own tick; no blinking, no petting to answer.
    const dormant = POSES[sim.pose]
    if (dormant.isDormant) {
      dormant.step?.()
      tellRegion()
      return push()
    }
    wasNear = false
    twitchT = 0

    if (sim.pose !== 'lick') blinkStep()
    else sim.blink = 0

    petStep()
    // The pose petting may have just put it in.
    ;(POSES[sim.pose].step ?? untilDone)()
    tellRegion()
    push()
  }

  const eyeCell = (): Point => {
    const f = frameOf(shown, env.isMotionReduced())
    if (f.isFace) {
      const left = clamp(shown.x + MID - (FW * FPW) / 2, 0, Math.max(0, env.size().columns - FW * FPW))
      return [left + (f.eye[0] + 0.5) * FPW, rows() - FH * FPH + (f.eye[1] + 0.5) * FPH]
    }
    return [shown.x + (f.dx + f.eye[0] + 0.5) * PW, rows() - f.h * PH - shown.lift + (f.eye[1] + 0.5) * PH]
  }

  const isOnCat = (px: number, py: number): boolean => {
    const { g, res, dx, h } = frameOf(shown, env.isMotionReduced())
    const cx = Math.floor((px - shown.x - dx * PW) / (PW / res))
    const cy = Math.floor((py - (rows() - h * PH - shown.lift)) / (PH / res))
    // Grid pixels are looked up by whole index, so a fractional res rounds.
    const reach = Math.ceil(3 * res)
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (at(g, x, y)) return true
      }
    }
    return false
  }

  const onDown = (px: number, py: number) => {
    // The easter egg owns every click while it runs.
    if (faceT >= 0) return
    // Empty space: a ball once let go, or the laser dot if it is dragged.
    if (!isOnCat(px, py)) {
      if (!env.isMotionReduced()) press = { x: px, y: py }
      return
    }
    // Dragged, this picks it up; let go where it is, a click.
    grab = { x: px, y: py }
    clicks++
    clickWait = CLICK_WAIT
    if (clicks >= 3) {
      clicks = 0
      clickWait = 0
      happyT = 0
      return startFace()
    }
    if (sim.pose === 'sleep') return wake()
    happyT = HAPPY_TICKS
  }

  const pointer = (e: ClientPointerEvent) => {
    if (e.type === 'leave') {
      sim.lookHold = env.isMotionReduced() ? 1 : 15
      pointerX = null
      lastPx = null
      press = null
      grab = null
      readyT = 0
      endLaser()
      dropCarry()
      tellRegion()
      return
    }
    const px = e.fine?.x ?? e.x + 0.5
    const py = e.fine?.y ?? e.y + 0.5
    pointerX = px
    // Over the cat, the region gets ready to carry it.
    if (!carry && faceT < 0 && (e.type === 'move' || e.type === 'enter') && isOnCat(px, py)) {
      readyT = READY_TICKS
      tellRegion()
    }
    if (e.type === 'down') onDown(px, py)
    if (e.type === 'move' && carry) {
      moveCarried(px, py)
      return push()
    }
    if (e.type === 'move' && grab && faceT < 0) {
      if (Math.abs(px - grab.x) >= CARRY_X || Math.abs(py - grab.y) >= CARRY_Y) {
        startCarry(px, py)
        return push()
      }
    } else if (e.type === 'move') {
      if (press && (Math.abs(px - press.x) >= DRAG_X || Math.abs(py - press.y) >= DRAG_Y)) {
        press = null
        if (faceT < 0) startLaser(px, py)
      }
      if (laser?.isOn) {
        laser.x = px
        laser.y = dotHeight(py)
      } else if (faceT < 0 && !env.isMotionReduced()) {
        stroke(px, py)
      }
    }
    if (e.type === 'up') {
      if (press && faceT < 0) throwBall(press.x, press.y)
      press = null
      grab = null
      endLaser()
      dropCarry()
    }
    const [ex, ey] = eyeCell()
    const isFace = frameOf(shown, env.isMotionReduced()).isFace
    const dx = (px - ex) / (isFace ? FPW : PW)
    const dy = (py - ey) / (isFace ? FPH : PH)
    const len = Math.hypot(dx, dy)
    sim.lookHold = 0
    sim.ox = len < 4 ? 0 : clampUnit(Math.round((dx / len) * 1.3))
    sim.oy = len < 4 ? 0 : clampUnit(Math.round((dy / len) * 1.3))
    push()
  }

  push()
  return { tick, pointer, pose: () => sim.pose }
}
