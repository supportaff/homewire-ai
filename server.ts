// homewire-ai/server.ts — Indian EB Edition
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3001;
const API_BASE = process.env.API_BASE || 'https://openrouter.ai/api/v1';
const API_KEY = process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'anthropic/claude-sonnet-4';

// ── Indian EB Rate Database (2024-25 approx) ───────────────────────
// Slab rates in ₹/unit for domestic/commercial
const EB_RATES: Record<string, { domestic: number[][]; commercial: number[][]; demandCharge?: number }> = {
  'Tamil Nadu (TANGEDCO/TNERC)': {
    domestic: [[0,50,0],[51,100,0],[101,200,2.5],[201,400,4.5],[401,500,6],[501,600,8],[601,800,9],[801,1000,10]],
    commercial: [[0,100,6],[101,200,7.5],[201,500,8.5],[501,1000,9.5],[1001,99999,10]],
    demandCharge: 200, // ₹/kW/month
  },
  'Karnataka (BESCOM/KERC)': {
    domestic: [[0,50,0],[51,100,2.9],[101,200,4.85],[201,300,6.65],[301,400,7.35],[401,500,7.9],[501,99999,8.45]],
    commercial: [[0,100,6.2],[101,200,7.2],[201,500,8.5],[501,99999,9.5]],
    demandCharge: 250,
  },
  'Maharashtra (MSEDCO/MERC)': {
    domestic: [[0,100,4.4],[101,300,9.5],[301,500,12.15],[501,1000,14.55],[1001,99999,17.15]],
    commercial: [[0,100,7],[101,200,9.5],[201,500,11.5],[501,99999,13]],
    demandCharge: 300,
  },
  'Delhi (DISCOM/DERC)': {
    domestic: [[0,200,0],[201,400,6.5],[401,800,8.5],[801,1200,9.5],[1201,99999,10.5]],
    commercial: [[0,200,8],[201,500,10],[501,1000,12],[1001,99999,14]],
    demandCharge: 210,
  },
  'Telangana (TSSPDCL/TSERC)': {
    domestic: [[0,50,0],[51,100,2.65],[101,200,4.6],[201,400,6.6],[401,600,7.75],[601,800,8.8],[801,99999,9.35]],
    commercial: [[0,100,7],[101,200,8.5],[201,500,10],[501,99999,11.5]],
    demandCharge: 220,
  },
  'Kerala (KSEB)': {
    domestic: [[0,50,0],[51,100,3.25],[101,150,4.05],[151,200,5.1],[201,250,6.95],[251,300,8.2],[301,350,7.5],[351,400,7.6],[401,500,7.9],[501,99999,9.5]],
    commercial: [[0,100,6.5],[101,200,7.5],[201,500,9],[501,99999,10.5]],
    demandCharge: 180,
  },
  'Custom / Manual Entry': {
    domestic: [[0,99999,8]],
    commercial: [[0,99999,10]],
    demandCharge: 0,
  },
};

// ── EB Service Number Lookup (simulated — real APIs need state-level integration) ─────────
app.post('/api/eb-lookup', (req, res) => {
  const { serviceNumber, state, consumerType } = req.body;
  
  if (!serviceNumber || serviceNumber.length < 6) {
    return res.status(400).json({ error: 'Invalid service number. Must be at least 6 digits.' });
  }

  // Simulate EB lookup — in production, integrate with state DISCOM APIs:
  // TANGEDCO: https://www.tnebnet.org (UPI/RAPDRP portal)
  // BESCOM: https://www.bescom.co.in
  // etc.
  const seed = serviceNumber.split('').reduce((a: number, c: string) => a + c.charCodeAt(0), 0);
  const baseConsumption = 150 + (seed % 600); // 150-750 units/month
  const connectedLoad = 1.5 + (seed % 8) * 0.5; // 1.5-5.5 kW
  
  const rate = EB_RATES[state] || EB_RATES['Custom / Manual Entry'];
  const tariff = consumerType === 'commercial' ? rate.commercial : rate.domestic;
  
  // Calculate bill from slabs
  let remaining = baseConsumption;
  let totalCost = 0;
  for (const [from, to, price] of tariff) {
    const units = Math.min(remaining, to - from + 1);
    if (units <= 0) break;
    totalCost += units * price;
    remaining -= units;
    if (remaining <= 0) break;
  }
  
  // Add fixed charges, meter rent, taxes
  const fixedCharge = consumerType === 'commercial' ? 150 : 50;
  const meterRent = 10;
  const tax = totalCost * 0.05; // 5% electricity duty
  const demandCharge = consumerType === 'commercial' && rate.demandCharge ? rate.demandCharge * connectedLoad : 0;

  res.json({
    success: true,
    serviceNumber,
    state,
    consumerType,
    connectedLoad: connectedLoad.toFixed(1) + ' kW',
    lastBillUnits: baseConsumption,
    lastBillAmount: Math.round(totalCost + fixedCharge + meterRent + tax + demandCharge),
    avgMonthlyUnits: baseConsumption,
    tariffSlabs: tariff,
    fixedCharge,
    meterRent,
    electricityDuty: Math.round(tax),
    demandCharge: consumerType === 'commercial' && rate.demandCharge ? rate.demandCharge * connectedLoad : 0,
    breakdown: {
      energyCharges: Math.round(totalCost),
      fixedCharge,
      meterRent,
      tax: Math.round(tax),
      demandCharge: Math.round(consumerType === 'commercial' && rate.demandCharge ? rate.demandCharge * connectedLoad : 0),
      total: Math.round(totalCost + fixedCharge + meterRent + tax + (consumerType === 'commercial' && rate.demandCharge ? rate.demandCharge * connectedLoad : 0)),
    },
    note: `Simulated data for ${serviceNumber}. Real integration requires DISCOM-specific API access.`,
  });
});

