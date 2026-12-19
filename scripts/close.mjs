import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {collect,validateClose} from '../feeds.mjs';
import {clock,analyze} from '../engine.mjs';
const load=async(f,def)=>{try{return JSON.parse(await readFile(f,'utf8'))}catch(e){if(e.code==='ENOENT')return def;throw e}};
const old=await load('data/latest.json',null);
let s;
for(let i=0;i<3;i++){
  try{
    s=await collect(old,clock());
    if(old&&s.day===old.day&&!process.argv.includes('--replace')){console.log('没有新交易日',s.day);process.exit(0)}
    validateClose(s);
    break;
  }catch(e){
    console.warn(e.message,e.cause?.code||'');
    if(i===2)throw e;
    await new Promise(r=>setTimeout(r,4000));
  }
}
const history=await load('data/days.json',[]);
await mkdir('data/daily',{recursive:true});
const body=JSON.stringify(s)+'\n';
await writeFile('data/daily/'+s.day+'.json',body);
await writeFile('data/latest.json',body);
await writeFile('data/days.json',JSON.stringify(Array.from(new Set([...history,s.day])).sort().reverse())+'\n');
console.log(s.day,s.count,s.warnings);
console.table(s.stocks.map(q=>[q.name,q.change,q.score,q.peer,q.trace.length,analyze(s,q).shares]));
