import { useState, useEffect, useRef, useCallback } from 'react'

// ═══════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════
interface ApplianceDef {
  id: string
  name: string
  icon: string
  watts: number
  category: string
}

interface PlacedAppliance {
  id: string
  type: string
  name: string
  icon: string
  watts: number
  category: string
  isOn: boolean
  hoursPerDay: number
  x: number
  y: number
  roomId: string | null
  roomName: string
}

interface Room {
  id: string
  name: string
  width: number
  height: number
  x: number
  y: number
}

// ═══════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════
const APPLIANCE_DEFS: ApplianceDef[] = [
  { id: 'led-bulb', name: 'LED Bulb', icon: '💡', watts: 10, category: 'Lighting' },
  { id: 'incandescent', name: 'Incandescent Bulb', icon: '💡', watts: 60, category: 'Lighting' },
  { id: 'ceiling-fan', name: 'Ceiling Fan', icon: '🌀', watts: 75, category: 'HVAC' },
  { id: 'ac', name: 'AC Unit', icon: '❄️', watts: 1500, category: 'HVAC' },
  { id: 'fridge', name: 'Refrigerator', icon: '🧊', watts: 150, category: 'Kitchen' },
  { id: 'tv', name: 'TV', icon: '📺', watts: 100, category: 'Electronics' },
  { id: 'washer', name: 'Washing Machine', icon: '🫧', watts: 500, category: 'Laundry' },
  { id: 'microwave', name: 'Microwave', icon: '📡', watts: 1000, category: 'Kitchen' },
  { id: 'heater', name: 'Electric Heater', icon: '🔥', watts: 2000, category: 'HVAC' },
  { id: 'laptop', name: 'Laptop', icon: '💻', watts: 65, category: 'Electronics' },
  { id: 'water-heater', name: 'Water Heater', icon: '🚿', watts: 3000, category: 'HVAC' },
  { id: 'dishwasher', name: 'Dishwasher', icon: '🍽️', watts: 1800, category: 'Kitchen' },
]

const VOLTAGE = 230
const CIRCUIT_MAX_AMPS = 15
const SCALE = 8

function uid() { return Math.random().toString(36).slice(2, 8) }

