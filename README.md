# Premium Developer Portfolio

## Personal data
Edit verified information in `server/data.js`: name, role, tagline, education, locations,
email, GitHub, LinkedIn, resume and profile photo. Projects can be managed at `/admin`;
the private editor can add, edit and delete project details, technologies, live URLs and
source URLs. “View details” opens the configured live URL.

Set both `MONGODB_URI` and an `ADMIN_PASSWORD` of at least 16 characters in `.env` to enable the editor.
Project, skill and experience defaults are inserted into MongoDB only when their
collections are first initialized, so dashboard changes (including removing all projects)
survive server restarts. Without MongoDB, the public portfolio uses the local data file
and the editor is unavailable. Contact storage also requires MongoDB.

## Local setup
Requirements: Node.js 20+.

```sh
npm install
npm install --prefix client
cp .env.example .env
npm run build
npm start
```

Open `http://localhost:5000`.
Open `http://localhost:5000/admin` to sign in and manage projects. Configure the same
environment variables in your hosting provider to use the editor after deployment.
Running `npm run seed` replaces the project, skill and experience collections with
`server/data.js` defaults.

For separate development servers:

```sh
npm run dev:server
npm run dev:client
```

The Vite development URL is `http://localhost:5173`.

## API
- `GET /api/profile`
- `GET /api/projects`
- `GET /api/skills`
- `GET /api/experience`
- `POST /api/match` with `{ "jd": "job description" }`
- `POST /api/chat` with `{ "message": "question" }`
- `POST /api/contact` with `{ "name", "email", "body" }`

## Deploy
This repository includes `render.yaml` for Render.
Set `MONGODB_URI` to a MongoDB Atlas connection string and configure a strong
`ADMIN_PASSWORD` environment secret (at least 16 characters) for `/admin`.
Build command: `npm install && npm run build`
Start command: `npm start`

For Vercel:

1. Import this repository and keep the project root directory as `.`.
2. Select the Other framework preset, set the build command to `npm run build`,
   and set the output directory to `client/dist`. The included `vercel.json`
   also declares these values, routes `/api/*` to the Express handler, and
   sends other paths to the React SPA.
3. Use Node.js 22.x (Node.js 20.19 or newer is required).
4. Add `MONGODB_URI` and `ADMIN_PASSWORD` to the Vercel project's Environment
   Variables for Production (and Preview/Development if those deployments need
   database-backed features). Redeploy after changing variables.
5. In Vercel Project Settings > Deployment Protection, make the production
   deployment public/disable protection if the portfolio is intended to be
   publicly accessible. Deployment Protection is a dashboard setting: code
   cannot bypass its SSO redirects. Protected preview deployments remain
   protected unless separately changed.

Required Vercel environment variables:

- `MONGODB_URI`: MongoDB connection string. Required for contact-message storage
  and the admin project editor; public data falls back to `server/data.js` when
  it is absent.
- `ADMIN_PASSWORD`: administrator password of at least 16 characters. Keep it
  as a server-side Vercel secret and never prefix it with `VITE_`.

Vercel sets `NODE_ENV` and `VERCEL` for deployments; `PORT` is only needed for
local/server hosting. Configure MongoDB Atlas Network Access to permit database
connections from the deployment. Set Vercel's project-level Node.js version,
environment variables, domain assignment, and Deployment Protection in the
dashboard; they cannot be controlled by this repository's routing file.

## PWA and SEO
The production build includes a manifest, offline shell service worker,
`robots.txt`, and `sitemap.xml`. The service worker never intercepts or caches
same-origin API requests. A `/meta.json` request is not used by this application;
if it continues, inspect Vercel request logs and browser extensions or other
external integrations for its source.
