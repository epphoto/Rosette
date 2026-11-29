'use client'
import { useEffect,useRef } from 'react'
import { mount } from '../client/main'
export default function StudioApp(){
  const host=useRef<HTMLDivElement>(null)
  useEffect(()=>mount(host.current!),[])
  return <div ref={host}><div className="wait"><span className="brand">Frameport</span><p role="status">Opening workspace…</p></div></div>
}
