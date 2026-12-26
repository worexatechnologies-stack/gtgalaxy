# GT Galaxy

GT Galaxy is a poker club operations app with a Next.js frontend, NestJS API, PostgreSQL database, and Redis-backed optional queue/cache services.

## Local development with Docker

1. Copy `.env.example` to `.env` and `backend/.env.example` to `backend/.env`.
2. Use a matching random `AUTH_SECRET` in both files. Set a private admin password in `backend/.env`.
3. Start the app with `docker compose up --build`.
4. Open `http://localhost:3000`. The health endpoint is `http://localhost:3000/api/health`.

The database uses a persistent Docker volume. The local demo OTP is `123456`; it must not be used in production. See [DEPLOY.md](DEPLOY.md) to deploy on `gtgalaxy.live`.

## Local development without Docker

1. Install PostgreSQL and create a database named `poker_club`.
2. Copy `backend/.env.example` to `backend/.env` and configure `DATABASE_URL`, `AUTH_SECRET`, and admin credentials.
3. From `backend/`, run `npm ci`, `npm run db:generate`, and `npm run db:deploy`.
4. Start the API with `npm run start:dev` from `backend/`.
5. Copy `.env.example` to `.env.local` in the repository root. Set the matching `AUTH_SECRET` and `BACKEND_URL=http://127.0.0.1:4001`.
6. From the root, run `npm ci` and `npm run dev`.

## Project layout

- `src/`: Next.js App Router frontend.
- `backend/`: NestJS API, Prisma schema, and database migrations.
- `docker-compose.yml`: PostgreSQL, Redis, API, and frontend services.
- `DEPLOY.md`: production DNS, TLS, secrets, startup, and backup instructions.
