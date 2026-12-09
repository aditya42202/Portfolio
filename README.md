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

For Vercel, import the repository with the included `vercel.json`; it builds
`client/dist`, serves the Express API through `/api/*`, and rewrites frontend
routes to the SPA entry point. Set `MONGODB_URI` and `ADMIN_PASSWORD` in the
Vercel project environment variables to enable project editing and contact
storage. Since the portfolio is public, disable Deployment Protection for its
production domain in the Vercel project settings.

## PWA and SEO
The production build includes a manifest, offline shell service worker, `robots.txt`,
and `sitemap.xml`. API responses are never cached.
