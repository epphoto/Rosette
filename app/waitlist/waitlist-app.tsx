'use client'
import { useEffect,useRef } from 'react'
import { waitlistView } from '../../client/waitlist'
// The page arrives whole from the server; this only attaches the form and the product tour to it.
export default function WaitlistApp({html}:{html:string}){
  const host=useRef<HTMLDivElement>(null)
  useEffect(()=>{waitlistView(host.current!)},[])
  return <div ref={host} suppressHydrationWarning dangerouslySetInnerHTML={{__html:html}}/>
}
