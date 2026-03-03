/**
 * wordsearch-core.js
 * ──────────────────
 * Framework-agnostic core for the daily word search game.
 * Zero dependencies — works in React, Vue, Svelte, vanilla JS, Node, etc.
 *
 * QUICK-START (vanilla JS)
 * ─────────────────────────
 *   import { getDailySetup, getPath, checkSelection, buildFoundCells, calcScore } from './wordsearch-core.js'
 *   import { WORDS } from './words.js'   // or supply your own string[]
 *
 *   // 1. Build today's puzzle (same result on every device for the same date)
 *   const { words, grid, placed } = getDailySetup(WORDS, 10, 12)
 *
 *   // 2. When the player drags from cell A to cell B:
 *   const path = getPath([ax, ay], [bx, by])          // null if not a valid line
 *   const hit  = checkSelection(path, grid, words, foundSoFar)
 *   // hit → { word: 'TIGER', entry: { word, start, dir } } | null
 *
 *   // 3. Track which cells to highlight:
 *   const highlightSet = buildFoundCells(placed, foundWords)  // Set<"x,y">
 *
 *   // 4. Final score when all words are found:
 *   const pts = calcScore(timeLeftSeconds)
 *
 * DATA SHAPES
 * ───────────
 *   Grid      → string[][]           grid[y][x] is an uppercase letter
 *   PlacedEntry → { word: string, start: [x,y], dir: [dx,dy] }
 *   SetupResult → { words: string[], grid: string[][], placed: PlacedEntry[] }
 *     ↳  `words` contains only words that were actually placed (safe to display)
 *
 * GAME STATE MACHINE (implement in your framework)
 * ─────────────────────────────────────────────────
 *   'idle' ──[start]──► 'running' ──[all found]──► 'won'
 *                           │
 *                       [timer=0]
 *                           │
 *                           ▼
 *                       'timeout'
 *   Any state ──[reset]──► 'idle'
 *   'running' ──[pause]──► 'paused' ──[resume]──► 'running'
 *
 * SCORING
 * ────────
 *   Score = timeLeft * 10, awarded only when ALL words are found.
 *   If the countdown reaches 0 first: score = 0.
 *   Max score ≈ COUNTDOWN * 10  (e.g. 180 * 10 = 1800 with default settings).
 */

// ─── Configuration ──────────────────────────────────────────────────────────

/** Default game settings — override by passing different values to functions. */
export const GAME_DEFAULTS = {
  COUNTDOWN:   180,   // seconds per game
  WORD_COUNT:  10,    // words per puzzle
  GRID_SIZE:   12,    // grid is GRID_SIZE × GRID_SIZE
  MAX_PLACE_ATTEMPTS: 500,  // placement retries per word before giving up
}

// ─── Seeded RNG ──────────────────────────────────────────────────────────────

/**
 * Returns a deterministic pseudo-random number generator seeded by `seed`.
 * Using the same seed always produces the same sequence.
 *
 * @param   {number} seed  - Any 32-bit unsigned integer.
 * @returns {() => number} - Function returning floats in [0, 1).
 */
export function seededRandom(seed) {
  let s = seed >>> 0
  return function () {
    s = (s * 1664525 + 1013904223) & 0xffffffff
    return (s >>> 0) / 0x100000000
  }
}

/**
 * Returns a deterministic integer seed for a given date.
 * All players on the same calendar day receive the same seed.
 *
 * @param {Date} [date=new Date()] - Defaults to today in local time.
 * @returns {number}
 */
export function createDailySeed(date = new Date()) {
  // Month is 1-based so "2026-1-5" and "2026-10-5" can't collide
  const str = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) & 0xffffffff
  }
  return hash >>> 0
}

// ─── Word selection ──────────────────────────────────────────────────────────

/**
 * Picks `count` words from `wordPool` using a seeded shuffle.
 * Call with `createDailySeed()` to get today's words, or any seed for testing.
 *
 * @param {string[]} wordPool - Full word list (e.g. the exported WORDS array).
 * @param {number}   count    - Number of words to pick.
 * @param {number}   seed     - Seed value from createDailySeed() or any uint32.
 * @returns {{ selected: string[], rng: () => number }}
 *   Returns both the selected words AND the rng so you can reuse it for placement.
 */
export function pickWords(wordPool, count, seed) {
  const rng  = seededRandom(seed)
  const pool = [...wordPool]
  // Fisher-Yates shuffle using seeded rng
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return { selected: pool.slice(0, count), rng }
}

// ─── Grid placement ──────────────────────────────────────────────────────────

/**
 * Places `words` onto a `size × size` grid.
 * Words can run in any of 8 directions (horizontal, vertical, both diagonals,
 * forwards or backwards).  Letters may overlap if they match.
 * Words that cannot be placed after `maxAttempts` tries are silently skipped —
 * check `placed.length` vs `words.length` if you want to detect this.
 *
 * @param {string[]}     words       - Uppercase words to place.
 * @param {number}       [size=12]   - Grid dimension.
 * @param {()=>number}   [rng]       - RNG function; defaults to Math.random.
 * @param {number}       [maxAttempts=500]
 * @returns {{ grid: string[][], placed: PlacedEntry[] }}
 *   `grid`   — 2D array of uppercase letters, grid[y][x].
 *   `placed` — only the words that were successfully placed.
 */
