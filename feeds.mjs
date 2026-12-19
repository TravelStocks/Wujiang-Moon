import {focus} from './focus.mjs';
import {rank,clock,round,analyze,age,recent,eligible} from './engine.mjs';
const symbol=code=>(code.startsWith('6')?'sh':'sz')+code;
const cnDate=stamp=>stamp.slice(0,4)+'-'+stamp.slice(4,6)+'-'+stamp.slice(6,8);
const safe=p=>p.catch(()=>null);
const valid=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(+x);
// Tencent publishes volume in shares for STAR stocks and lots for most others.
// Keep volume in lots throughout. Validate the unit against amount and price.
function lotDivisor(code,volume,amount,price){
  const factor=amount/volume/price;
  if(factor>=.5&&factor<=2)return 100;
  if(factor>=50&&factor<=200)return 1;
  return code.startsWith('688')?100:1;
}
async function get(url,encoding){
  const r=await fetch(url,{signal:AbortSignal.timeout(7500),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error('行情接口返回 '+r.status);
  return encoding?new TextDecoder(encoding).decode(await r.arrayBuffer()):r.json();
}
const short=name=>get('https://'+(name.startsWith('plate')?'api':'ds')+'.duanxianxia.com/vendor/stockdata/'+name+'.json');
const east='https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=100&po=1&np=1&fltt=2&invt=2&fid=f6&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f2,f3,f6,f12,f14,f100,f124';
export function parseQT(raw){
  let table={};
  for(const line of raw.split(';')){
    const m=line.trim().match(/^v_((?:sh|sz)\d{6})="([^"]+)"$/);
    if(!m)continue;
    const a=m[2].split('~'),d=a[30]||'';
    if(m[1].slice(2)!==a[2]||!/^\d{14}$/.test(d)||![3,4,5,32,33,34,37].every(i=>valid(a[i])))continue;
    const volume=+a[36]/lotDivisor(a[2],+a[36],a[37]*1e4,+a[51]);
    table[m[1]]={code:a[2],name:a[1].trim(),time:d.slice(8),day:cnDate(d),close:+a[3],prev:+a[4],open:+a[5],
      change:+a[32],high:+a[33],low:+a[34],volume,amount:round(a[37]/10000),turn:+a[38],limit:+a[47],avg:+a[51]};
  }
  return table;
}
async function quotes(codes){
  let requests=[];
  for(let i=0;i<codes.length;i+=60)requests.push(get('https://qt.gtimg.cn/q='+codes.slice(i,i+60).join(','),'gb18030').then(parseQT));
  return Object.assign({},...await Promise.all(requests));
}
const kCache=new Map();
export async function candles(code,day){
  const sym=symbol(code), key=sym+day;
  if(kCache.has(key))return kCache.get(key);
  const d=(await get('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+sym+',day,,,40,qfq')).data?.[sym];
  const rows=(d?.qfqday||d?.day||[]).filter(a=>a.length>=6&&a[0]<day&&a.slice(1,6).every(valid))
    .map(([date,o,c,h,l,v])=>[date,+o,+c,+h,+l,v/(code.startsWith('688')?100:1)]);
  if(rows.length>=10)kCache.set(key,rows);
  return rows;
}
export async function minute(code,day){
  const sym=symbol(code);
  const d=(await get('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+sym)).data?.[sym]?.data;
  if(!d||cnDate(String(d.date))!==day)return [];
  const rows=(d.data||[]).map(line=>line.trim().split(/\s+/)).filter(([t,p,v,m])=>
    /^\d{4}$/.test(t)&&((t>='0930'&&t<='1130')||(t>='1300'&&t<='1500'))&&[p,v,m].every(n=>valid(n)&&n>0));
  if(!rows.length)return [];
  const [,price,volume,amount]=rows.at(-1),divisor=lotDivisor(code,volume,amount,price);
  return rows.map(([t,p,v,m])=>[t,+p,round(m/(v/divisor)/100),v/divisor]);
}
export function timeAt(i){
  let m=i<=135?555+i:780+i-136;
  return i<0||i>256?'':String(Math.floor(m/60)*100+m%60).padStart(4,'0');
}
const closingQuote=(q,day)=>q.day===day&&/^\d{6}$/.test(q.time)&&q.time>='150000';
const completeTrace=q=>q.trace?.at(-1)?.[0]==='1500'&&Math.abs(q.trace.at(-1)[1]-q.close)<.005;
export function validateClose(s,now=clock()){
  if(s.day>now.day||s.day===now.day&&now.hm<'1500'||s.stamp!=='1500'||s.marketTime!=='1500'||!closingQuote(s.index,s.day))
    throw Error('未收盘，不保存不完整数据');
  if(s.stocks.some(q=>!closingQuote(q,s.day))||
    s.stocks.length&&s.stocks.every(q=>!completeTrace(q)||q.bars.length<2))
    throw Error('个股收盘数据不全');
}
// Retain the last closing plans even when a candidate drops out of the live top ten.
export function closingPlans(previous,day){
  if(previous?.day===day)return previous.anchors||{};
  const anchors={};
  if(previous?.day<day&&previous.stamp==='1500'&&previous.marketTime==='1500'&&closingQuote(previous.index,previous.day)){
    for(const q of previous.stocks){
      if(!closingQuote(q,previous.day)||!completeTrace(q)||!(q.bars?.length>=11))continue;
      const plan=analyze(previous,q);
      if(plan.ma5!==null)anchors[q.code]={day:previous.day,anchor:plan.anchor,close:q.close};
    }
  }
  return anchors;
}
export async function collect(previous,now=clock()){
  const [z,pm,plate,em]=await Promise.all([short('ztlive_all'),short('pmlive'),short('platelive_1'),safe(get(east))]);
  const day=z.date;
  if(!/^20\d\d-\d\d-\d\d$/.test(day)||day>now.day||day<previous?.day||z.result!=='success'||day!==pm.date||day!==plate.date)throw Error('行情源日期不一致');
  const fields=['SZ','XD','ZT','DT','ZBJS'], ix=Math.min(...fields.map(k=>pm.now[k].findLastIndex(valid)));
  if(!timeAt(ix)||!fields.every(k=>valid(pm.now[k][ix])))throw Error('市场统计不完整');
  const [up,down,zt,dt,broken]=fields.map(k=>+pm.now[k][ix]);
  if(up+down<500||Math.min(up,down,zt,dt,broken)<0)throw Error('市场覆盖不足');
  const sectors=plate.plates.map(([id,name,strength,flow,n,pct],i)=>{
    const points=Object.entries(plate.series[id]?.value||{}).filter(([t,v])=>/^\d{4}$/.test(t)&&valid(v)).sort(([a],[b])=>a.localeCompare(b));
    return {name,rank:i+1,pct:valid(pct)?+pct:null,strength:+strength,flow:round(flow/1e8),n:+n,time:points.at(-1)?.[0],line:points.slice(15).map(a=>+a[1])};
  });
  const stamp=sectors[0]?.time;
  if(!stamp)throw Error('板块时标缺失');
  const live=now.live&&now.day===day;
  const sectorMap=new Map(sectors.map(s=>[s.name,s]));
  function groupInfo(name){
    const group=name?.trim()||'未分类',sec=sectorMap.get(group);
    return {group,groupRank:sec?.rank??999,groupPct:sec?.pct??null,groupTime:sec?.time};
  }
  const universe=new Map(), pool=z.list.filter(x=>/^\d{6}$/.test(x.code));
  for(const x of pool){
    universe.set(x.code,{...groupInfo(x.plate),
      boards:+x.lianban||0,reason:String(x.ztyy||x.concept||'').slice(0,90),fromEast:false});
  }
  const eastRows=new Map();
  for(const x of Array.isArray(em?.data?.diff)?em.data.diff:[]){
    if(!/^\d{6}$/.test(x.f12)||!valid(x.f124)||!x.f100||x.f100==='-')continue;
    const at=clock(x.f124*1000);
    if(at.day!==day||live&&!recent((now.ms-at.ms)/1000)||stamp==='1500'&&at.hm<'1500')continue;
    eastRows.set(x.f12,x.f100);
    if(!universe.has(x.f12))universe.set(x.f12,{...groupInfo(x.f100),boards:0,reason:'成交额前百 · '+x.f100,fromEast:true,eastTime:at.time.replaceAll(':','')});
  }
  const eastCount=eastRows.size;
  const baseline=previous?.baseline?.length?previous.baseline:focus;
  const baselineDay=previous?.baselineDay||'2026-12-18';
  const prior=previous?.day===day?previous.prior||[]:previous?.stocks.map(q=>[q.code,q.group])||[];
  for(const [code,group] of [...prior,...baseline]){
    if(!/^\d{6}$/.test(code)||universe.has(code))continue;
    universe.set(code,{...groupInfo(group),boards:0,
      reason:prior.some(p=>p[0]===code)?'上一期候选复查':baselineDay+' 成交额样本',fromEast:false});
  }
  const raw=await quotes(['sh000001',...Array.from(universe.keys(),symbol)]);
  const index=raw.sh000001;
  if(index?.day!==day||!(index.close>0))throw Error('指数与股票池日期不匹配');
  const all=[];
  for(const [code,meta] of universe){
    const q=raw[symbol(code)];
    if(q?.day!==day||!eligible(q)||!(q.amount>0&&q.volume>0))continue;
    if(live&&(!recent(age(now,day,q.time))||(meta.groupTime&&!recent(age(now,day,meta.groupTime)))))continue;
    all.push({...q,...meta});
  }
  if(all.length<Math.max(12,universe.size*.6))throw Error('个股报价覆盖不足');
  for(const q of all.filter(q=>q.groupPct===null)){
    const members=all.filter(p=>p.group===q.group);
    q.groupPct=round(members.reduce((v,p)=>v+p.change,0)/members.length);
    q.proxy=true;
  }
  const stocks=rank(all),warnings=[];
  if(!eastCount)warnings.push('即时成交额榜缺失，补充样本取自 '+baselineDay+'，报价仍按行情日核对');
  const update=eastCount>=90&&stamp==='1500';
  const anchors=stamp==='1500'?{}:closingPlans(previous,day);
  const s={prior,anchors,baseline:update?[...eastRows]:baseline,baselineDay:update?day:baselineDay,day,stamp,marketTime:timeAt(ix),up,down,zt,dt,broken,index,stocks,sectors:sectors.slice(0,8),warnings,
    count:all.length,eastCount,poolCount:pool.length,turnover:pm.now.DPLN.filter(valid).at(-1),
    history:pm.now.SZ.slice(0,ix+1).map((v,i)=>valid(v)&&valid(pm.now.XD[i])?+v-pm.now.XD[i]:null).filter(v=>v!==null),
    retrieved:Date.now()};
  const pending=[...stocks];
  async function worker(){
    while(pending.length){
      const q=pending.shift();
      const [bars,trace]=await Promise.all([safe(candles(q.code,day)),safe(minute(q.code,day))]);
      q.bars=[...(bars||[]),[day,q.open,q.close,q.high,q.low,q.volume]];
      q.trace=trace||[];
      if(anchors[q.code])q.carry=anchors[q.code];
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  if(stocks.some(q=>!q.trace.length||stamp==='1500'&&!completeTrace(q)))warnings.push('部分分时缺失或收盘价不符，对应计划不跨日沿用');
  if(stocks.some(q=>q.bars.length<11||Math.abs(q.bars.at(-2)[2]-q.prev)>=.015))warnings.push('部分历史不足或昨收不匹配，相关信号停用');
  return s;
}
