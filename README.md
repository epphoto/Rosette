# Rosette

Rosette gives a videographer a private workspace for project files and a branded gallery for each client. A creator can share one film and a few clips while keeping the rest of the shoot private.

## Run it locally

Use Node.js 24.12 or later and FFmpeg with H.264 and AAC support. On a Mac with Homebrew, install missing tools with `brew install node@24 ffmpeg`. Run commands from the directory containing `package.json`.

```sh
npm run local
```

Open **http://localhost:3000**. This command starts the app and its preview worker together. Local mode uses Node’s built-in SQLite, private disk-backed multipart storage, and the same TypeScript interface and API handlers as the Next.js app. It runs without installing npm dependencies. Data survives restarts in `.frameport/`. If FFmpeg lives outside your PATH, set `FFMPEG_BIN` to its absolute path in `.env.local`.

1. Choose **Create your workspace** on the Rosette home page and create an account with a business name. Open **Brand settings** to add a logo and accent color.
2. Choose **Create your first project**. Enter the client, title, date, and optional cover.
3. Open **Final Deliverables** and drop your film and social clips. The two files in `public/sample/` ending in `.mp4` are usable test media. Raw footage and edit files can stay in their own folders.
4. Open **Gallery builder**. Select the items for each section, change their order, choose a featured film, and write a welcome message. **Client-view preview** saves the draft and opens it as the client would see it.
5. Choose **Publish gallery**, then **Copy link**. Paste the link into a signed-out or private browser window. Find a clip by name or section and choose **Download original**.
6. Disable downloads, replace the share link, or unpublish to change access immediately. A localhost link works on the computer running the app. Use the hosted setup for clients on other devices.

Local password recovery writes a private mail file to `.frameport/mail/`. Open the newest file and follow its single-use link. In hosted mode Supabase sends this email through your configured mail provider.

### Next.js development

```sh
npm install
npm run dev
```

In a second terminal, run `npm run worker`. Both processes use `.env.local`. Without cloud configuration, development uses the same persistent local store. Stop the standalone local host before starting Next.js on the same port.

## Hosted setup

Use a long-running Node web service and a separate background worker. The production adapter uses Supabase Auth, managed PostgreSQL, and a private S3-compatible object store. These steps use Cloudflare R2. Use a single stable HTTPS origin such as `https://studio.example.com` throughout.

### 1. Configure Supabase

