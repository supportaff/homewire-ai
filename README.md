# HomeWire AI

Home electrical wiring simulator with AI energy advisor. Built for India with EB integration.

**Live:** http://34.47.194.169:3001/

## Features

- **Wiring Simulator** — Blueprint-style circuit designer
- **Multiple Meters** — Support for apartments, shop+home setups
- **Phase Selection** — Single-phase (230V) and Three-phase (415V) per meter
- **Tariff Types** — Domestic and Commercial rates
- **EB Service Number** — Lookup with bill fetch (simulated)
- **7 Indian DISCOMs** — TANGEDCO, BESCOM, MSEDCO, Delhi DISCOM, TSSPDCL, KSEB, Custom
- **Slab-based Billing** — Accurate Indian EB slab calculations
- **AI Energy Advisor** — BEE star ratings, solar subsidies, net metering, slab optimization
- **12 Appliances** — LED, Fan, AC, Fridge, TV, Washer, Microwave, Heater, Laptop, Water Heater, Dishwasher, Incandescent

## Tech Stack

- Frontend: Self-contained HTML (all CSS+JS inline)
- Backend: Node.js + Express
- AI: OpenRouter API

## Run Locally

    npm install && node server.js

Server runs on http://localhost:3001

## Environment Variables

- `OPENROUTER_API_KEY` — OpenRouter API key for AI advisor
- `PORT` — Server port (default: 3001)

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/health | Health check |
| POST | /api/ai/analyze | AI energy analysis (requires OPENROUTER_API_KEY) |

## Billing Features

- Slab-based rates per state DISCOM
- Demand charges for commercial connections
- Fixed charges, meter rent, electricity duty (5%)
- Monthly bill estimation with breakdown
