# Setup Guide – CertiFlow

## Prerequisites
- **Node.js** ≥ 20 (20‑22 works).  
- **Docker Desktop** (optional, for the multi‑container stack).
- **Git** to clone the repository.

## 1️⃣ Clone the repository
```bash
git clone <repo‑url>
cd certiflow-—-pragati-skills-mission
```
*(Replace `<repo‑url>` with the public GitHub URL you will publish.)*

## 2️⃣ Prepare the environment
```bash
# Copy the example env file – adjust only if you want custom secrets
cp .env.example .env
```
The default `.env` contains sensible development defaults:
- `APP_URL=http://localhost:3000`
- No `DATABASE_URL` or `REDIS_URL` → the app falls back to the in‑process **PGlite** DB and an in‑memory Redis‑compatible cache.  
- Demo JWT secret – you can replace it for production.

## 3️⃣ Install dependencies & run migrations
```bash
npm install            # installs both prod & dev deps
npm run db:migrate      # creates tables and seeds demo users
```
The migration script also creates demo accounts (`demo1234` password) that appear on the login page.

## 4️⃣ Run the stack locally (choose ONE)
### Option A – Plain Node.js (fastest for development)
```bash
npm run dev            # starts Express + Vite + background worker
```
Open <http://localhost:3000> in a browser – the UI connects to the API and you can log in with any demo persona.

### Option B – Full Docker‑Compose (real Postgres + Redis)
```bash
docker compose up --build   # brings up postgres, redis, api, and worker
```
The API will be reachable at <http://localhost:3000>.  The worker container runs `npm run worker` automatically.

## 5️⃣ Verify the installation
```bash
npm test               # runs the full test suite (including the new cancel test)
```
All tests should pass (`0` failures) and coverage stays ≥ 95 %.

## 6️⃣ Demo data & accounts
- Visit <http://localhost:3000/api/auth/demo‑personas> to see the JSON list of pre‑seeded users.
- Use any email from the list (`anika@certiflow.in`, `dev@certiflow.in`, …) with password **`demo1234`** to log in.
- After logging in you can create a batch, upload a CSV, and walk through the full workflow.

## 7️⃣ Common troubleshooting
- **Port conflict** – ensure nothing else is listening on `3000`, `5432`, or `6379`.
- **Docker errors** – run `docker compose down -v` to clean volumes and start fresh.
- **Missing DB schema** – re‑run `npm run db:migrate`.

---
Now a teammate can clone, set up, and start the system with a single `npm run dev` or `docker compose up` command, and the test suite will confirm everything works.
