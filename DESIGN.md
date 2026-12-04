# Design

Rosette's visual system: **white and rose**. White ground, black lettering, rose red as the one brand colour (buttons, links, highlights, live states, the logo mark). The creator's footage stays the most saturated thing on screen. All tokens live in `:root` at the top of `public/studio.css`.

## Logo

- Lowercase **rosette** set in Inter Tight 700 with tight tracking, followed by the flower mark (eight rose outer petals, an inner ring of petals outlined in the page colour, a white diamond at the centre).
- Built in SVG: `brand()` and `ROSETTE_MARK` in `client/ui.ts`; favicon `public/icon.svg`. Size it with `font-size` on `.folio-wordmark`; the mark scales with the text.
- The owner's logo file shows cream on espresso, but the product palette is white and rose. Don't introduce dark or cream grounds.

## Color

| Token | Value | Use |
| --- | --- | --- |
| `--bg` / `--panel` | `#ffffff` | Page and card ground |
| `--bg-2` / `--raised` / `--hover` | `#fbf7f7` / `#f9f0f1` / `#f6e9ea` | Sidebar, quiet fills, hover |
| `--sky-soft` `--sky` `--sky-2` `--sky-3` | `#fcf3f1` `#f8e3df` `#f1cfc8` `#e3aea5` | Blush tints (token names kept from the earlier scheme): hero wash, shoot-type band, closing band, active nav, dropzone |
| `--ink` | `#141012` | All lettering |
| `--muted` / `--dim` | `#55494c` / `#716467` | Secondary text |
| `--line` / `--line-2` | `#efe6e6` / `#e0d3d4` | Hairlines, input borders |
| `--brand` / `--brand-hover` | `#c8324a` / `#a92a3e` | Primary buttons (white text), focus, accents |
| `--brand-text` | `#a3243a` | Links and emphasis on white |
| `--rose` | `#d63a52` | Logo mark and small decorative accents |
| `--accent` | per creator | Client galleries only; sample studios use non-rose accents (ochre, green, blue) so "branded as you" reads |
| `--danger` | `#a51d2d` | Destructive actions |

## Type

- **Poppins** everywhere: headings, body, buttons, navigation, forms, dashboard and client galleries. Self-hosted from `public/fonts` (400, 500, 600, 700; OFL).
- Headings 600 (700 only for small emphasis), tracking -0.018 to -0.03em, line height 1.04–1.15. Body and supporting text 400/500, line height 1.65. Buttons and form labels 500.
- Display sizes: landing H1 `min(7vw, 8.4vh, 5.1rem)` (phones `clamp(2rem, 8.8vw, 2.6rem)` so "front and center." stays on one line); section headings `clamp(2.1rem, 4vw, 3.6rem)`; app page titles `clamp(2rem, 3.6vw, 3.2rem)`.
- No italics: emphasis inside headings is the same weight in rose.
- Exception: the "rosette" logo wordmark keeps Inter Tight 700 so it matches the supplied logo.

## Landing composition

- A scroll story in five full-height sections: hero, "One link. Your name on it.", "From first inquiry to final gallery", "Private by default", and the closing call to action. Copy and preview always sit on opposite sides.
- One browser-style frame floats on wide screens (1100px and up) and glides to each section's spot (`SPOTS` in `client/home.ts`: x/y in viewport %, a scale, show/hide; 1.4s `cubic-bezier(.23,1,.32,1)`). Below 1100px each section has its own inline frame instead.
- The frame shows Rosette's real screens with sample data, never mock-ups: the Studio overview (hero); the builder's Copy link, then the client gallery (branding); the pipeline, an upload in Project files, the folders, and publish plus copy link in the builder (workflow, one per step); the client gallery and the real "Gallery unavailable" page (privacy). The previews live in `client/previews.ts`, which copies each screen's markup and classes. When a product screen changes, update its preview there.
- Each screen has a crop: the width it lays out at, a scale, and an optional element to pan to, with separate desktop and phone crops. Previews stay legible: keep the scale at about 0.8 or above, and narrow the crop rather than shrinking text.
- The feature banner sits just above the footer and lists what Rosette does today: Client Galleries, Cloud Storage, File Delivery, Client Management, Private Share Links, Resumable Uploads, Booking Pipeline, Custom Branding. No "Video Review" until review/approval exists.

## Waiting list

