import { WORDS } from './words.js'

function seededRandom(seed) {
  let s = seed
  return function () {
    s = (s * 1664525 + 1013904223) & 0xffffffff
    return (s >>> 0) / 0xffffffff
  }
}

function getDaySeed() {
  const d = new Date()
  // getMonth() is 0-based; add 1 so the string is unambiguous
  const str = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) & 0xffffffff
  }
  return hash >>> 0
}

// rng defaults to Math.random so placeWords is still usable standalone in tests
export function placeWords(words, size = 12, rng = Math.random) {
  const grid = Array.from({ length: size }, () => Array(size).fill(null))
  const directions = [
    [0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]
  ]
  const placed = []

  for (const word of words) {
    const len = word.length
    let placedThis = false
    // 500 attempts instead of 200 — much less likely to silently drop a word
    for (let attempt = 0; attempt < 500 && !placedThis; attempt++) {
      const dir = directions[Math.floor(rng() * directions.length)]
      const dx = dir[0], dy = dir[1]
      const xStart = Math.floor(rng() * size)
      const yStart = Math.floor(rng() * size)
      const xEnd = xStart + dx * (len - 1)
      const yEnd = yStart + dy * (len - 1)
      if (xEnd < 0 || xEnd >= size || yEnd < 0 || yEnd >= size) continue

      let conflict = false
      for (let k = 0; k < len; k++) {
        const cell = grid[yStart + dy * k][xStart + dx * k]
        if (cell && cell !== word[k]) { conflict = true; break }
      }
      if (conflict) continue

      for (let k = 0; k < len; k++) {
        grid[yStart + dy * k][xStart + dx * k] = word[k]
      }
      placed.push({ word, start: [xStart, yStart], dir: [dx, dy] })
      placedThis = true
    }
    // words that couldn't be placed are simply omitted from `placed`
  }

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!grid[y][x]) grid[y][x] = letters[Math.floor(rng() * letters.length)]
    }
  }

  return { grid, placed }
}

// Returns { words, grid, placed } — all seeded from today's date so every
// device sees identical words AND identical grid layout on the same day.
export function getDailySetup(count = 10, size = 12) {
  const rng = seededRandom(getDaySeed())

  // Seeded shuffle of the word pool
  const pool = [...WORDS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const selected = pool.slice(0, count)

  // Continue using the same rng for placement — same positions on all devices
  const { grid, placed } = placeWords(selected, size, rng)

  // Only expose words that were actually placed (guards against impossible layouts)
  return { words: placed.map(p => p.word), grid, placed }
}
