// homewire-ai/server/server.ts
import express from 'express';
import cors from 'cors';
import path from 'path';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const API_BASE = process.env.API_BASE || 'https://openrouter.ai/api/v1';
const API_KEY = process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'anthropic/claude-sonnet-4-20250514';

// ── Health check ────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', model: MODEL, apiConfigured: !!API_KEY });
});

// ── AI Streaming Endpoint ──────────────────────────────────────────
app.post('/api/analyze', async (req, res) => {
  const { appliances, rooms, costPerKwh } = req.body;

  if (!API_KEY) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write(`data: ${JSON.stringify({ error: 'API key not set. Set OPENROUTER_API_KEY or ANTHROPIC_API_KEY env var.' })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  const totalWatts = appliances.reduce((s: number, a: any) => a.isOn ? s + a.watts : s, 0);
  const totalAmps = totalWatts / 230;
  const monthlyKwh = appliances.reduce((s: number, a: any) => s + (a.isOn ? (a.watts * a.hoursPerDay * 30) / 1000 : 0), 0);
  const monthlyCost = monthlyKwh * (costPerKwh || 0.12);
  const onAppliances = appliances.filter((a: any) => a.isOn);

  const prompt = `You are a professional electrical engineer and energy efficiency expert. Analyze this home electrical setup and provide specific, anonymous advice.

## Home Layout
Rooms: ${rooms.length}
${rooms.map((r: any) => `- ${r.name} (${r.width}'×${r.height}')`).join('\n')}

## Appliances (${onAppliances.length} ON, ${appliances.length - onAppliances.length} OFF)
${appliances.map((a: any) => `- ${a.name}: ${a.watts}W, ${a.hoursPerDay}h/day [${a.isOn ? 'ON' : 'OFF'}] (Room: ${a.roomName || 'Unplaced'})`).join('\n')}

## Current Load
- Total Active Watts: ${totalWatts}W
- Total Amps @ 230V: ${totalAmps.toFixed(1)}A
- Estimated Monthly Usage: ${monthlyKwh.toFixed(1)} kWh
- Estimated Monthly Cost: $${monthlyCost.toFixed(2)}

Provide a concise analysis:
1. **Energy Score** — Rate A+ to F with 1-sentence reason
2. **Overload Risks** — Any immediate electrical safety concerns
3. **Top 3 Savings Tips** — Specific actions with estimated $/month savings each
4. **Upgrade Suggestions** — Which appliances to replace for best ROI
5. **Estimated Monthly Savings** — If they follow your advice

Be specific. Use the actual wattage data. Format in markdown with **bold** headers.`;

  try {
    const response = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`,
        'HTTP-Referer': 'https://homewire-ai.local',
        'X-Title': 'HomeWire AI',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 800,
        stream: true,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.write(`data: ${JSON.stringify({ error: `API error: ${response.status} - ${errText.substring(0, 200)}` })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = response.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ error: 'No response body' })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const dataStr = trimmed.substring(6);
        if (dataStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(dataStr);
          const text = parsed.choices?.[0]?.delta?.content;
          if (text) {
            res.write(`data: ${JSON.stringify({ text })}\n\n`);
          }
        } catch {
          // skip malformed
        }
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err: any) {
    try {
      res.write(`data: ${JSON.stringify({ error: `Server error: ${err.message}` })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    } catch {}
  }
});

// ── Serve frontend ─────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'dist')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ HomeWire AI running on http://0.0.0.0:${PORT}`);
  console.log(`🤖 AI Model: ${MODEL}`);
  console.log(`🔑 API: ${API_KEY ? 'Configured' : 'NOT CONFIGURED - set OPENROUTER_API_KEY or ANTHROPIC_API_KEY'}`);
});
