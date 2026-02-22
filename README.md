# VibeCheck — AI-Powered Mental Health Support for Indian Colleges

> "Not a counselor. Not a robot. Just a friend who talks your vibe."

## Tech Stack
- **Backend:** Node.js + Express.js
- **Frontend:** React 18 + Vite + Tailwind CSS + shadcn/ui
- **Database:** MongoDB Atlas (Free M0) + Vector Search
- **AI:** Google Gemini 2.5 Flash/Pro (Free Tier)
- **Cache:** Upstash Redis (Free Tier)
- **Channel:** Telegram Bot API
- **Data Science:** Python + FastAPI + Scikit-learn
- **Hosting:** Render.com (Backend/DS) + Vercel (Frontend)

## Project Structure
```
vibecheck/
├── server/          # Node.js + Express backend
├── client/          # React admin dashboard
├── ds-service/      # Python data science microservice
├── docs/            # Documentation
└── docker-compose.yml
```

## Quick Start

### Prerequisites
- Node.js 20 LTS
- Python 3.11+
- MongoDB Atlas account (free)
- Telegram Bot Token (from @BotFather)
- Google AI Studio API Key (free)
- Upstash Redis account (free)

### 1. Install Dependencies
```bash
# Root
npm install

# Server
cd server && npm install

# Client
cd client && npm install

# DS Service
cd ds-service && pip install -r requirements.txt
```

### 2. Configure Environment
```bash
cp server/.env.example server/.env
cp ds-service/.env.example ds-service/.env
cp client/.env.example client/.env
```
Fill in your API keys and connection strings.

### 3. Run Development
```bash
# Terminal 1 - Backend
cd server && npm run dev

# Terminal 2 - Frontend
cd client && npm run dev

# Terminal 3 - Data Science
cd ds-service && uvicorn main:app --reload --port 8000
```

## Free Tier Services Used
| Service | Plan | Limit |
|---------|------|-------|
| MongoDB Atlas | M0 Free | 512MB storage |
| Google Gemini API | Free Tier | 15 RPM / 1M tokens/day |
| Upstash Redis | Free | 10K commands/day |
| Render.com | Free | 750 hrs/month |
| Vercel | Hobby | Unlimited deploys |
| Telegram Bot API | Free | Unlimited |
| Sentry | Developer | 5K errors/month |

## License
ISC