export function placeWords(
  words,
  size        = GAME_DEFAULTS.GRID_SIZE,
  rng         = Math.random,
  maxAttempts = GAME_DEFAULTS.MAX_PLACE_ATTEMPTS
) {
  const grid = Array.from({ length: size }, () => Array(size).fill(null))
  const DIRECTIONS = [
    [0,1],[1,0],[0,-1],[-1,0],   // right, down, left, up
    [1,1],[1,-1],[-1,1],[-1,-1]  // diagonals
  ]
  const placed = []

  for (const word of words) {
    const len = word.length
    let ok = false

    for (let attempt = 0; attempt < maxAttempts && !ok; attempt++) {
      const [dx, dy]   = DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)]
      const xStart     = Math.floor(rng() * size)
      const yStart     = Math.floor(rng() * size)
      const xEnd       = xStart + dx * (len - 1)
      const yEnd       = yStart + dy * (len - 1)

      // Reject if word runs off the grid
      if (xEnd < 0 || xEnd >= size || yEnd < 0 || yEnd >= size) continue

      // Reject if any cell is occupied by a different letter
      let conflict = false
      for (let k = 0; k < len; k++) {
        const cell = grid[yStart + dy * k][xStart + dx * k]
        if (cell && cell !== word[k]) { conflict = true; break }
      }
      if (conflict) continue

      // Commit
      for (let k = 0; k < len; k++) {
        grid[yStart + dy * k][xStart + dx * k] = word[k]
      }
      placed.push({ word, start: [xStart, yStart], dir: [dx, dy] })
      ok = true
    }
  }

  // Fill empty cells with random letters
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!grid[y][x]) grid[y][x] = ALPHA[Math.floor(rng() * ALPHA.length)]
    }
  }

  return { grid, placed }
}

// ─── Convenience wrapper ─────────────────────────────────────────────────────

/**
 * One-call setup for today's daily puzzle.
 * Identical word selection AND grid layout on every device for the same date.
 *
 * @param {string[]} wordPool          - Full word list.
 * @param {number}   [count=10]        - Words per puzzle.
 * @param {number}   [size=12]         - Grid size.
 * @param {Date}     [date=new Date()] - Override the date for testing.
 * @returns {{ words: string[], grid: string[][], placed: PlacedEntry[] }}
 *   `words` contains only the words that were actually placed —
 *   safe to pass directly to your UI word list.
 */
export function getDailySetup(
  wordPool,
  count = GAME_DEFAULTS.WORD_COUNT,
  size  = GAME_DEFAULTS.GRID_SIZE,
  date  = new Date()
) {
  const seed               = createDailySeed(date)
  const { selected, rng }  = pickWords(wordPool, count, seed)
  const { grid, placed }   = placeWords(selected, size, rng)
  return { words: placed.map(p => p.word), grid, placed }
}

// ─── Selection helpers ───────────────────────────────────────────────────────

/**
 * Returns the array of [x, y] cells that form a straight line from `a` to `b`.
 * Valid lines are horizontal, vertical, or exactly 45° diagonal.
 * Returns `null` for any other angle (so you can silently ignore bad drags).
 *
 * @param {[number,number]} a - Start cell [x, y].
 * @param {[number,number]} b - End cell   [x, y].
 * @returns {[number,number][] | null}
 */
export function getPath(a, b) {
  const dx    = b[0] - a[0]
  const dy    = b[1] - a[1]
  const stepX = Math.sign(dx)
  const stepY = Math.sign(dy)
  // Reject non-axis-aligned, non-diagonal drags
  if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) return null
  const len  = Math.max(Math.abs(dx), Math.abs(dy))
  const path = []
  for (let i = 0; i <= len; i++) path.push([a[0] + i * stepX, a[1] + i * stepY])
  return path
}

/**
 * Checks whether a selection path matches any unFound word (forwards or backwards).
 *
 * @param {[number,number][]} path      - From getPath().
 * @param {string[][]}        grid      - From getDailySetup().
 * @param {string[]}          words     - Full word list for the puzzle.
 * @param {string[]}          found     - Words already found this game.
 * @returns {{ word: string, entry: PlacedEntry } | null}
 *   Returns the matched word and its placement data, or null on no match.
 */
export function checkSelection(path, grid, words, found) {
  if (!path) return null
  const letters = path.map(([x, y]) => grid[y][x]).join('')
  const rev     = letters.split('').reverse().join('')
  const word    = words.find(w => !found.includes(w) && (w === letters || w === rev))
  return word ? { word } : null
}

// ─── Cell highlighting ────────────────────────────────────────────────────────

/**
 * Builds a Set of "x,y" strings for every cell belonging to any found word.
 * O(1) lookup in render: `foundCells.has(`${x},${y}`)`.
 *
 * Rebuild this set whenever `foundWords` changes (e.g. after each correct pick).
 *
 * @param {PlacedEntry[]} placed     - From getDailySetup().
 * @param {string[]}      foundWords - Words found so far.
 * @returns {Set<string>}
 */
export function buildFoundCells(placed, foundWords) {
  const set = new Set()
  for (const { word, start: [sx, sy], dir: [dx, dy] } of placed) {
    if (!foundWords.includes(word)) continue
    for (let k = 0; k < word.length; k++) {
      set.add(`${sx + dx * k},${sy + dy * k}`)
    }
  }
  return set
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

/**
 * Calculates the final score when all words are found.
 * Score = timeLeft × 10.  Returns 0 if called with 0 or negative time.
 *
 * A player who doesn't finish gets 0 (handled by your game loop, not here).
 *
 * @param {number} timeLeft - Seconds remaining on the countdown.
 * @returns {number}
 */
export function calcScore(timeLeft) {
  return Math.max(0, timeLeft) * 10
}
