import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata:Metadata={title:'Rosette — Film and photo delivery for creative studios',description:'Rosette is the private workspace for videographers and photographers: cloud storage, branded client galleries and client tracking. Free to start.',openGraph:{title:'Rosette — Film and photo delivery for creative studios',description:'Cloud storage, branded client galleries and client tracking for videographers and photographers.',images:['/coast.jpg']},robots:{index:false,follow:false},referrer:'no-referrer',icons:{icon:'/icon.svg'}}
export default function Layout({children}:{children:ReactNode}){
  return <html lang="en" className="font-sans"><head><link rel="stylesheet" href="/studio.css"/></head><body>{children}</body></html>
}
