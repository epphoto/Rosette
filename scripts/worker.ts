import { setTimeout as pause } from 'node:timers/promises'
import { processOne } from '../server/processor.ts'
let stopping=false
process.on('SIGTERM',()=>{stopping=true})
process.on('SIGINT',()=>{stopping=true})
console.log('Frameport preview worker started.')
while(!stopping){
  try{if(!await processOne())await pause(2000)}catch{console.error('Worker could not reach storage or database.');await pause(5000)}
}