// ═══════════════════════════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════════════════════════
export default function App() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [placed, setPlaced] = useState<PlacedAppliance[]>([])
  const [costRate, setCostRate] = useState(0.12)
  const [aiText, setAiText] = useState('')
  const [aiStreaming, setAiStreaming] = useState(false)
  const [aiStatus, setAiStatus] = useState('Ready')
  const [showRoomModal, setShowRoomModal] = useState(false)
  const [roomName, setRoomName] = useState('')
  const [roomW, setRoomW] = useState(14)
  const [roomH, setRoomH] = useState(12)
  const [popover, setPopover] = useState<{ appId: string; x: number; y: number } | null>(null)
  const [dragType, setDragType] = useState<string | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const aiOutputRef = useRef<HTMLDivElement>(null)
  const wireSvgRef = useRef<SVGSVGElement>(null)

  // ── Init default room ──
  useEffect(() => {
    if (rooms.length === 0) {
      setRooms([{ id: 'r-' + uid(), name: 'Living Room', width: 16, height: 12, x: 60, y: 60 }])
    }
  }, [])

  // ── Dashboard computations ──
  const onApps = placed.filter(a => a.isOn)
  const totalWatts = onApps.reduce((s, a) => s + a.watts, 0)
  const totalAmps = totalWatts / VOLTAGE
  const monthlyKwh = placed.reduce((s, a) => s + (a.isOn ? (a.watts * a.hoursPerDay * 30) / 1000 : 0), 0)
  const monthlyCost = monthlyKwh * costRate
  const loadPct = Math.min((totalAmps / CIRCUIT_MAX_AMPS) * 100, 100)
  const isOverload = totalAmps > CIRCUIT_MAX_AMPS

  // Circuit by category
  const circuits: Record<string, { watts: number; count: number }> = {}
  onApps.forEach(a => {
    if (!circuits[a.category]) circuits[a.category] = { watts: 0, count: 0 }
    circuits[a.category].watts += a.watts
    circuits[a.category].count++
  })

  // ── Wiring SVG ──
  const drawWires = useCallback(() => {
    const svg = wireSvgSvgRef.current
    const wrap = canvasWrapRef.current
    if (!svg || !wrap) return
    const wRect = wrap.getBoundingClientRect()
    const bx = wRect.width - 90
    const by = wRect.height / 2

    let paths = ''
    placed.filter(a => a.isOn).forEach(a => {
      const ax = a.x + 22
      const ay = a.y + 22
      const mx = (ax + bx) / 2
      const color = a.watts >= 2000 ? '#ff4444' : a.watts >= 1000 ? '#ffaa00' : '#00d4ff'
      paths += `<path d="M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}" fill="none" stroke="${color}" stroke-width="2" opacity=".6"><animate attributeName="stroke-dasharray" values="0,1000;1000,0" dur="1.2s" fill="freeze"/></path>`
      paths += `<circle cx="${ax}" cy="${ay}" r="3" fill="${color}"><animate attributeName="opacity" values=".8;.3;.8" dur="2s" repeatCount="indefinite"/></circle>`
    })
    svg.innerHTML = paths
  }, [placed])

  const wireSvgSvgRef = useRef<SVGSVGElement>(null)
  const canvasWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => { drawWires() }, [placed, drawWires])
  useEffect(() => { window.addEventListener('resize', drawWires); return () => window.removeEventListener('resize', drawWires) }, [drawWires])

  // ── Room management ──
  const addRoom = () => {
    const name = roomName.trim() || `Room ${rooms.length + 1}`
    setRooms(rs => [...rs, { id: 'r-' + uid(), name, width: roomW, height: roomH, x: 60 + rs.length * 30, y: 60 + rs.length * 20 }])
    setShowRoomModal(false)
    setRoomName('')
  }
  const deleteRoom = (id: string) => {
    setRooms(rs => rs.filter(r => r.id !== id))
    setPlaced(ps => ps.filter(a => a.roomId !== id))
  }

  // ── Appliance placement ──
  const placeAt = (type: string, x: number, y: number) => {
    const def = APPLIANCE_DEFS.find(a => a.id === type)
    if (!def) return
    let roomId: string | null = null
    let roomName = ''
    for (const r of rooms) {
      if (x >= r.x - 10 && x <= r.x + r.width * SCALE + 10 && y >= r.y - 10 && y <= r.y + r.height * SCALE + 10) {
        roomId = r.id; roomName = r.name
        x = Math.max(r.x + 4, Math.min(x, r.x + r.width * SCALE - 48))
        y = Math.max(r.y + 4, Math.min(y, r.y + r.height * SCALE - 48))
        break
      }
    }
    setPlaced(ps => [...ps, { id: 'a-' + uid(), type: def.id, name: def.name, icon: def.icon, watts: def.watts, category: def.category, isOn: true, hoursPerDay: 4, x, y, roomId, roomName }])
  }

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const type = e.dataTransfer.getData('type') || dragType
    if (!type) return
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    placeAt(type, e.clientX - rect.left - 22, e.clientY - rect.top - 22)
    setDragType(null)
  }

  const handleApplianceDragEnd = (id: string, e: React.DragEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    let nx = e.clientX - rect.left - 22
    let ny = e.clientY - rect.top - 22
    let newRoomId: string | null = null
    let newRoomName = ''
    for (const r of rooms) {
      if (nx >= r.x - 10 && nx <= r.x + r.width * SCALE + 10 && ny >= r.y - 10 && ny <= r.y + r.height * SCALE + 10) {
        newRoomId = r.id; newRoomName = r.name
        nx = Math.max(r.x + 4, Math.min(nx, r.x + r.width * SCALE - 48))
        ny = Math.max(r.y + 4, Math.min(ny, r.y + r.height * SCALE - 48))
        break
      }
    }
    setPlaced(ps => ps.map(a => a.id === id ? { ...a, x: nx, y: ny, roomId: newRoomId, roomName: newRoomName } : a))
  }

  // ── Popover ──
  const toggleAppliance = (id: string) => {
    setPlaced(ps => ps.map(a => a.id === id ? { ...a, isOn: !a.isOn } : a))
  }
  const setHours = (id: string, h: number) => {
    setPlaced(ps => ps.map(a => a.id === id ? { ...a, hoursPerDay: Math.max(0, Math.min(24, h)) } : a))
  }
  const deleteAppliance = (id: string) => {
    setPlaced(ps => ps.filter(a => a.id !== id))
    setPopover(null)
  }

  // ── AI Analysis ──
  const analyzeHome = async () => {
    if (aiStreaming) return
    setAiStreaming(true)
    setAiStatus('Analyzing...')
    setAiText('')
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliances: placed, rooms, costPerKwh: costRate })
      })
      const reader = res.body?.getReader()
      if (!reader) return
      const decoder = new TextDecoder()
      let buf = ''
      let text = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() || ''
        for (const line of lines) {
          const t = line.trim()
          if (!t.startsWith('data: ') || t === 'data: [DONE]') continue
          try {
            const d = JSON.parse(t.substring(6))
            if (d.text) { text += d.text; setAiText(text) }
            if (d.error) { text += `\n⚠️ ${d.error}`; setAiText(text) }
          } catch {}
        }
      }
      setAiStatus('Complete')
    } catch (err: any) {
      setAiText(`Error: ${err.message}`)
      setAiStatus('Error')
    }
    setAiStreaming(false)
  }

  useEffect(() => {
    if (aiOutputRef.current) aiOutputRef.current.scrollTop = aiOutputRef.current.scrollHeight
  }, [aiText])

  const fmtMd = (t: string) => t
    .replace(/### (.+)/g, '<h3 style="color:#00d4ff;font-family:Orbitron;font-size:.85rem;margin:8px 0 4px">$1</h3>')
    .replace(/## (.+)/g, '<h2 style="color:#00d4ff;font-family:Orbitron;font-size:.9rem;margin:10px 0 6px">$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#ffaa00">$1</strong>')
    .replace(/\n/g, '<br/>')

  const loadClass = loadPct > 80 ? 'danger' : loadPct > 50 ? 'warn' : 'ok'

  // ── Palette grouped ──
  const cats: Record<string, ApplianceDef[]> = {}
  APPLIANCE_DEFS.forEach(a => { if (!cats[a.category]) cats[a.category] = []; cats[a.category].push(a) })

  return (
    <div className="app-container">
      {/* ═══ TOP BAR ═══ */}
      <div className="topbar">
        <div className="logo">⚡ Home<span style={{ color: '#00d4ff', fontStyle: 'normal' }}>Wire</span> <span className="logo-badge">AI</span></div>
        <div className="topbar-actions">
          <button className="btn btn-outline btn-sm" onClick={() => setShowRoomModal(true)}>+ Add Room</button>
          <button className="btn btn-outline btn-sm" onClick={() => { setRooms([]); setPlaced([]); setPopover(null); }}>🗑 Clear</button>
          <button className="btn btn-cyan" onClick={analyzeHome} disabled={aiStreaming}>🤖 Analyze My Home</button>
        </div>
      </div>

      {/* ═══ LEFT PALETTE ═══ */}
      <div className="palette">
        <div className="palette-title">⚡ Appliances</div>
        {Object.entries(cats).map(([cat, items]) => (
          <div key={cat}>
            <div style={{ fontSize: '.6rem', color: '#4a5a78', margin: '8px 0 4px', letterSpacing: '1px', textTransform: 'uppercase' }}>{cat}</div>
            {items.map(a => (
              <div key={a.id} className="appliance-item" draggable onDragStart={(e) => { e.dataTransfer.setData('type', a.id); setDragType(a.id); }} onClick={() => {
                const cx = rooms.length > 0 ? rooms[0].x + rooms[0].width * SCALE / 2 - 22 : 100
                const cy = rooms.length > 0 ? rooms[0].y + rooms[0].height * SCALE / 2 - 22 : 100
                placeAt(a.id, cx, cy)
              }}>
                <div className="appliance-icon">{a.icon}</div>
                <div className="appliance-info">
                  <div className="appliance-name">{a.name}</div>
                  <div className="appliance-watts">{a.watts}W · {(a.watts / VOLTAGE).toFixed(1)}A</div>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* ═══ CENTER CANVAS ═══ */}
      <div className="canvas-wrap" ref={canvasWrapRef}>
        <svg ref={wireSvgSvgRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 }} />
        <div ref={canvasRef} className="canvas-grid"
          style={{ position: 'absolute', inset: 0, cursor: 'crosshair' }}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
          onDrop={handleCanvasDrop}
          onClick={() => setPopover(null)}
        >
          {/* Rooms */}
          {rooms.map(r => (
            <React.Fragment key={r.id}>
              <div style={{
                position: 'absolute', left: r.x, top: r.y, width: r.width * SCALE, height: r.height * SCALE,
                border: '1px solid rgba(0,212,255,.2)', borderRadius: 6, background: 'rgba(0,212,255,.02)', pointerEvents: 'none'
              }} />
              <div className="room-label" style={{ left: r.x, top: r.y - 22 }}
                onDoubleClick={() => deleteRoom(r.id)}>
                {r.name}
                <span className="room-delete-btn" onClick={(e) => { e.stopPropagation(); deleteRoom(r.id); }}>×</span>
              </div>
            </React.Fragment>
          ))}

          {/* Placed Appliances */}
          {placed.map(a => (
            <div key={a.id} className={`placed-appliance ${a.isOn ? 'on' : 'off'}`}
              style={{ left: a.x, top: a.y }}
              draggable
              onDragEnd={(e) => handleApplianceDragEnd(a.id, e)}
              onClick={(e) => { e.stopPropagation(); setPopover({ appId: a.id, x: e.clientX, y: e.clientY }); }}>
              <div className={`appliance-badge ${a.isOn ? 'badge-on' : 'badge-off'}`}>
                {a.icon}
                {a.isOn && <span className="watt-tag">{a.watts}W</span>}
                {!a.isOn && <span className="watt-tag off-tag">OFF</span>}
                <span className="hours-tag">{a.hoursPerDay}h</span>
              </div>
              <div className="placed-name">{a.name}</div>
            </div>
          ))}
        </div>

        {/* Breaker Box */}
        <div className="breaker-box">
          <div className="breaker-label">⚡ MAIN</div>
          <div className={`breaker-light ${isOverload ? 'bl-danger' : loadPct > 60 ? 'bl-warn' : 'bl-ok'}`} />
          <div style={{ fontSize: '.5rem', color: '#4a5a78', textAlign: 'center', marginTop: 2 }}>230V</div>
        </div>
      </div>

      {/* ═══ RIGHT DASHBOARD ═══ */}
      <div className="dashboard">
        <div className="dash-card">
          <div className="dash-card-title">📊 Live Power</div>
          <div className="stat-row"><span className="stat-label">Total Watts</span><span className="stat-val cyan">{totalWatts.toLocaleString()} W</span></div>
          <div className="stat-row"><span className="stat-label">Total Amps</span><span className="stat-val">{totalAmps.toFixed(1)} A</span></div>
          <div className="stat-row"><span className="stat-label">Active</span><span className="stat-val">{onApps.length} / {placed.length}</span></div>
          <div className="load-bar">
            <div className={`load-fill load-${loadClass}`} style={{ width: `${Math.min(loadPct, 100)}%` }} />
          </div>
          <div className="load-labels"><span>Circuit Load</span><span>{loadPct.toFixed(0)}%</span></div>
        </div>

        <div className="dash-card">
          <div className="dash-card-title">💰 Cost Estimator</div>
          <div className="cost-row">
            <span>$/kWh:</span>
            <input type="number" value={costRate} min={0.01} max={1} step={0.01} onChange={e => setCostRate(parseFloat(e.target.value) || 0.12)} />
          </div>
          <div className="stat-row"><span className="stat-label">Monthly kWh</span><span className="stat-val">{monthlyKwh.toFixed(1)}</span></div>
          <div className="stat-row"><span className="stat-label">Monthly Cost</span><span className="stat-val amber">${monthlyCost.toFixed(2)}</span></div>
        </div>

        <div className="dash-card">
          <div className="dash-card-title">🔌 Circuit Load</div>
          {Object.keys(circuits).length === 0 && <div style={{ fontSize: '.65rem', color: '#4a5a78' }}>No active appliances</div>}
          {Object.entries(circuits).map(([cat, d]) => {
            const amps = d.watts / VOLTAGE
            const cls = amps > CIRCUIT_MAX_AMPS ? 'danger' : amps > 10 ? 'warn' : 'ok'
            return <div key={cat} className="circuit-row"><span>{cat} ({d.count})</span><span className={`circuit-amp amp-${cls}`}>{amps.toFixed(1)}A</span></div>
          })}
        </div>

        {isOverload && (
          <div className="overload-banner">⚠️ OVERLOAD: Circuit exceeds 15A! Turn off some appliances.</div>
        )}
      </div>

      {/* ═══ BOTTOM AI PANEL ═══ */}
      <div className="ai-panel">
        <div className="ai-bar">
          <span className="ai-title">🤖 AI Energy Advisor</span>
          <span className={`ai-status-pill ${aiStreaming ? 'streaming' : ''}`}>{aiStatus}</span>
        </div>
        <div className="ai-output" ref={aiOutputRef} dangerouslySetInnerHTML={{ __html: aiText ? fmtMd(aiText) + (aiStreaming ? '<span class="ai-cursor"></span>' : '') : '<span class="ai-placeholder">Click "Analyze My Home" to get personalized energy advice...</span>' }} />
      </div>

      {/* ═══ APPLIANCE POPOVER ═══ */}
      {popover && (() => {
        const app = placed.find(a => a.id === popover.appId)
        if (!app) return null
        return (
          <div className="popover" style={{ left: Math.min(popover.x, window.innerWidth - 240), top: Math.min(popover.y, window.innerHeight - 200) }}>
            <div className="popover-title">{app.icon} {app.name}</div>
            <div className="popover-row"><label>Power</label><span style={{ fontSize: '.75rem', color: '#00d4ff' }}>{app.watts}W ({(app.watts / VOLTAGE).toFixed(1)}A)</span></div>
            <div className="popover-row"><label>Status</label><div className={`toggle ${app.isOn ? 'toggle-on' : ''}`} onClick={() => toggleAppliance(app.id)} /></div>
            <div className="popover-row"><label>Hrs/Day</label><input type="number" value={app.hoursPerDay} min={0} max={24} step={0.5} onChange={e => setHours(app.id, parseFloat(e.target.value) || 0)} /></div>
            <div className="popover-actions">
              <button className="btn btn-red btn-sm" onClick={() => deleteAppliance(app.id)}>🗑 Delete</button>
              <button className="btn btn-outline btn-sm" onClick={() => setPopover(null)}>Close</button>
            </div>
          </div>
        )
      })()}

      {/* ═══ ROOM MODAL ═══ */}
      {showRoomModal && (
        <div className="modal-overlay open" onClick={(e) => { if (e.target === e.currentTarget) setShowRoomModal(false); }}>
          <div className="modal">
            <h3>🏠 Add New Room</h3>
            <label>Room Name</label>
            <input value={roomName} onChange={e => setRoomName(e.target.value)} placeholder="e.g., Living Room" />
            <label>Width (ft)</label>
            <input type="number" value={roomW} min={6} max={30} onChange={e => setRoomW(parseInt(e.target.value) || 12)} />
            <label>Height (ft)</label>
            <input type="number" value={roomH} min={6} max={30} onChange={e => setRoomH(parseInt(e.target.value) || 10)} />
            <div className="modal-actions">
              <button className="btn btn-outline" onClick={() => setShowRoomModal(false)}>Cancel</button>
              <button className="btn btn-cyan" onClick={addRoom}>Add Room</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
