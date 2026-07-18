# Zilpelwar Vault & Photos

Family assistant for documents (Paperless-ngx) and photos/videos (Immich), with Google sign-in and Claude-powered chat.

## Stack

- Next.js 14 (App Router) — JavaScript / JSX
- NextAuth (Google OAuth)
- Anthropic Claude Haiku
- SQLite (better-sqlite3)

## Setup

```bash
cp .env.example .env
# fill in secrets
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Docker

```bash
docker compose up -d --build
```

## Env

See `.env.example` for `NEXTAUTH_*`, Google OAuth, Anthropic, Paperless, and Immich.
