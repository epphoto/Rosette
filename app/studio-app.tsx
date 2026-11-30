'use client'
import { useEffect,useRef } from 'react'
import { mount } from '../client/main'
export default function StudioApp(){
  const host=useRef<HTMLDivElement>(null)
  useEffect(()=>mount(host.current!),[])
  return <div ref={host}><div className="wait"><img className="folio-wordmark" src="/folio-wordmark.png" width="416" height="222" alt="Folio"/><p role="status">Opening workspace…</p></div></div>
}
