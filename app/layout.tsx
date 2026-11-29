import type { Metadata } from 'next'
import type { ReactNode } from 'react'
export const metadata:Metadata={title:'Frameport — Creator workspace',description:'Store footage, organize projects, and deliver branded client galleries.',robots:{index:false,follow:false},referrer:'no-referrer',icons:{icon:'/icon.svg'}}
export default function Layout({children}:{children:ReactNode}){
  return <html lang="en"><head><link rel="stylesheet" href="/studio.css"/></head><body>{children}</body></html>
}
