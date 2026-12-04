import type { Metadata } from 'next'
import { brand } from '../../client/ui'

// Plain-language notice for the pre-launch waiting list. Set CONTACT_EMAIL to show a contact line.
const CONTACT_EMAIL = ''
const UPDATED = 'December 4, 2026'

export const metadata:Metadata={title:'Privacy · Rosette',description:'What the Rosette waiting list collects, why, and how to be removed.',robots:{index:true,follow:false}}

export default function Privacy(){
  return <div className="wl wl-legal">
    <header className="wl-head"><a href="/waitlist" aria-label="Rosette waiting list" dangerouslySetInnerHTML={{__html:brand()}}/></header>
    <main className="wl-doc">
      <h1>Privacy</h1>
      <p className="wl-doc-date">Waiting list notice · Updated {UPDATED}</p>
      <p>Rosette hasn’t opened yet. Until it does, the only personal information we collect is what you give us when you join the waiting list.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Your email address.</li>
        <li>What you mostly shoot (video, photo or both), if you choose to say.</li>
        <li>Where you found the page, when the link you followed says so (for example, a link shared by someone already on the list).</li>
        <li>The date you joined.</li>
      </ul>
      <h2>What we do with it</h2>
      <p>We send one confirmation email when you join and one email when Rosette opens. We don’t send newsletters, and we don’t sell, rent or share your address for anyone else’s marketing.</p>
      <h2>Who handles it for us</h2>
      <p>The list is stored in our database on our hosting provider, and emails are sent through our email delivery provider. They process it only to run the waiting list for us.</p>
      <h2>Your connection</h2>
      <p>To stop automated sign-ups, the server briefly counts requests from your internet address. That count is kept in memory for a few minutes and never saved with your email. Our hosting provider may keep standard server logs. This page sets no cookies and runs no analytics.</p>
      <h2>Leaving the list</h2>
      <p>Reply to any email from us and ask to be removed, and we’ll delete your details.</p>
      {CONTACT_EMAIL?<><h2>Contact</h2><p>Questions about this notice: <a href={'mailto:'+CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.</p></>:null}
      <p className="wl-doc-back"><a href="/waitlist">Back to the waiting list</a></p>
    </main>
    <footer className="wl-foot"><span>© {new Date().getFullYear()} Rosette</span></footer>
  </div>
}