1. Create a Supabase project. Copy its URL and publishable key into `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
2. In **Authentication → Sign In / Providers**, enable email/password signup and email confirmation. In **URL Configuration**, set **Site URL** to the web service’s HTTPS origin, with no trailing slash. Configure a production SMTP sender in **Authentication → Email**.
3. In **Email Templates**, set the account-confirmation link and password-recovery link to the following values. The app exchanges the token on a form submission so simply fetching an email link does not consume it.

   | Template | Link target |
   | --- | --- |
   | Confirm signup | `{{ .SiteURL }}/?confirm={{ .TokenHash }}` |
   | Reset password | `{{ .SiteURL }}/?reset={{ .TokenHash }}` |

4. Get the direct database hostname from **Connect → Direct connection**. Run the following command from the repository root with a PostgreSQL client installed. Replace PROJECT_REF with your project reference. Enter your database administrator password when prompted, then set a separate password for the new application role.

   ```sh
   psql "host=db.PROJECT_REF.supabase.co port=5432 dbname=postgres user=postgres sslmode=require" -W -f db/provision.sql
   ```

5. In the connection string, change the username to `frameport_app` and use the role password you just set. URL-encode special characters in that password. Set the resulting URI as `DATABASE_URL` on the web service and worker. Use the direct database host on a network that supports the address family shown in Supabase’s connection dialog. If certificate validation requires your project CA, download it from Supabase database SSL settings, mount it, and set `NODE_EXTRA_CA_CERTS` to its path on both services.

6. Create the tables. Set `MIGRATION_DATABASE_URL` to the **administrator** connection string (user `postgres`) in your shell or an untracked `.env.local`, then run `npm run migrate`. Never give this URL to the web or worker services.

The provisioning script grants the runtime role access to the application tables in a separate `frameport` schema. Leave that schema out of Supabase’s exposed Data API schemas. Keep the database administrator connection out of the service environment.

[Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [Database connections](https://supabase.com/docs/guides/database/connecting-to-postgres)

### 2. Configure private storage

1. Create an R2 bucket named `frameport-private`. Keep its public development URL and custom domains disabled.
2. Create a bucket-scoped **Object Read & Write** API token. Store the access key, secret, and S3 endpoint in the variables below. R2 uses the region `auto`.
3. Under the bucket’s **Settings → CORS Policy**, use the actual web origin. The browser uploads parts directly to storage. The server obtains the completed part list and ETags from storage before committing the original.

   ```json
   [
     {
       "AllowedOrigins": ["https://studio.example.com"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

4. Set the bucket’s incomplete-multipart lifecycle period to the length of time you want paused uploads retained. If storage expires a partial transfer, reselecting the file starts a new multipart session. Completed originals retain their original bytes.

[R2 CORS configuration](https://developers.cloudflare.com/r2/buckets/cors/) · [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)

### 3. Start the web and worker services

Copy `.env.example` to an untracked `.env.local` for local development, or enter the values in your host’s environment settings for deployment.

| Variable | Hosted value |
| --- | --- |
| APP_MODE | `cloud` |
| APP_ORIGIN | Public HTTPS origin |
| SUPABASE_URL | Project URL |
| SUPABASE_PUBLISHABLE_KEY | Supabase publishable key |
| DATABASE_URL | TLS PostgreSQL URI for `frameport_app` |
| S3_ENDPOINT | R2’s S3 API endpoint from the dashboard |
| S3_REGION | `auto` for R2 |
| S3_BUCKET | Private bucket name |
| S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY | Bucket-scoped credentials |
| MEDIA_SIGNING_SECRET | One stable value from `openssl rand -hex 32`, shared across web instances |
| FFMPEG_BIN | `ffmpeg`, or an absolute path on the worker |

The included Dockerfile builds both service types with Next.js and FFmpeg. On a Docker host, save the production values to an untracked `.env.cloud`, then run:

```sh
docker build -t frameport .
docker run -d --name frameport-web --restart unless-stopped --env-file .env.cloud -p 127.0.0.1:3000:3000 frameport
docker run -d --name frameport-worker --restart unless-stopped --env-file .env.cloud frameport npm run worker
```

Route the HTTPS origin to the web service on port 3000. For example, a Caddy site block on the same host can use:

```caddy
studio.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

For a managed container host, deploy the same image as one HTTP service on port 3000 and one background process with the command `npm run worker`. Give the worker enough temporary disk for the largest source plus its playback copy. Configure the HTTP service and proxy to stream range requests and long downloads. Keep access logs containing gallery URLs private.

## CRM

Open **CRM** in the workspace sidebar (`/#crm`). It has three views:

- **Overview** puts follow-ups first, grouped into Overdue, Today and Upcoming. It also shows open pipeline value, value booked in the selected period, and jobs with a proposal out. Booked amounts are estimates, not collected payments.
- **Pipeline** shows every job by stage: New inquiry, In conversation, Proposal sent, Booked and Lost. Each card has a stage menu, so no dragging is needed.
- **Clients** lists companies and individuals, searchable by name, company or contact email. It also has a panel for linking older projects that only have a typed client name.

**Add inquiry** creates the client, contact, job and first follow-up in one form, and offers existing clients and contacts as you type. **Book & create project** reuses the project form. Booking is idempotent: retries and double-clicks return the same project, and a failed booking leaves the job at its previous stage. Gallery status on client pages is read live from the project, so unpublishing or replacing a link shows immediately.

CRM data is scoped to the workspace on every request and never appears in public gallery responses. `tests/crm.test.ts` covers the inquiry-to-gallery workflow, duplicate booking and workspace isolation. `tests/crm-postgres.test.ts` repeats the concurrency and isolation checks on PostgreSQL when `TEST_DATABASE_URL` points at a provisioned database.

## Changing the database

Schema changes live in `db/migrations/` as numbered files: `0001_initial.sql`, `0002_add_clients.sql`, and so on. Never edit a file that has already run; add a new one.

- **Local mode** applies new files automatically the next time the app starts.
- **Hosted mode:** run `npm run migrate` with `MIGRATION_DATABASE_URL` set, before deploying code that needs the change.

Write migrations in SQL that both SQLite and PostgreSQL accept, because local mode and hosted mode share the same files. Each file runs once and is recorded in the `schema_migrations` table.

## Media and sharing behavior

- Originals remain private after an upload finishes. The browser hashes file blocks, uploads bounded multipart chunks, shows per-file progress, and can pause or retry. After a reload, reselect the same file in the original folder to resume. The server checks the stored parts and declared final size.
- The worker claims a database job with a renewable lease, creates an H.264/AAC fast-start MP4 and JPEG poster, and records aspect ratio. Images receive a JPEG preview. Other file types can be delivered as originals. Encoder failures leave the original intact with a retry action.
- A draft contains selected file IDs, sections, order, a welcome message, and a featured film. Publishing snapshots that selection. Editing a draft leaves the published selection intact until the creator chooses **Publish changes**. Business branding, project metadata, and the original-download switch apply to the live gallery immediately.
- Public links use 256-bit random tokens. Every request for media checks gallery publication and selection. The browser receives a short-lived signed gateway URL. The gateway checks permissions again, then streams private storage bytes and honors byte ranges. Storage read URLs remain server-side. Unpublishing or rotating a link blocks subsequent requests, including requests using an already-issued gateway ticket. Previously delivered bytes and transfers already in progress cannot be recalled.
- Each signup creates one owner workspace. The public sample gallery at `/g/sample` uses bundled demonstration media. New creator accounts start empty.

## Verification

```sh
npm test
npm run typecheck
npm run build
```

The first command runs without npm dependencies. With FFmpeg on PATH or configured in `.env.local`, it also runs the real encoder. The other commands require `npm install`.

The integration suite creates two accounts in a fresh SQLite database, sends real Requests to the shared API handlers, stores actual file bytes, and makes signed-out gallery requests. It checks workspace isolation, interrupted multipart resume, explicit inclusion, ordered sections, byte-for-byte original downloads, video processing, download revocation, link replacement, unpublishing, sign-out, and one-use password recovery. Generated test data is removed at the end.

**Verified in the build workspace:** all nine local test results passed with FFmpeg enabled, including landscape and portrait proxy generation, HTTP byte-range responses, and rejection of previously authorized media URLs after revocation.

**Still requires deployment validation:** npm registry access and localhost serving were unavailable in the build workspace. The TypeScript typecheck, installed Next.js build, browser and phone interactions, production SMTP delivery, Supabase/PostgreSQL connection, and direct R2 browser transfers were not exercised. After setting up the hosted services, repeat the six-step workflow above with two distinct creator emails and a signed-out phone. Test a large upload across a browser reload and confirm the source and downloaded original have the same SHA-256 checksum.

The coastal artwork is an original generated image. Both sample films are short motion studies created from that image.
