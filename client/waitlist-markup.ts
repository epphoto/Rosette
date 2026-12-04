// The waiting list's markup, as one string with no DOM access, so the server can send the page whole
// (app/waitlist/page.tsx) and the browser only attaches the form and the product tour (waitlist.ts).
import { brand, esc, icon } from './ui.ts'

export const roles = [['video', 'Video'], ['photo', 'Photo'], ['both', 'Both']]

// The product tour: one job from first inquiry to the numbers, on Rosette's real screens with sample data.
// Between them the chapters cover every feature Rosette has today (see DESIGN.md's feature banner).
export type Chapter = { key: string, ms: number, title: string, text: string, tags: string[] }
export const CHAPTERS: Chapter[] = [
  { key: 'crm', ms: 4200, title: 'An inquiry comes in', text: 'Log the inquiry and move it through your bookings. Follow-ups tell you who needs a reply today.', tags: ['Client management', 'Booking pipeline'] },
  { key: 'upload', ms: 4000, title: 'Upload the shoot', text: 'Originals go to private cloud storage. If the connection drops, the upload picks up where it left off.', tags: ['Cloud storage', 'Resumable uploads'] },
  { key: 'folders', ms: 4400, title: 'Organize the edit', text: 'Raw footage, working edits and final deliverables stay sorted in folders inside each project.', tags: ['Cloud storage'] },
  { key: 'deliver', ms: 5400, title: 'Build and publish the gallery', text: 'Choose what your client sees, feature the film, publish, then copy one private link.', tags: ['Client galleries', 'Private share links'] },
  { key: 'client', ms: 5200, title: 'Your client opens it', text: 'They see your name and colors, watch the film and download the originals you allow.', tags: ['Custom branding', 'File delivery'] },
  { key: 'off', ms: 4600, title: 'Turn the link off anytime', text: 'Galleries stay private until you publish. Turn a link off and it stops working right away.', tags: ['Private share links'] },
  { key: 'numbers', ms: 5200, title: 'See how the business is doing', text: 'Your overview shows replies due, galleries in draft, booked revenue and inquiry conversion.', tags: ['Studio overview'] },
]

export function waitlistHtml(year: number) {
  return `
    <div class="wl">
      <header class="wl-head">${brand()}</header>
      <main class="wl-main">
        <section class="wl-copy" aria-labelledby="wl-title">
          <div class="wl-title">
            <p class="wl-eyebrow">Coming soon</p>
            <h1 id="wl-title">Deliver every shoot<br><span class="wl-accent">under your own name.</span></h1>
          </div>
          <p class="wl-lede">Rosette stores your footage, sends each client a private gallery with your logo and colors, and keeps track of the work, all in one place.</p>
          <div class="wl-signup">
            <form class="wl-form" method="post" novalidate>
              <label class="wl-email"><span class="wl-label">Email</span><input required type="email" name="email" autocomplete="email" inputmode="email" placeholder="you@studio.com" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+" data-error="Enter your email address." data-error-format="Check the email address, e.g. you@studio.com."></label>
              <fieldset class="wl-roles"><legend>What do you mostly shoot? <small>Optional</small></legend>
                ${roles.map(([v, l]) => `<label><input type="radio" name="role" value="${v}"><span>${l}</span></label>`).join('')}
              </fieldset>
              <label class="wl-trap" aria-hidden="true">Leave this empty<input name="rz_hp" tabindex="-1" autocomplete="off"></label>
              <div class="form-error" role="alert"></div>
              <button type="submit" class="primary big" data-busy="Joining…">Join the waiting list ${icon('arrow', 16)}</button>
              <p class="wl-fine">One confirmation now, one email when Rosette opens. Nothing else.</p>
            </form>
          </div>
        </section>
        <section class="wl-stage" aria-labelledby="wl-demo-title">
          <h2 class="sr-only" id="wl-demo-title">How Rosette works</h2>
          <figure class="product-frame wl-frame" aria-label="Rosette product tour with sample data">
            <div class="frame-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-url" aria-hidden="true">${icon('lock', 12)}<span data-url></span></span></div>
            <div class="pv-window" inert data-tour></div>
          </figure>
          <div class="wl-demo">
            <div class="wl-demo-now">
              <p class="wl-demo-step"><span data-demo-n>1</span> of ${CHAPTERS.length}</p>
              <h3 data-demo-title>${esc(CHAPTERS[0].title)}</h3>
              <p data-demo-text>${esc(CHAPTERS[0].text)}</p>
              <ul class="wl-demo-tags" data-demo-tags aria-label="Features">${CHAPTERS[0].tags.map(t => '<li>' + esc(t) + '</li>').join('')}</ul>
            </div>
            <div class="wl-demo-nav">
              <ol class="wl-chapters">
                ${CHAPTERS.map((c, i) => `<li><button type="button" data-chapter="${i}" aria-label="${i + 1}. ${esc(c.title)}"><i></i></button></li>`).join('')}
              </ol>
              <button type="button" class="wl-demo-play" data-demo-play aria-label="Pause tour">${icon('pause', 15)}</button>
            </div>
          </div>
          <p class="wl-caption">One job from first inquiry to delivered gallery. Sample studio and data.</p>
        </section>
      </main>
      <footer class="wl-foot"><span>© ${year} Rosette</span><a href="/privacy">Privacy</a></footer>
    </div>`
}
