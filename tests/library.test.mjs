import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {research} from '../research.mjs';
import {draw} from '../charts.mjs';
import {analyze,plans,defaults} from '../engine.mjs';

const load=f=>JSON.parse(readFileSync(new URL('../data/'+f+'.json',import.meta.url),'utf8'));
const lib=load('library'),s=load('latest');
test('资料、图片和视频均指向 HTTPS 公开链接，记录来源可追溯',()=>{
 const refs=new Set(lib.sources.map(s=>s.id));
 assert.equal(refs.size,lib.sources.length);
 const urls=new Set();
 for(const source of lib.sources){
   for(const x of [source.url,source.image].filter(Boolean)){
    assert.equal(new URL(x).protocol,'https:');assert.doesNotMatch(x,/vd_source|spm_id|access_token|sid=/);
   }
   const url=source.url.replace(/-1$/,'');assert(!urls.has(url),url);urls.add(url);
 }
 for(const record of lib.trades)assert(refs.has(record.source));
 for(const item of lib.findings)for(const ref of item.sources)assert(refs.has(ref));
 for(const page of ['trades','rules','library'])assert(research(page,lib).length>500);
});
test('视频显示价逐行匹配未复权区间，重复行不等同不同交易',()=>{
 for(const record of lib.trades.filter(r=>r.kind==='视频分笔')){
  const p=Number(record.price.slice(3));
  const r=lib.ranges.find(a=>a.date===record.date&&a.code===record.code);
  assert(r.prices.includes(p)&&r.low<=p&&p<=r.high);
  assert(record.sec>0&&record.sec<2070);
 }
});
test('归档可回看且从不生成实际新增股数，图表无非法坐标',()=>{
 assert.deepEqual(load('daily/'+load('days')[0]),s);
 assert(plans(s,defaults,undefined,true).every(p=>!p.actual));
 for(const q of s.stocks)for(const view of ['day','minute']){
   assert.doesNotMatch(draw(q,analyze(s,q),view),/NaN|Infinity|undefined/);
 }
});
