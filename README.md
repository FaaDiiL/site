# alfarhan-site

Personal portfolio site in Swedish and English, with a contact form that saves messages to MongoDB.

| Part | Stack |
|---|---|
| [`frontend/`](frontend) | Vue 3, Vite, Tailwind CSS, vue-i18n |
| [`server/`](server) | NestJS, Mongoose |
| Tooling | pnpm workspace, Turborepo, Docker Compose |

In production, the NestJS server serves both the API (under `/api`) and the built frontend.

## Local development

You need [Docker](https://docs.docker.com/get-docker/) with Compose. No `.env` file is required.

```bash
docker compose up --build
```

| Service | Address |
|---|---|
| Frontend | http://localhost:5173 |
| API | http://localhost:3001/api |
| MongoDB | `mongodb://localhost:27017` (database `site`) |

Changes in `frontend/src`, `frontend/public` and `server/src` are picked up live. After changing dependencies, `index.html` or config files, run the command again to rebuild.

If a port is taken, override it with `FRONTEND_PORT`, `API_PORT` or `MONGO_PORT`:

```bash
API_PORT=3005 docker compose up --build
```

Stop everything (add `-v` to also delete the local database):

```bash
docker compose down
```

## Tests and checks

With the environment running:

```bash
# Server unit tests
docker compose exec server pnpm test

# Server end-to-end tests (use the local MongoDB)
docker compose exec server pnpm run test:e2e --forceExit

# Frontend type check
docker compose exec frontend pnpm run type-check
```

## Editing content

Site text lives in `frontend/src/i18n/locales/`: `sv.ts` for Swedish (the default) and `en.ts` for English. Update both to keep the languages in sync.

## MCP server

[`mcp/server.mjs`](mcp/server.mjs) lets an MCP client, such as Jarvis, read from the local site. It is read-only and needs Node 24, `pnpm install` and, for everything except `site_content`, the running Docker environment.

| Tool | What it does |
|---|---|
| `site_status` | Checks whether the site and the API respond |
| `site_content` | Reads the site text in Swedish or English |
| `contact_messages` | Lists the newest contact form messages, including names and email addresses |

Add it to the client as a local (stdio) program with the command `node` and the full path to `mcp/server.mjs` as the argument. If you changed the ports, set `SITE_FRONTEND_URL`, `SITE_API_URL` or `SITE_MONGODB_URI`.

## Environment variables

Docker Compose sets these for local development.

| Variable | Used by | Description |
|---|---|---|
| `MONGODB_URI` | server | MongoDB connection string. **Required** |
| `MONGODB_DB` | server | Database name. Default: `site` |
| `PORT` | server | Port to listen on. Default: `3000` |
| `FRONTEND_URL` | server | Origin allowed by CORS. Default: `http://localhost:5173` |
| `VITE_API_URL` | frontend | API base URL, set at build time. Default: empty (same origin) |

## Deployment

Every push to `main` builds the project and deploys it to Heroku through [GitHub Actions](.github/workflows/deploy.yml). The workflow needs a `HEROKU_API_KEY` repository secret, and the Heroku app needs `MONGODB_URI`.
