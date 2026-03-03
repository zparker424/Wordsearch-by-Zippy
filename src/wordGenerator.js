const CATEGORIES = {
  animals: [
    'DOG','CAT','ELEPHANT','LION','TIGER','BEAR','HORSE','SNAKE','MONKEY','ZEBRA'
  ],
  foods: [
    'PIZZA','BURGER','PASTA','SUSHI','SALAD','TOAST','APPLE','BANANA','CHEESE','BREAD'
  ],
  misc: [
    'CODE','FRIENDS','COMPETE','SPEED','FUN','PUZZLE','GAME','WORD','SEARCH','SMART'
  ]
}

export function getRandomWords(category = 'mixed', count = 10) {
  const pool = []
  if (category === 'mixed') {
    Object.values(CATEGORIES).forEach(arr => pool.push(...arr))
  } else if (CATEGORIES[category]) {
    pool.push(...CATEGORIES[category])
  } else {
    Object.values(CATEGORIES).forEach(arr => pool.push(...arr))
  }
  shuffle(pool)
  return pool.slice(0, count).map(w => w.toUpperCase())
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
}

export function placeWords(words, size = 12) {
  const grid = Array.from({ length: size }, () => Array(size).fill(null))
  const directions = [
    [0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]
  ]

  const placed = []

  for (const word of words) {
    const len = word.length
    let placedThis = false
    for (let attempt = 0; attempt < 200 && !placedThis; attempt++) {
      const dir = directions[Math.floor(Math.random() * directions.length)]
      const dx = dir[0], dy = dir[1]
      const xStart = Math.floor(Math.random() * size)
      const yStart = Math.floor(Math.random() * size)
      const xEnd = xStart + dx * (len - 1)
      const yEnd = yStart + dy * (len - 1)
      if (xEnd < 0 || xEnd >= size || yEnd < 0 || yEnd >= size) continue

      let conflict = false
      for (let k = 0; k < len; k++) {
        const x = xStart + dx * k
        const y = yStart + dy * k
        const cell = grid[y][x]
        if (cell && cell !== word[k]) { conflict = true; break }
      }
      if (conflict) continue

      for (let k = 0; k < len; k++) {
        const x = xStart + dx * k
        const y = yStart + dy * k
        grid[y][x] = word[k]
      }
      placed.push({ word, start: [xStart,yStart], dir: [dx,dy] })
      placedThis = true
    }
  }

  // fill blanks
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!grid[y][x]) grid[y][x] = letters[Math.floor(Math.random() * letters.length)]
    }
  }

  return { grid, placed }
}

export function listCategories(){
  return Object.keys(CATEGORIES)
}

