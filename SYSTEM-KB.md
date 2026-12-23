# MadData2026 (Lotus) — System Knowledge Base

Lotus is an interactive disease progression cost map. Users describe their health in plain language (text or voice), and the app builds a probabilistic graph of diseases they may develop over 5 years, weighted by real comorbidity data, with annual costs from federal healthcare datasets. Also supports insurance plan comparison.

---

## 1. Architecture Overview

```
Frontend (React/Vite :5173)
    │  axios REST calls
    ▼
Backend (FastAPI :8000)
    ├── /api/voice     — Groq Llama NLP (parse text/voice → structured conditions)
    ├── /api/simulation — disease pathway engine (comorbidity network → graph)
    ├── /api/plans     — CMS marketplace plan comparison
    └── /api/drugs     — OpenFDA drug lookups
    │
    ├── Supabase       — Google OAuth + session management
    ├── Groq API       — Llama LLM for NLP only (never for numbers)
    ├── Deepgram       — voice-to-text transcription
    └── OpenFDA        — drug info per condition (in-memory cache)
```

---

## 2. Backend Structure

```
backend/
  app/
    main.py              # FastAPI app, CORS, router registration
    config.py            # loads .env → GROQ_API_KEY, DEEPGRAM_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY
    models/
      patient.py         # PatientProfile, ScenarioRequest (Pydantic)
      graph.py           # GraphNode, GraphEdge, CarePathwayGraph (Pydantic)
    routers/
      simulation.py      # POST /pathway, POST /compare
      voice.py           # POST /parse-profile, /parse-scenario, /explain, /chat
      plans.py           # POST /compare, POST /marketplace-compare
      drugs.py           # GET drug info by condition
    services/
      voice_agent.py     # all Groq LLM calls (parse_patient_input, interpret_scenario, chat_about_health)
      openfda.py         # OpenFDA API client + in-memory cache
      supabase_client.py # Supabase auth operations
    simulation/
      engine.py          # core simulate_pathway() — comorbidity graph builder
    data/
      comorbidity_loader.py   # loads combined_adjacency_ICD.csv (16 strata)
      comorbidity_processor.py
      meps_loader.py          # lazy-loads processed/ files on first query
      meps_processor.py
      icd_processor.py
      puf_loader.py           # CMS PUF marketplace plan data
      drug_cost_processor.py
      processed/              # pre-generated files (must exist before first API call)
        comorbidity_network.json
        comorbidity_costs.json
        condition_costs.csv
        condition_summary.json
        drug_costs_by_condition.json
        icd_mapping.json
        intervention_drug_costs.json
  requirements.txt        # fastapi, uvicorn, pydantic, groq, deepgram-sdk, supabase, numpy, scipy, pandas, websockets
```

---

## 3. Data Models

### PatientProfile
```python
age: int
sex: str              # "M" or "F"
conditions: list[str] # e.g. ["pre-diabetes", "hypertension"]
insurance_type: str   # "PPO", "HMO", "HDHP"
deductible: float     # default 2000.0
coinsurance: float    # default 0.20
oop_max: float        # default 8000.0
```

### ScenarioRequest
```python
profile: PatientProfile
interventions: list[str]        # e.g. ["metformin", "lifestyle_change"]
time_horizon_years: int         # default 5
symptom_conditions: list[str]   # possible, not confirmed
unmapped_conditions: list[str]  # outside 46 known, uses LLM fallback
symptom_scores: dict[str,float] # condition → LLM relevance 0.0-1.0
```

### Graph Response
```python
CarePathwayGraph:
  nodes: list[GraphNode]         # id, label, node_type, probability, annual_cost, oop_estimate, drug_cost, year, is_llm_generated
  edges: list[GraphEdge]         # source, target, edge_type, probability, label
  total_5yr_cost: float
  total_5yr_oop: float
  total_5yr_drug_cost: float
  total_5yr_drug_oop: float

node_type values: "current" | "future" | "high_cost" | "intervention"
edge_type values: "progression" | "comorbidity" | "intervention" | "cost"
```

---

## 4. Simulation Engine (`engine.py`)

**Core function:** `simulate_pathway(profile, interventions, time_horizon_years, ...)`

### Comorbidity data source
- `combined_adjacency_ICD.csv` — unified from 96 separate files from Nature Scientific Data 2025 paper
- 16 strata: 8 age groups × 2 sexes → 1080×1080 odds-ratio matrices for ICD-10 codes
- Merged via `unifier.py` script

### OR → Probability formula
```
P = (OR × p0) / (1 - p0 + OR × p0)
```
where `p0` = US adult baseline prevalence from `CONDITION_PREVALENCE` dict (MEPS HC-233 for 9 conditions, CDC/literature for 37 others)

### Key constants
| Constant | Value | Purpose |
|----------|-------|---------|
| `_MAX_PROB` | 0.15 | cap annual transition probability at 15% |
| `_MIN_WEIGHT` | 1.5 | min OR to include direct edge (depth 1) |
| `_STRONG_WEIGHT` | 3.0 | min OR for depth-2 expansion |

### Expansion logic
- Depth 1: all edges from patient's current conditions with OR ≥ 1.5
- Depth 2: edges from depth-1 results with OR ≥ 3.0 (strong only)

### Interventions
- `INTERVENTION_EFFECTS` dict maps `(source, target)` → probability multiplier
- Examples: metformin reduces pre-diabetes→diabetes by 58%; SGLT2 inhibitor reduces diabetes→CKD by 48%

### Cost mapping
- `ENGINE_TO_MEPS_CONDITION` dict maps engine condition keys to MEPS names
- `FALLBACK_ANNUAL_COSTS` dict for conditions MEPS doesn't track (e.g., dementia $12k, dialysis $72k)

