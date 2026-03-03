import React, { useEffect, useState, useRef } from 'react'
import { getDailySetup } from './wordGenerator.js'

const COUNTDOWN = 180 // seconds — change here to adjust difficulty

// Pure utility — defined outside component so it's stable across renders
function getPath(a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const stepX = Math.sign(dx)
  const stepY = Math.sign(dy)
  if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) return null
  const len = Math.max(Math.abs(dx), Math.abs(dy))
  const path = []
  for (let i = 0; i <= len; i++) path.push([a[0] + i * stepX, a[1] + i * stepY])
  return path
}

function readLeaderboard() {
  try { return JSON.parse(localStorage.getItem('ws_leaderboard') || '[]') } catch { return [] }
}
function writeLeaderboard(board) {
  try { localStorage.setItem('ws_leaderboard', JSON.stringify(board.slice(0, 20))) } catch {}
}

export default function Game() {
  const SIZE = 12

  // ── game data ─────────────────────────────────────────────────────────────
  const [gameData, setGameData]       = useState({ words: [], grid: [], placed: [] })
  const [found, setFound]             = useState([])
  // foundCells is a Set<"x,y"> — O(1) lookup replaces the old O(n⁴) render scan
  const [foundCells, setFoundCells]   = useState(new Set())

  // ── game lifecycle ────────────────────────────────────────────────────────
  // 'idle' | 'running' | 'paused' | 'won' | 'timeout'
  const [gameState, setGameState]     = useState('idle')
  const [timeLeft, setTimeLeft]       = useState(COUNTDOWN)
  const timeLeftRef                   = useRef(COUNTDOWN) // always current value, safe in closures
  const [score, setScore]             = useState(0)

  // ── selection ─────────────────────────────────────────────────────────────
  const [selecting, setSelecting]     = useState(false)
  const [selectStart, setSelectStart] = useState(null)
  const [selectEnd, setSelectEnd]     = useState(null)

  // ── leaderboard / name entry ──────────────────────────────────────────────
  const [playerName, setPlayerName]   = useState('')
  const [nameSaved, setNameSaved]     = useState(false)
  const [showBoard, setShowBoard]     = useState(false)
  const [leaderboard, setLeaderboard] = useState(() => readLeaderboard())

  const timerRef       = useRef(null)
  // pendingStartRef lets startGame() trigger running AFTER resetGame's state
  // commits — avoids the old setTimeout(0) hack
  const pendingStartRef = useRef(false)

  const today = new Date().toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric'
  })

  // Initial load
  useEffect(() => { setGameData(getDailySetup(10, SIZE)) }, [])

  // Fire the timer start once gameData has settled after startGame()
  useEffect(() => {
    if (pendingStartRef.current && gameData.words.length > 0) {
      pendingStartRef.current = false
      setGameState('running')
    }
  }, [gameData])

  // Timer — only ticks when running
  useEffect(() => {
    if (gameState === 'running') {
      timerRef.current = setInterval(() => {
        setTimeLeft(t => {
          const next = t - 1
          timeLeftRef.current = next
          if (next <= 0) {
            clearInterval(timerRef.current)
            setScore(0)
            setGameState('timeout')
            return 0
          }
          return next
        })
      }, 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [gameState])

  // ── actions ───────────────────────────────────────────────────────────────

  function resetGame() {
    clearInterval(timerRef.current)
    const data = getDailySetup(10, SIZE)
    setGameData(data)
    setFound([])
    setFoundCells(new Set())
    setSelectStart(null)
    setSelectEnd(null)
    setTimeLeft(COUNTDOWN)
    timeLeftRef.current = COUNTDOWN
    setGameState('idle')
    setScore(0)
    setNameSaved(false)
    setPlayerName('')
  }

  function startGame() {
    pendingStartRef.current = true
    resetGame()
  }

  function startSelection(x, y) {
    if (gameState !== 'running') return
    setSelectStart([x, y])
    setSelectEnd([x, y])
    setSelecting(true)
  }

  function updateSelection(x, y) {
    if (!selecting) return
    setSelectEnd([x, y])
  }

  function finishSelection() {
    if (gameState !== 'running' || !selectStart || !selectEnd) {
      setSelectStart(null); setSelectEnd(null); setSelecting(false); return
    }
    const path = getPath(selectStart, selectEnd)
    if (!path) { setSelectStart(null); setSelectEnd(null); setSelecting(false); return }

    const { words, placed, grid } = gameData
    const letters = path.map(([cx, cy]) => grid[cy][cx]).join('')
    const rev = letters.split('').reverse().join('')
    const matchIndex = words.findIndex(w => !found.includes(w) && (w === letters || w === rev))

    if (matchIndex !== -1) {
      const w = words[matchIndex]
      const entry = placed.find(p => p.word === w)
      const newFound = [...found, w]
      const newFoundCells = new Set(foundCells)

      if (entry) {
        const [sx, sy] = entry.start
        const [dx, dy] = entry.dir
        for (let k = 0; k < w.length; k++) {
          newFoundCells.add(`${sx + dx * k},${sy + dy * k}`)
        }
      }

      setFound(newFound)
      setFoundCells(newFoundCells)

      if (newFound.length === words.length) {
        clearInterval(timerRef.current)
        const finalScore = timeLeftRef.current * 10
        setScore(finalScore)
        setGameState('won')
      }
    }

    setSelectStart(null); setSelectEnd(null); setSelecting(false)
  }

  function handleSaveName() {
    const name = playerName.trim() || 'Anonymous'
    const timeTaken = COUNTDOWN - timeLeftRef.current
    const board = readLeaderboard()
    board.push({ name, score, time: timeTaken, date: Date.now() })
    board.sort((a, b) => b.score - a.score)
    writeLeaderboard(board)
    const updated = board.slice(0, 20)
    setLeaderboard(updated)
    setNameSaved(true)
  }

  // ── derived render values (cheap, no useMemo needed) ─────────────────────

  const selPath = selectStart && selectEnd ? getPath(selectStart, selectEnd) : null
  const selSet  = selPath
    ? new Set(selPath.map(([x, y]) => `${x},${y}`))
    : new Set()

  const timerClass = timeLeft <= 30 ? 'countdown urgent' : 'countdown'
  const canPause   = gameState === 'running' || gameState === 'paused'

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <div className="game">
      <div className="controls">
        <div className="puzzle-date">Puzzle — {today}</div>

        <div className="btn-row">
          <button onClick={startGame}>Start</button>
          <button
            onClick={() => setGameState(s => s === 'running' ? 'paused' : 'running')}
            disabled={!canPause}
          >
            {gameState === 'running' ? 'Pause' : 'Resume'}
          </button>
          <button onClick={() => setShowBoard(s => !s)}>
            {showBoard ? 'Hide Board' : 'Leaderboard'}
          </button>
        </div>

        <div className="status">
          <span className={timerClass}>{timeLeft}s</span>
          <span className="sep">—</span>
          <span>Score: {score}</span>
          <span className="sep">—</span>
          <span>Found: {found.length}/{gameData.words.length}</span>
        </div>

        {gameState === 'timeout' && (
          <div className="result-msg timeout">Time's up! Score: 0</div>
        )}

        {gameState === 'won' && (
          <div className="result-msg win">
            <span>You won! Score: {score}</span>
            {!nameSaved ? (
              <span className="name-entry">
                <input
                  type="text"
                  placeholder="Your name"
                  value={playerName}
                  onChange={e => setPlayerName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSaveName()}
                  maxLength={24}
                  autoFocus
                />
                <button onClick={handleSaveName}>Save Score</button>
              </span>
            ) : (
              <span className="saved-label">Saved ✓</span>
            )}
          </div>
        )}
      </div>

      <div className="content">
        {/* ── Grid ──────────────────────────────────────────────────────── */}
        <div
          className="grid"
          style={{ gridTemplateColumns: `repeat(${SIZE}, var(--cell-size))` }}
          onMouseLeave={() => { if (selecting) finishSelection() }}
        >
          {gameData.grid.map((row, y) => row.map((ch, x) => {
            const key = `${x},${y}`
            const cls = ['cell']
            if (selSet.has(key))    cls.push('sel')
            if (foundCells.has(key)) cls.push('foundcell')
            return (
              <div
                key={key}
                className={cls.join(' ')}
                onMouseDown={() => startSelection(x, y)}
                onMouseEnter={() => updateSelection(x, y)}
                onMouseUp={() => finishSelection()}
                onTouchStart={(e) => { e.preventDefault(); startSelection(x, y) }}
                onTouchMove={(e) => {
                  e.preventDefault()
                  const touch = e.touches[0]
                  if (!touch) return
                  const el = document.elementFromPoint(touch.clientX, touch.clientY)
                  if (!el || !el.dataset.xy) return
                  const [xx, yy] = el.dataset.xy.split(',').map(Number)
                  updateSelection(xx, yy)
                }}
                onTouchEnd={() => finishSelection()}
                data-xy={key}
              >
                {ch}
              </div>
            )
          }))}
        </div>

        {/* ── Word list ─────────────────────────────────────────────────── */}
        <div className="panel">
          <h3>Words</h3>
          <ul>
            {gameData.words.map(w => (
              <li key={w} className={found.includes(w) ? 'found' : ''}>{w}</li>
            ))}
          </ul>
        </div>

        {/* ── Leaderboard ───────────────────────────────────────────────── */}
        {showBoard && (
          <div className="leaderboard-panel">
            <div className="lb-header">
              <h3>Leaderboard</h3>
              <button className="close-btn" onClick={() => setShowBoard(false)}>✕</button>
            </div>
            {leaderboard.length === 0 ? (
              <p className="lb-empty">No scores yet.</p>
            ) : (
              <ol className="lb-list">
                {leaderboard.map((r, i) => (
                  <li key={i}>
                    <span className="lb-rank">#{i + 1}</span>
                    <span className="lb-name">{r.name}</span>
                    <span className="lb-score">{r.score} pts</span>
                    <span className="lb-time">{r.time}s</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
