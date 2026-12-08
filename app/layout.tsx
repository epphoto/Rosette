import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

// Link previews (iMessage, Slack, X) need absolute image URLs: built from the public site address.
export const metadata:Metadata={metadataBase:new URL(process.env.APP_ORIGIN||'https://www.onrosette.com'),title:'Rosette — Film and photo delivery for creative studios',description:'Rosette is the private workspace for videographers and photographers: cloud storage, branded client galleries and client tracking. Free to start.',openGraph:{title:'Rosette — Film and photo delivery for creative studios',description:'Cloud storage, branded client galleries and client tracking for videographers and photographers.',images:[{url:'/og.png',width:1200,height:630,alt:'Rosette'}]},twitter:{card:'summary_large_image',images:['/og.png']},robots:{index:false,follow:false},referrer:'no-referrer',icons:{icon:'/icon.svg'}}
export default function Layout({children}:{children:ReactNode}){
  return <html lang="en" className="font-sans" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:"try{if(location.pathname==='/'&&localStorage.getItem('rosette-theme-last')==='dark'&&!/^#(signin|signup|forgot)?$/.test(location.hash))document.documentElement.dataset.theme='dark'}catch(e){}"}}/><link rel="stylesheet" href="/studio.css"/></head><body>{children}</body></html>
}
