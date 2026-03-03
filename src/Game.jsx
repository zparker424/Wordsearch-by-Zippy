import React, { useEffect, useState, useRef } from 'react'
import { getRandomWords, placeWords, listCategories } from './wordGenerator.js'

function coordsEqual(a,b){ return a && b && a[0]===b[0] && a[1]===b[1] }

export default function Game(){
  const SIZE = 12
  const [words, setWords] = useState([])
  const [grid, setGrid] = useState([])
  const [found, setFound] = useState([])
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const timerRef = useRef(null)
  const [selectStart, setSelectStart] = useState(null)
  const [selectEnd, setSelectEnd] = useState(null)
  const [score, setScore] = useState(0)
  const [category, setCategory] = useState('mixed')
  const [customWords, setCustomWords] = useState(null)
  const [selecting, setSelecting] = useState(false)

  const categories = ['mixed', ...listCategories()]

  useEffect(()=>{ resetGame() }, [])

  useEffect(()=>{
    if(running){
      timerRef.current = setInterval(()=> setElapsed(e => e + 1), 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return ()=> clearInterval(timerRef.current)
  },[running])

  function resetGame(){
    const ws = customWords && customWords.length>0 ? customWords.slice(0,10) : getRandomWords(category, 10)
    const placed = placeWords(ws, SIZE)
    setWords(ws)
    setGrid(placed.grid)
    setFound([])
    setSelectStart(null)
    setSelectEnd(null)
    setElapsed(0)
    setRunning(false)
    setScore(0)
  }

  function startGame(){ resetGame(); setRunning(true) }

  function startSelection(x,y){
    if(!running) return
    setSelectStart([x,y])
    setSelectEnd([x,y])
    setSelecting(true)
  }

  function updateSelection(x,y){
    if(!selecting) return
    setSelectEnd([x,y])
  }

  function finishSelection(){
    if(!running) { setSelectStart(null); setSelectEnd(null); setSelecting(false); return }
    if(!selectStart || !selectEnd){ setSelectStart(null); setSelectEnd(null); setSelecting(false); return }
    const start = selectStart
    const end = selectEnd
    const path = getPath(start,end)
    if(!path) { setSelectStart(null); setSelectEnd(null); setSelecting(false); return }
    const letters = path.map(([cx,cy]) => grid[cy][cx]).join('')
    const rev = letters.split('').reverse().join('')
    const matchIndex = words.findIndex(w => (!found.includes(w)) && (w===letters || w===rev))
    if(matchIndex !== -1){
      const w = words[matchIndex]
      setFound(f => [...f, w])
      const points = Math.max(1000 - elapsed*10, 10)
      setScore(s => s + points)
      // finalize if last
      if(found.length + 1 === words.length){
        setRunning(false)
        saveResult(score + points)
      }
    }
    setSelectStart(null)
    setSelectEnd(null)
    setSelecting(false)
  }

  function getPath(a,b){
    const dx = b[0]-a[0]
    const dy = b[1]-a[1]
    const stepX = Math.sign(dx)
    const stepY = Math.sign(dy)
    if(dx !==0 && dy !==0 && Math.abs(dx) !== Math.abs(dy)) return null
    const len = Math.max(Math.abs(dx), Math.abs(dy))
    const path = []
    for(let i=0;i<=len;i++) path.push([a[0]+i*stepX, a[1]+i*stepY])
    return path
  }

  function saveResult(finalScore){
    const name = prompt('Enter name for leaderboard (or leave blank)') || 'Anonymous'
    const board = JSON.parse(localStorage.getItem('ws_leaderboard')||'[]')
    board.push({ name, score: finalScore, time: elapsed, date: Date.now() })
    board.sort((a,b)=> b.score - a.score)
    localStorage.setItem('ws_leaderboard', JSON.stringify(board.slice(0,20)))
    alert('Game finished! Score: '+finalScore)
  }

  function showLeaderboard(){
    const board = JSON.parse(localStorage.getItem('ws_leaderboard')||'[]')
    if(board.length===0) return alert('No scores yet')
    const text = board.map((r,i)=>`${i+1}. ${r.name} — ${r.score} pts — ${r.time}s`).join('\n')
    alert(text)
  }

  return (
    <div className="game">
      <div className="controls">
        <label>Category: <select value={category} onChange={e=>setCategory(e.target.value)}>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select></label>
        <label>Custom list: <input type="file" accept=".txt" onChange={e=>{
          const f = e.target.files[0]
          if(!f) return
          const reader = new FileReader()
          reader.onload = ev => {
            const lines = ev.target.result.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(s=>s.toUpperCase())
            setCustomWords(lines)
          }
          reader.readAsText(f)
        }} /></label>
        <button onClick={startGame}>Start</button>
        <button onClick={()=>{ setRunning(r=>!r) }}>{running? 'Pause':'Resume'}</button>
        <button onClick={resetGame}>Reset</button>
        <button onClick={showLeaderboard}>Leaderboard</button>
        <div className="status">Time: {elapsed}s — Score: {score} — Found: {found.length}/{words.length}</div>
      </div>
      <div className="content">
        <div className="grid" style={{gridTemplateColumns: `repeat(${SIZE}, 32px)`}}>
          {grid.map((row,y)=> row.map((ch,x)=>{
            const cellSel = (selectStart && selectEnd) ? getPath(selectStart, selectEnd) : null
            const inCurrent = cellSel && cellSel.some(([cx,cy])=> cx===x && cy===y)
            const matched = found.some(w => false) // placeholder for cell-level found detection
            const cls = ['cell']
            if(inCurrent) cls.push('sel')
            // highlight cells that are part of a found word: compute whether this cell belongs to any found word's path
            let foundCell = false
            for(const w of found){
              // try to find w in grid by scanning paths — simple brute force
              // scan eight directions
              const dirs = [[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]
              outer: for(let yy=0; yy<SIZE; yy++){
                for(let xx=0; xx<SIZE; xx++){
                  for(const d of dirs){
                    const path = []
                    for(let k=0;k<w.length;k++){
                      const nx = xx + d[0]*k
                      const ny = yy + d[1]*k
                      if(nx<0||nx>=SIZE||ny<0||ny>=SIZE) break
                      path.push([nx,ny])
                    }
                    if(path.length===w.length){
                      const s = path.map(([cx,cy])=>grid[cy][cx]).join('')
                      const rs = s.split('').reverse().join('')
                      if(s===w || rs===w){
                        if(path.some(([cx,cy])=>cx===x && cy===y)){ foundCell = true; break outer }
                      }
                    }
                  }
                }
              }
            }
            if(foundCell) cls.push('foundcell')
            return (
              <div key={`${x}-${y}`} className={cls.join(' ')}
                onMouseDown={()=> startSelection(x,y)}
                onMouseEnter={()=> updateSelection(x,y)}
                onMouseUp={()=> finishSelection()}
                onTouchStart={(e)=>{ e.preventDefault(); startSelection(x,y) }}
                onTouchMove={(e)=>{ e.preventDefault(); const el = document.elementFromPoint(e.touches[0].clientX, e.touches[0].clientY); if(el && el.dataset && el.dataset.xy){ const [xx,yy] = el.dataset.xy.split(',').map(Number); updateSelection(xx,yy) } }}
                data-xy={`${x},${y}`}>
                {ch}
              </div>
            )
          }))}
        </div>
        <div className="panel">
          <h3>Words</h3>
          <ul>
            {words.map(w => (
              <li key={w} className={found.includes(w)? 'found':''}>{w}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