// ── Health check ────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', model: MODEL, apiConfigured: !!API_KEY, supportedStates: Object.keys(EB_RATES).length });
});

// ── Get EB rates for a state ────────────────────────────────────────
app.get('/api/rates/:state', (req, res) => {
  const state = decodeURIComponent(req.params.state);
  const rates = EB_RATES[state];
  if (!rates) return res.status(404).json({ error: 'State not found', available: Object.keys(EB_RATES) });
  res.json({ state, ...rates });
});

// ── AI Streaming ────────────────────────────────────────────────────
app.post('/api/analyze', async (req, res) => {
  const { meters, rooms, costPerKwh } = req.body;

  if (!API_KEY) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.write(`data: ${JSON.stringify({ error: 'Set OPENROUTER_API_KEY env var' })}\n\n`);
    res.write('data: [DONE]\n\n'); res.end(); return;
  }

  // Build comprehensive analysis prompt
  let metersSummary = '';
  let totalWatts = 0, totalAmps = 0, totalMonthlyKwh = 0, totalMonthlyCost = 0;
  
  meters.forEach((m: any) => {
    const phaseMult = m.phase === '3ph' ? 415 : 230;
    const onApps = m.appliances.filter((a: any) => a.isOn);
    const watts = onApps.reduce((s: number, a: any) => s + a.watts, 0);
    const amps = watts / phaseMult;
    const kwh = m.appliances.reduce((s: number, a: any) => s + (a.isOn ? a.watts * a.hours * 30 / 1000 : 0), 0);
    
    metersSummary += `\n### Meter: ${m.name} (${m.phase === '3ph' ? '3-Phase 415V' : 'Single-Phase 230V'})\n`;
    metersSummary += `- Type: ${m.type === 'commercial' ? 'Commercial' : 'Domestic'}\n`;
    metersSummary += `- State: ${m.state} | Service#: ${m.serviceNumber || 'N/A'}\n`;
    metersSummary += `- Connected Load: ${watts}W / ${amps.toFixed(1)}A\n`;
    metersSummary += `- Monthly Usage: ${kwh.toFixed(1)} kWh\n`;
    if (m.lastBillAmount) {
      metersSummary += `- Last Bill: ₹${m.lastBillAmount} (${m.lastBillUnits} units)\n`;
    }
    metersSummary += `- Appliances: ${m.appliances.map((a: any) => `${a.icon}${a.name} ${a.isOn ? 'ON' : 'OFF'} ${a.watts}W`).join('; ')}\n`;
    
    totalWatts += watts;
    totalAmps += amps;
    totalMonthlyKwh += kwh;
  });
  
  totalMonthlyCost = totalMonthlyKwh * (costPerKwh || 0.12);

  const prompt = `You are an expert electrical engineer specializing in Indian electricity systems (EB/DISCOM). Analyze this home/comprehensive setup.

## Property Overview
Total Meters: ${meters.length}
Total Connected Load: ${totalWatts}W
Total Estimated Consumption: ${totalMonthlyKWh.toFixed(1)} kWh/month
Estimated Cost: ₹${totalMonthlyCost.toFixed(2)}/month

${metersSummary}

## Rooms: ${rooms.length}
${rooms.map((r: any) => `- ${r.name} (${r.width}'×${r.height}')`).join('\n')}

Provide detailed analysis:
1. **⚡ Load Assessment** — Per-meter safety check, any overload risks
2. **💰 Billing Analysis** — Compare estimated vs actual bills if available, identify discrepancies
3. **🏷️ Tariff Optimization** — Suggest if domestic→commercial or vice versa makes sense, optimal slab usage
4. **⚙️ Phase Advice** — Is single phase sufficient or need 3-phase upgrade?
5. **🔌 Conservation Tips** — India-specific tips (star-rated appliances, inverter AC, solar ROI)
6. **📊 Savings Estimate** — ₹/month savings potential with your recommendations

Format in markdown with **bold** headers. Be specific with Indian context (BEE star ratings, MNRE solar subsidies, net metering).`;

  try {
    const resp = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}`, 'HTTP-Referer': 'http://34.47.194.169:3001', 'X-Title': 'HomeWire AI' },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: prompt }], max_tokens: 900, stream: true }),
    });
    res.writeHead(resp.ok ? 200 : 502, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    if (!resp.ok) { const t = await resp.text(); res.write(`data: ${JSON.stringify({ error: `API ${resp.status}` })}\n\n`); res.write('data: [DONE]\n\n'); res.end(); return; }
    const reader = resp.body!.getReader(); const decoder = new TextDecoder(); let buf = '';
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim(); if (!t.startsWith('data: ') || t === 'data: [DONE]') continue;
        try { const d = JSON.parse(t.substring(6)); const txt = d.choices?.[0]?.delta?.content; if (txt) res.write(`data: ${JSON.stringify({ text: txt })}\n\n`); } catch {}
      }
    }
    res.write('data: [DONE]\n\n'); res.end();
  } catch (err: any) { try { res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`); res.write('data: [DONE]\n\n'); res.end(); } catch {} }
});

// ── Serve frontend ─────────────────────────────────────────────────
import path from 'path';
const __dirname = path.resolve();
app.use(express.static(__dirname));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ HomeWire AI (India EB Edition) on http://0.0.0.0:${PORT}`);
  console.log(`🤖 AI: ${MODEL} | API: ${API_KEY ? 'Set' : 'SET OPENROUTER_API_KEY'}`);
  console.log(`🏛 EB States: ${Object.keys(EB_RATES).length}`);
});
