import { setTimeout as pause } from 'node:timers/promises'
import { processOne } from '../server/processor.ts'
import { sendDueEmails } from '../server/replies.ts'
import { retryStorageCleanup } from '../server/catalog.ts'
let stopping=false
process.on('SIGTERM',()=>{stopping=true})
process.on('SIGINT',()=>{stopping=true})
console.log('Rosette preview worker started.')
// Gallery emails (closing reminders, client replies) go out every few minutes, between videos.
let emailsAt=0
while(!stopping){
  if(Date.now()-emailsAt>3*60000){emailsAt=Date.now();await sendDueEmails().catch(e=>console.error('Gallery emails failed:',e instanceof Error?e.message:e));await retryStorageCleanup().catch(e=>console.error('Storage cleanup failed:',e instanceof Error?e.message:e))}
  try{if(!await processOne())await pause(2000)}catch{console.error('Worker could not reach storage or database.');await pause(5000)}
}
