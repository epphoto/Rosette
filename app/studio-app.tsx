'use client'
import { useEffect,useRef } from 'react'
import { mount } from '../client/main'
export default function StudioApp(){
  const host=useRef<HTMLDivElement>(null)
  useEffect(()=>mount(host.current!),[])
  return <div ref={host}><div className="wait"><span className="folio-wordmark" role="img" aria-label="Rosette"><span aria-hidden="true">rosette</span></span><p role="status">Loading…</p></div></div>
}
