# CertiFlow-Skilling-Certificate-Issuance-Platform

CertiFlow is an event-driven certificate approval and issuance platform for the Pragati Skills Mission. It supports spreadsheet uploads, district and state approval workflows, quality scrutiny, PDF certificate generation, WhatsApp delivery stand-in, and public certificate verification.

## Features

- Spreadsheet batch creation and atomic CSV/XLSX validation
- Role-based dashboards for training centres, district officers, quality teams, and state offices
- Two-officer district approval quorum
- Quality review for batches with 50 or more candidates
- Resubmission workflow for returned batches
- 48-hour SLA breach tracking
- PDF generation and signed candidate download links
- Public certificate verification without an account
- PostgreSQL, Redis, Express, React, and Vite support
- Docker Compose deployment for PostgreSQL, Redis, the app, and the background worker

## Technology Stack

- **Frontend:** React 19, Vite 8, TypeScript
- **Backend:** Node.js, Express
- **Database:** PostgreSQL or embedded PGlite for local development
- **Cache and event bus:** Redis or an in-process Redis-compatible implementation
- **ORM:** Drizzle ORM
- **PDFs:** PDFKit and QR Code
- **Authentication:** bcrypt and JWT cookies
- **Tests:** Node test runner, Supertest, and Chai

## Prerequisites

Choose one setup method:

- Node.js 20 or 22 and npm
- Docker Desktop for the containerized setup

## Clone the Repository

```bash
git clone https://github.com/jelsingearun/certiflow---pragati-skills-mission.git
cd certiflow---pragati-skills-mission
```

## Local Development

### 1. Configure environment variables

Copy the example environment file:

```bash
cp .env.example .env
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

The local development defaults use embedded PGlite and an in-process cache, so `DATABASE_URL` and `REDIS_URL` may be omitted.

Set strong values for `JWT_SECRET` and `CERT_SIGNING_SECRET` before deploying outside local development.

### 2. Install dependencies

```bash
npm install
```

### 3. Start the application

```bash
npm run dev
```

Open <http://localhost:3000>.

## Docker Development

To run PostgreSQL, Redis, the application, and a dedicated worker:

```bash
cp .env.example .env
docker compose up --build
```

The application is available at <http://localhost:3000>.

## Demo Accounts

The development seed creates these accounts. The password for every account is `demo1234`.

| Email | Role |
| --- | --- |
| `anika@certiflow.in` | Training Centre |
| `dev@certiflow.in` | District Officer |
| `meera@certiflow.in` | District Officer |
| `kabir@certiflow.in` | District Officer |
| `neha@certiflow.in` | Quality Team |
| `farah@certiflow.in` | State Office |

## Application Routes

| Route | Purpose | Main role |
| --- | --- | --- |
| `/login` | Login and demo account switcher | All internal users |
| `/batches` | Training centre batch dashboard | Training Centre |
| `/batches/new` | Create a batch | Training Centre |
| `/batches/:id/upload` | Upload candidates | Training Centre |
| `/batches/:id` | Batch detail and progress | Training Centre |
| `/batches/:id/resubmit` | Correct and resubmit a returned batch | Training Centre |
| `/district/queue` | District review queue | District Officers |
| `/district/batches/:id` | District batch review | District Officers |
| `/quality/queue` | Quality review queue | Quality Team |
| `/quality/batches/:id` | Quality batch review | Quality Team |
| `/state/dashboard` | State-level dashboard | State Office |
| `/state/batches/:id` | Final batch approval | State Office |
| `/state/certificates` | Certificate management | State Office |
| `/state/certificates/:id/cancel` | Cancel a certificate | State Office |
| `/certificates/:certNumber/download` | Download a certificate through a signed link | Candidate |
| `/verify` | Public certificate verification | Public |
| `/whatsapp` | WhatsApp stand-in inbox | Demo reviewer |

## Database Commands

```bash
npm run db:generate
npm run db:migrate
```

Use `db:generate` to generate Drizzle migration files and `db:migrate` to apply migrations and seed development data.

## Testing

Run the complete test suite:

```bash
npm test
```

Run the TypeScript check:

```bash
npm run lint
```

Build the frontend:

```bash
npm run build
```

## Environment Variables

See [.env.example](.env.example) for the complete development template.

Important variables include:

- `APP_URL` — public application URL
- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string
- `JWT_SECRET` — HS256 JWT signing secret
- `CERT_SIGNING_SECRET` — candidate download-link signing secret
- `LARGE_BATCH_THRESHOLD` — batch size that requires quality review
- `OVERDUE_THRESHOLD_HOURS` — SLA breach threshold

## Documentation

- [Setup guide](SETUP.md)
- [Deployment plan](DEPLOYMENT.md)
- [Docker Compose configuration](docker-compose.yml)

## Security

Do not commit `.env`, database volumes, generated certificates, secrets, or credentials. Production deployments should use secret-manager or platform environment-variable storage and strong, unique signing keys.