- `/waitlist` (`client/waitlist.ts`) is a standalone pre-launch page for ads and social links. The wordmark is not a link and nothing on it leads to the home page, sign-in or the sample gallery. Keep it that way.
- Copy and form on the left (email, an optional Video / Photo / Both choice, one rose button), with the product tour on the right. The tour moves below the copy at 1080px and narrower.
- The left column ("Coming Soon" in plain grey semibold, the headline, lede, form and three points) is set in Inter Tight 400–600: a medium-weight headline with tight tracking, "Run the business." in rose and upright. Inputs and buttons there use 10px corners, thin borders, no shadow and a rose focus ring. The logo and everything inside the product tour keep their own type (Inter Tight 700 wordmark, Poppins tour), so `.wl-copy` rules must not reach `.wl-stage`. No status badge in the header; "Coming Soon" is the only status line.
- The product tour (`CHAPTERS` in `client/waitlist.ts`) plays one job through seven chapters on the real preview screens: inquiry in the pipeline, upload, folders, build and publish, the client's branded gallery, turning the link off, and the overview's numbers. Under the frame: chapter count, title, one sentence, feature chips, one progress segment per chapter and a Pause button. Together the chapters' chips must cover every feature in the home page's feature banner; when a feature ships or changes, update the chapter that shows it. It autoplays only when motion is allowed and the tab is visible; with reduced motion it waits for a chapter to be chosen.
- A new sign-up gets one confirmation email (`server/waitlist-email.ts`, sent by `server/mail.ts` through Resend): white card, rose check and bullets, the three promises from the page, a share link, and why they got it. Repeat sign-ups and bots get nothing; a failed send never fails the sign-up.
- After joining, the form is replaced by a "You're on the list" card with a Copy link to share button. It is the only page the app lets search engines index.

## Shape and depth

- Pills (999px) for buttons, chips, status. Cards 16–18px, the product frame and sky panels 18–28px.
- One elevation per element: `--shadow-sm` / `--shadow-md` / `--shadow-lg`, offset blue-black shadows. No border+wide-shadow combinations, no side bars on rounded boxes (active nav is a sky fill).

## Components

- **Primary**: blue fill, white text. **Secondary**: white with `--line-2` border, sky hover. **Ghost**: white glass over imagery.
- **Product frame** (homepage): browser chrome bar with a "Private link /g/…" pill, containing a mock client gallery (featured film playing muted, clip list, download button in the gallery accent).
- **Brand demo**: three synthetic studios re-theme one gallery card via `--accent`. Labeled "Sample studios, for illustration."
- **Status**: white pill; `live` is sky with a blue dot.

## Studio patterns

- **Footage first:** project art is the uploaded cover, else a poster frame from the project's own files (videos first), else sans initials. The gallery builder picks media from a poster-thumbnail picker, never a filename dropdown.
- **Studio overview:** its own renderer (`overview()` in `client/studio.ts`). A 28–38px title that rises in word by word, the date and a one-line summary beneath, and **New project** as the primary pill. **Needs you today** and **Galleries in draft** are floating panes (22px radius, 1px rim, long soft shadow) side by side, stacked on phones with follow-ups first; rows split by dashed dividers. **Recent projects** below with the shared cards. Panes land in a 70ms stagger only on arrival, never on in-place refreshes, and not at all under reduced motion.
- **Delivery steps:** every project shows Upload footage → Build the gallery → Publish to your client, with the current step highlighted.
- **Publishing:** ends on a "Your gallery is live" dialog with Open live gallery, Copy link and Email your client. The Delivery panel says "Private draft", "Live · up to date" or "Live · unpublished changes"; Publish is disabled with a reason when there's nothing to publish.
- **Saving:** the gallery builder autosaves; removals offer Undo in the toast. Permanent deletes always go through a red confirm dialog that says what is lost.
- **Forms:** errors appear inline under the field (`aria-invalid` + `aria-describedby`), one pattern everywhere via `busyForm`.
- **Navigation:** Overview, Projects, Galleries, Clients, Brand settings. Linked breadcrumbs in the top bar; on phones only the current page name shows.
- **Gallery builder:** each section is a grid of poster tiles (drag, or the arrow buttons on each tile for keyboard). The featured film is chosen with the flag on a video tile, never from a dropdown.
- **Private by default:** new projects start with original downloads off.
- **Selected state:** one style everywhere: sky fill, ink text, sky-3 border (nav, segmented controls, chips, swatches use a ring).
- **Projects ↔ Clients:** the project form's client field suggests existing clients and links the project; the project header links to its client and booked job.
- Status dots are static (no blinking). Only the changing region animates between views (`#studio-main`, or `#project-body` / `.crm-body` for sub-tabs).

## Motion

- The landing's authored moment is the floating product frame and its short scripted beats (a button press, a toast, a card moving columns, an upload filling). Each beat resets when its section comes back into focus. One pause control in the frame's top bar stops the films and the beats.
- Workflow steps advance on their own, with a thin timer bar under the active step. Clicking a step stops the auto-advance.
- The client gallery intro (`galleryIntro`) is skipped in background tabs and always finishes within 2.6s.
- Under `prefers-reduced-motion`, each section shows one static screen, with no glide, beats or auto-advance.

## Imagery

Creator footage (`/sample/film`, `/sample/vertical`, `/coast.jpg`) is the only warm color in the system. Never tint or overlay it beyond legibility scrims.
