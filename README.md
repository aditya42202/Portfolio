# Premium Developer Portfolio

## Portfolio CMS
Manage the portfolio at `/admin` using the server-side `ADMIN_PASSWORD`. The dashboard
edits the profile, projects, resume, social links, skill categories, and experience.
Changes are persisted to MongoDB and served by the public portfolio API without a
frontend rebuild. Initial project, skill, experience, profile, and social-link content is
seeded from `server/data.js` only when the corresponding MongoDB records are missing.
Without MongoDB, public content falls back to `server/data.js` and admin editing is
disabled.

Set `MONGODB_URI` and an `ADMIN_PASSWORD` of at least 16 characters in `.env`. Configure
Cloudinary to enable persistent image and PDF uploads; uploaded assets are never kept on
the Render instance's temporary filesystem.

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
Open `http://localhost:5000/admin` to sign in and manage the portfolio. Running
`npm run seed` replaces project, skill, and experience records with `server/data.js`
defaults and refreshes the profile and social links.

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
- `GET /api/resume`
- `GET /api/social-links`
- `POST /api/admin/login` and `POST /api/admin/logout`
- `GET|PUT /api/admin/profile`
- `GET|POST /api/admin/projects`; `PUT|DELETE /api/admin/projects/:slug`
- `POST|DELETE /api/admin/resume`
- `POST /api/admin/uploads/image`
- `POST /api/admin/cloudinary/diagnostics` (authenticated, temporary upload test)
- `GET|POST /api/admin/skills`; `PUT|DELETE /api/admin/skills/:id`
- `GET|POST /api/admin/experience`; `PUT|DELETE /api/admin/experience/:id`
- `PUT /api/admin/social-links`
- `POST /api/match` with `{ "jd": "job description" }`
- `POST /api/chat` with `{ "message": "question" }`
- `POST /api/contact` with `{ "name", "email", "body" }`; browser submissions
  also include an `Idempotency-Key` header to make retries safe

## Deploy
This repository includes `render.yaml` for Render.
Set `MONGODB_URI` to a MongoDB Atlas connection string and configure a strong
`ADMIN_PASSWORD` environment secret (at least 16 characters) for `/admin`.
Build command: `npm install && npm run build`
Start command: `npm start`

For Vercel:

1. Import this repository and keep the project root directory as `./`.
2. Select the Other framework preset, set the build command to `npm run build`,
   and set the output directory to `dist`. The included `vercel.json` proxies
   `/api/*` requests to the Render backend and sends other paths to the React SPA.
3. Use Node.js 22.x (Node.js 20.19 or newer is required).
4. Configure `MONGODB_URI` and `ADMIN_PASSWORD` as Render environment secrets;
   they are only needed by the backend. Do not put backend secrets in frontend
   code or Vercel's client build environment.
5. In Vercel Project Settings > Deployment Protection, make the production
   deployment public/disable protection if the portfolio is intended to be
   publicly accessible. Deployment Protection is a dashboard setting: code
   cannot bypass its SSO redirects. Protected preview deployments remain
   protected unless separately changed.

Required Render environment variables:

- `MONGODB_URI`: MongoDB connection string. Required for contact-message storage
  and the admin dashboard; public data falls back to `server/data.js` when
  it is absent.
- `ADMIN_PASSWORD`: administrator password of at least 16 characters. Keep it
  as a server-side Render secret and never prefix it with `VITE_`.
- `NODE_ENV=production` is set by the Render blueprint so the admin session cookie
  is sent with the `Secure` attribute.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`:
  server-only credentials required for profile/project image and resume uploads.
  `CLOUDINARY_FOLDER` is optional and defaults to `portfolio`.
- `RESEND_API_KEY`: optional Resend API key for HTTPS contact-email delivery.
  When set, it is preferred over SMTP and avoids SMTP network timeouts.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`: SMTP
  fallback settings used only by the backend to send contact notifications.
- `CONTACT_RECEIVER_EMAIL` and `CONTACT_SENDER_EMAIL`: notification destination
  and the verified sender address. The visitor's email is used as `replyTo`.

Contact submissions are saved in MongoDB before attempting email delivery. Add a
Resend API key and a verified `CONTACT_SENDER_EMAIL` in Render to deliver email
over HTTPS. If no Resend key is configured, delivery uses SMTP. If delivery fails,
the API reports the failure and keeps the message available for an idempotent retry.
Email provider credentials must only be configured in Render.

### Cloudinary setup
Create a Cloudinary account and API key, then add the cloud name, API key, and API
secret to the Render service's environment variables (or `.env` for local work).
Keep these values private and do not add them to Vercel variables prefixed with
`VITE_`. The dashboard accepts JPEG, PNG, and WebP images and PDF resumes up to 5 MB.
Use **Test Cloudinary** in the admin image controls to check the Render credentials
and actual upload permission. The test removes its temporary image, and failed uploads
show a redacted provider error in the admin alert.

### Vercel / Render deployment
Keep the repository root as the Vercel project root, `npm run build` as the build
command, and `dist` as the output directory. The existing Vercel rewrites continue
to proxy `/api/*` to Render, so browser API calls and the HttpOnly admin session
cookie stay same-origin; no browser-side API URL or permissive CORS configuration
is needed. Render continues to use `npm install && npm run build` and `npm start`.
Add the MongoDB and Cloudinary values to Render's environment settings, deploy the
backend, then deploy the unchanged Vercel project. Admin edits are read at runtime
from the backend and do not require a Vercel redeployment.

Vercel handles the browser-facing API proxy, so browser requests remain
same-origin and the backend does not need permissive CORS settings. Configure
MongoDB Atlas Network Access to permit connections from Render. Set Vercel's
project-level Node.js version, domain assignment, and Deployment Protection in
the dashboard; they cannot be controlled by this repository's routing file.

## PWA and SEO
The production build includes a manifest, offline shell service worker,
`robots.txt`, and `sitemap.xml`. The service worker never intercepts or caches
same-origin API requests. A `/meta.json` request is not used by this application;
if it continues, inspect Vercel request logs and browser extensions or other
external integrations for its source.
