// homewire-ai/server.js — Plain Node.js, no TypeScript
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3001;
const API_BASE = process.env.API_BASE || 'https://openrouter.ai/api/v1';
const API_KEY = process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'anthropic/claude-sonnet-4';

// EB Rate Database
const EB_RATES = {
  'Tamil Nadu (TANGEDCO)': { domestic: [[0,50,0],[51,100,0],[101,200,2.5],[201,400,4.5],[401,500,6],[501,600,8],[601,800,9],[801,1000,10]], commercial: [[0,100,6],[101,200,7.5],[201,500,8.5],[501,1000,9.5],[1001,99999,10]], demand: 200 },
  'Karnataka (BESCOM)': { domestic: [[0,50,0],[51,100,2.9],[101,200,4.85],[201,300,6.65],[301,400,7.35],[401,500,7.9],[501,99999,8.45]], commercial: [[0,100,6.2],[101,200,7.2],[201,500,8.5],[501,99999,9.5]], demand: 250 },
  'Maharashtra (MSEDCO)': { domestic: [[0,100,4.4],[101,300,9.5],[301,500,12.15],[501,1000,14.55],[1001,99999,17.15]], commercial: [[0,100,7],[101,200,9.5],[201,500,11.5],[501,99999,13]], demand: 300 },
  'Delhi (DISCOM)': { domestic: [[0,200,0],[201,400,6.5],[401,800,8.5],[801,1200,9.5],[1201,99999,10.5]], commercial: [[0,200,8],[201,500,10],[501,1000,12],[1001,99999,14]], demand: 210 },
  'Telangana (TSSPDCL)': { domestic: [[0,50,0],[51,100,2.65],[101,200,4.6],[201,400,6.6],[401,600,7.75],[601,800,8.8],[801,99999,9.35]], commercial: [[0,100,7],[101,200,8.5],[201,500,10],[501,99999,11.5]], demand: 220 },
  'Kerala (KSEB)': { domestic: [[0,50,0],[51,100,3.25],[101,150,4.05],[151,200,5.1],[201,250,6.95],[251,300,8.2],[301,350,7.5],[351,400,7.6],[401,500,7.9],[501,99999,9.5]], commercial: [[0,100,6.5],[101,200,7.5],[201,500,9],[501,99999,10.5]], demand: 180 },
  'Custom': { domestic: [[0,99999,8]], commercial: [[0,99999,10]], demand: 0 },
};

// Health
app.get('/api/health', (req, res) => res.json({ status: 'ok', model: MODEL, api: !!API_KEY, states: Object.keys(EB_RATES).length }));

// EB Lookup
app.post('/api/eb-lookup', (req, res) => {
  const { serviceNumber, state, consumerType } = req.body;
  if (!serviceNumber || serviceNumber.length < 6) return res.status(400).json({ error: 'Invalid service number' });
  const rate = EB_RATES[state] || EB_RATES['Custom'];
  const tariff = consumerType === 'commercial' ? rate.commercial : rate.domestic;
  let seed = 0; for (let i = 0; i < serviceNumber.length; i++) seed += serviceNumber.charCodeAt(i);
  const baseUnits = 150 + (seed % 600);
  const connectedLoad = 1.5 + (seed % 8) * 0.5;
  let remaining = baseUnits, cost = 0;
  for (const [from, to, price] of tariff) { const u = Math.min(remaining, to - from + 1); if (u <= 0) break; cost += u * price; remaining -= u; }
  const fixed = consumerType === 'commercial' ? 150 : 50;
  const meterRent = 10;
  const tax = cost * 0.05;
  const dCharge = consumerType === 'commercial' ? (rate.demand || 0) * connectedLoad : 0;
  const total = Math.round(cost + fixed + meterRent + tax + dCharge);
  res.json({ success: true, serviceNumber, state, consumerType, connectedLoad: connectedLoad.toFixed(1) + ' kW', lastBillUnits: baseUnits, lastBillAmount: total, breakdown: { energyCharges: Math.round(cost), fixedCharge: fixed, meterRent, tax: Math.round(tax), demandCharge: Math.round(dCharge), total }, note: 'Simulated. Real integration needs DISCOM API.' });
});

// AI
app.post('/api/analyze', async (req, res) => {
  const { meters, rooms, costPerKwh } = req.body;
  if (!API_KEY) { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ error: 'Set OPENROUTER_API_KEY' })}\n\n`); res.write('data: [DONE]\n\n'); res.end(); return; }
  let prompt = 'Analyze this Indian electrical setup.\n\n';
  meters.forEach(m => {
    const on = m.appliances.filter(a => a.isOn);
    const tw = on.reduce((s, a) => s + a.watts, 0);
    const mk = m.appliances.reduce((s, a) => s + (a.isOn ? a.watts * a.hours * 30 / 1000 : 0), 0);
    prompt += `Meter: ${m.name} | ${m.phase} | ${m.type} | ${m.state}\nLoad: ${tw}W, ${(tw / (m.phase === '3ph' ? 415 : 230)).toFixed(1)}A, ${mk.toFixed(0)} kWh/mo\nAppliances: ${m.appliances.map(a => `${a.name} ${a.watts}W ${a.isOn ? 'ON' : 'OFF'} ${a.hours}h/day`).join('; ')}\n\n`;
  });
  if (meters[0] && meters[0].lastBill) prompt += `Last bill: ₹${meters[0].lastBill}\n`;
  prompt += 'Give: 1) Energy Score 2) Overload Risks 3) Tariff Optimization 4) Phase advice 5) ₹ savings 6) Est ₹/mo savings.';
  try {
    const resp = await fetch(`${API_BASE}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}`, 'HTTP-Referer': 'http://34.47.194.169:3001' }, body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: prompt }], max_tokens: 800, stream: true }) });
    res.writeHead(resp.ok ? 200 : 502, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    if (!resp.ok) { const t = await resp.text(); res.write(`data: ${JSON.stringify({ error: 'API ' + resp.status })}\n\n`); res.write('data: [DONE]\n\n'); res.end(); return; }
    const reader = resp.body.getReader(); const decoder = new TextDecoder(); let buf = '';
    while (true) { const { done, value } = await reader.read(); if (done) break; buf += decoder.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || ''; for (const line of lines) { const t = line.trim(); if (!t.startsWith('data: ') || t === 'data: [DONE]') continue; try { const d = JSON.parse(t.substring(6)); const txt = d.choices?.[0]?.delta?.content; if (txt) res.write(`data: ${JSON.stringify({ text: txt })}\n\n`); } catch {} } }
    res.write('data: [DONE]\n\n'); res.end();
  } catch (e) { try { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.write('data: [DONE]\n\n'); res.end(); } catch {} }
});

// Serve frontend
app.use(express.static(__dirname));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ HomeWire AI India EB on :${PORT} | API: ${API_KEY ? 'OK' : 'SET OPENROUTER_API_KEY'}`);
});
