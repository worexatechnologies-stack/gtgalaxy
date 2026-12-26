# GT Galaxy production deployment

This guide deploys the frontend and API as Docker containers on a Linux host, with PostgreSQL and Redis managed by Compose. Put a TLS reverse proxy such as Caddy or Nginx on the host and keep application ports private.

## 1. DNS and HTTPS

At the DNS provider for `gtgalaxy.live`, point the apex (`@`) and, if wanted, `www` records to the server's public IP. Allow inbound TCP ports 80 and 443, and configure the reverse proxy to obtain and renew a certificate for `gtgalaxy.live`.

Route traffic as follows:

- `https://gtgalaxy.live/` to `http://127.0.0.1:3000`
- `wss://gtgalaxy.live/api/events` to `http://127.0.0.1:4001/api/events` with WebSocket upgrade enabled
- `https://gtgalaxy.live/api/*` is served by the frontend, which forwards API requests to the backend

Keep proxy request size limits at least 6 MB for member KYC uploads. Do not expose ports 3000, 4001, PostgreSQL, or Redis directly to the public internet.

## 2. Configure secrets

On the server, clone the repository and create the ignored environment files:

```bash
cp .env.production.example .env
cp backend/.env.example backend/.env
```

Set every placeholder before starting the services. Use a distinct random value for `AUTH_SECRET` (at least 32 characters), a strong URL-safe `POSTGRES_PASSWORD`, and unique admin credentials. Put the same `AUTH_SECRET` in `.env` and `backend/.env`. In `backend/.env`, set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, and any production SMS, email, or OAuth credentials. Remove `DEMO_OTP_CODE` from the backend environment. Never commit either `.env` file.

The root `.env` sets `APP_ENV=production`, `COOKIE_SECURE=true`, and `FRONTEND_URL=https://gtgalaxy.live`. For Google sign-in, set the matching production callback URL in the OAuth provider and backend environment.

## 3. Start and check the deployment

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 backend frontend
curl -fsS https://gtgalaxy.live/api/health
```

The backend applies Prisma migrations and seed data during startup. The health endpoint should return HTTP 200 and report PostgreSQL connected. Redis is an optional cache/queue accelerator; the API can fall back when Redis is unavailable.

Sign in using the Super Admin credentials configured in `backend/.env`. Create any other required staff accounts, then verify login, member OTP delivery, password reset delivery, KYC upload and review, table booking, kitchen orders, and live dashboard refresh against the production services before opening the site to members.

## 4. Data durability and backups

PostgreSQL data and optimized profile uploads use persistent Docker volumes. Back up PostgreSQL off the server daily and test a restore periodically:

```bash
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "gtgalaxy-$(date +%F).sql.gz"
```

KYC documents are stored in PostgreSQL. Protect database backups as sensitive personal data and restrict access to them. Back up `poker_upload_data` as well if optimized profile photos must survive host loss.

## 5. Updates

```bash
git pull --ff-only
docker compose up -d --build
docker compose ps
```

Take and verify a database backup before applying updates that include schema migrations.
