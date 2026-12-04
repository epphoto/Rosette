import type { Metadata } from 'next'
import { waitlistHtml } from '../../client/waitlist-markup'
import WaitlistApp from './waitlist-app'
// The waiting list is the public, shareable page, so unlike the rest of the app it may be indexed.
export const metadata:Metadata={title:'Join the Rosette waiting list',description:'Rosette is the private workspace for videographers and photographers: cloud storage, branded client galleries and client tracking. Join the waiting list to hear when it opens.',openGraph:{title:'Join the Rosette waiting list',description:'Cloud storage, branded client galleries and client tracking for videographers and photographers.',images:[{url:'/og.png',width:1200,height:630,alt:'Rosette'}]},twitter:{card:'summary_large_image',images:['/og.png']},robots:{index:true,follow:false}}

// Sent whole from the server, so the headline and form show before any script runs.
export default function Page(){
  return <WaitlistApp html={waitlistHtml(new Date().getFullYear())}/>
}
