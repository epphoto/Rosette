# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Independent videographers and photographers, and small creative studios. They shoot for clients (weddings, brand campaigns, music videos, portraits, real estate, events), then need to store the shoot, organize the edit, track the client relationship, and hand over finished work. Secondary audience: their clients, who open a shared gallery link to watch and download deliverables.

## Product Purpose

Rosette is a private workspace for a creator's footage and projects, plus a branded client gallery for each delivery. A creator can share one film and a few clips while keeping the rest of the shoot private. Success: the delivery looks as good as the work, and the client remembers who made it.

## Positioning

Galleries open on the creator's own logo, accent color and hero frame ("branded as you, never as us"). Storage, project organization, a lightweight CRM (jobs, clients, follow-ups) and delivery live in one place.

## Operating Context

- Marketing homepage (public, signed out) with sign-up / sign-in.
- Signed-in studio: overview, projects, project files (folders, resumable uploads, previews), gallery builder (sections, ordering, featured film, welcome message, publish, share link, downloads toggle), CRM, brand settings.
- Public client gallery at `/g/<token>`, styled with the creator's accent color and logo.

## Capabilities and Constraints

- Next.js app shell that mounts plain TypeScript views (`client/*.ts`) styled by a single stylesheet, `public/studio.css`.
- Fonts and GSAP are self-hosted; private galleries make no third-party requests.
- Local mode runs with `npm run local` on port 3000.
- Client galleries must keep honoring each creator's own accent color.

## Brand Commitments

- Name: Rosette (renamed from Folio, Dec 2026). Logo supplied by the owner: lowercase "rosette" in a heavy grotesk, followed by a rose-red flower mark (eight outer petals, an outlined inner ring, a cream diamond at the centre), shown cream on espresso brown. Rebuilt as SVG in `client/ui.ts` (`brand()`, `ROSETTE_MARK`) and `public/icon.svg`.
- Palette (owner direction, Dec 2026): white ground, rose red accent, black lettering. Not espresso or cream, even though the logo file shows cream on dark brown. Replaces the earlier white / sky blue scheme.
- Voice: plain, confident, creator-first.

## Evidence on Hand

- Sample media: `public/sample/film.mp4` / `film.jpg` (16:9 coastal drive), `public/sample/vertical.mp4` / `vertical.jpg` (9:16), `public/coast.jpg`.
- Sample gallery route: `/g/sample` ("Westward Studio", synthetic demo studio).
- No customer testimonials, logos, user counts or pricing exist; do not invent them.

## Product Principles

1. The creator's work is the brightest thing on screen.
2. The creator's brand leads; Rosette stays quiet in client-facing views.
3. Private by default; sharing is always an explicit, reversible choice.
4. One place from shoot to delivery.