### LLM fallback
- Groq only called for conditions outside the 46 known conditions
- Never used for cost or probability values — all numbers come from data

---

## 5. API Endpoints

| Method | Path | Input | Output |
|--------|------|-------|--------|
| POST | `/api/simulation/pathway` | `ScenarioRequest` | `CarePathwayGraph` |
| POST | `/api/simulation/compare` | `PatientProfile` + `scenarios` | list of graphs |
| POST | `/api/voice/parse-profile` | text/audio | `PatientProfile` |
| POST | `/api/voice/parse-scenario` | text | interventions list |
| POST | `/api/voice/explain` | graph + question | plain-language explanation |
| POST | `/api/voice/chat` | message history | LLM response |
| POST | `/api/plans/compare` | custom plan list + graph | cost breakdown per plan |
| POST | `/api/plans/marketplace-compare` | state + graph | real CMS plan comparison |
| GET | `/api/drugs` | condition param | FDA drug info |
| GET | `/api/health` | — | `{"status": "ok"}` |

---

## 6. Frontend Structure

```
frontend/src/
  main.jsx              # React 19 app entry
  App.jsx               # root: routing, auth gate, state wiring
  App.css / index.css   # global styles
  components/
    LandingPage.jsx     # login / onboarding
    Dashboard.jsx       # main tabbed layout
    CareGraph.jsx       # Cytoscape.js radial disease graph
    NodeDetail.jsx      # tap-to-expand condition info
    CostSummary.jsx     # 5-year cost breakdown
    ComparePlans.jsx    # insurance plan comparison view
    TabBar.jsx          # tab navigation
    ChatInput.jsx       # text/voice health input
    ChatHistory.jsx     # previous messages
    MessageList.jsx     # rendered message list
    VoiceOrb.jsx        # Deepgram voice capture UI
    ErrorBoundary.jsx   # React error boundary wrapper
  hooks/
    useCarePathway.js   # graph state management
    useChatHandler.js   # message routing (text + voice → API)
    useChatStorage.js   # chat persistence
  contexts/
    AuthContext.jsx     # Supabase Google OAuth session
  services/
    api.js              # axios client → baseURL: http://localhost:8000/api
    supabase.js         # Supabase client init
  utils/
    exportChatPdf.js    # jsPDF chat export
```

### Frontend dependencies
| Package | Purpose |
|---------|---------|
| `react` 19 | UI framework |
| `vite` 7 | dev server (:5173) + build |
| `cytoscape` + `react-cytoscapejs` | interactive disease graph |
| `axios` | HTTP client to backend |
| `@supabase/supabase-js` | auth + session |
| `@deepgram/sdk` | browser voice capture |
| `jspdf` + `jspdf-autotable` | PDF export |

---

## 7. Auth Flow

- Provider: **Supabase Google OAuth only** (`signInWithOAuth({ provider: 'google' })`)
- Session restored on mount via `supabase.auth.onAuthStateChange`
- `AuthContext.jsx` wraps entire app — all components get user via context
- Backend receives Supabase token for authenticated requests
- `supabase_migration.sql` in frontend root — run once to set up DB schema

---

## 8. Environment Variables (`.env` at project root)

```
GROQ_API_KEY             # Groq API — LLM calls in voice_agent.py
DEEPGRAM_API_KEY         # Deepgram — voice transcription
SUPABASE_URL             # Supabase project URL
SUPABASE_ANON_KEY        # public anon key (used in frontend)
SUPABASE_SERVICE_ROLE_KEY # service role key (backend only)
```

Config loaded in `backend/app/config.py`:
```python
load_dotenv(Path(__file__).parent.parent.parent / ".env")  # resolves to project root .env
```

Frontend reads `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` via Vite env injection.

---

## 9. Data Sources

| Dataset | Source | Used for |
|---------|--------|---------|
| Comorbidity network | Nature Scientific Data 2025 — 45M hospital stays, 17 years, 96 files → `combined_adjacency_ICD.csv` | disease-to-disease transition probabilities |
| MEPS HC-233 | Medical Expenditure Panel Survey | healthcare costs per condition by age/sex/insurance |
| CMS PUF | CMS marketplace plan files | real insurance plan premiums + OOP structures |
| OpenFDA | FDA drug database API | drug names + info per condition |

MEPS age bucketing: `<30, 30-39, 40-49, 50-59, 60-69, 70-79, 80+`
Insurance type mapping: PPO/HMO/HDHP → "private"; Medicare/Medicaid → "public"; uninsured → "uninsured"

---

## 10. Running Locally

```bash
# Backend
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend
npm install
npm run dev   # → http://localhost:5173
```

**First startup note:** MEPS data loads lazily on first API call. If `app/data/processed/` files are missing, server will raise `FileNotFoundError`. Run the data processor scripts first if needed.

---

## 11. Known Gotchas

| Issue | Detail |
|-------|--------|
| CORS hardcoded | `main.py` allows only `http://localhost:5173` — update for production |
| MEPS lazy load | First API call after server start is slower; `processed/` dir must exist |
| Drug cache not persisted | OpenFDA in-memory cache resets on every server restart |
| LLM never does math | All costs + probabilities come from data; Groq only for NLP parsing |
| 46 condition limit | Only 46 conditions have real data; anything else gets LLM-generated fallback nodes |
| `combined_adjacency_ICD.csv` | Must not be regenerated without re-running `unifier.py` on all 96 source files |
| Backend named "CareGraph API" | `FastAPI(title="CareGraph API")` — the backend was separately named from the frontend brand "Lotus" |
