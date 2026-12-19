// Pure model. Only the caller owns data acquisition and wall time.
export const round = x => Math.round((x + 1e-9)*100)/100;
export const pct = (a,b) => 100*(a/b-1);
export const mean = a => a.reduce((s,v)=>s+v,0)/a.length;
export const defaults = {cash:100000,risk:0.4,cap:12,used:0};
export function clock(ms=Date.now()){
  const d=new Date(ms+28800000), iso=d.toISOString(), h=iso.slice(11,19);
  const hm=h.slice(0,5).replace(':',''), weekday=d.getUTCDay()%6!==0;
  const live=weekday && ((hm>='0930'&&hm<'1130')||(hm>='1300'&&hm<'1457'));
  const poll=weekday && ((hm>='0925'&&hm<='1131')||(hm>='1259'&&hm<='1505'));
  return {ms,day:iso.slice(0,10),time:h,hm,live,poll,weekday};
}
export function age(now,day,stamp){
  if(typeof stamp!=='string'||!/^(?:[01]\d|2[0-3])[0-5]\d([0-5]\d)?$/.test(stamp)) return Infinity;
  return (now.ms-Date.parse(day+'T'+stamp.slice(0,2)+':'+stamp.slice(2,4)+':'+(stamp.slice(4)||'00')+'+08:00'))/1000;
}
export const recent = n => n>=-20 && n<=150;
export function state(s,now=clock(),offline=false){
  if(offline)return '历史快照';
  if(now.day!==s.day)return now.poll?'等待同日数据':'休市复盘';
  if(!now.live)return now.hm>='1500'?'收盘复盘':now.hm>='1457'?'收盘竞价':now.hm>='1130'&&now.hm<'1300'?'午间休市':'盘前观察';
  if((s.index.day&&s.index.day!==s.day)||!recent(age(now,s.day,s.stamp))||!recent(age(now,s.day,s.index.time))||!recent(age(now,s.day,s.marketTime)))return '行情延迟';
  return '盘中监测';
}
export function climate(s){
  if(![s.up,s.down,s.zt,s.dt,s.broken].every(n=>Number.isFinite(n)&&n>=0)||!Number.isFinite(s.index.change)||s.up+s.down===0)
    return {ratio:0,seal:0,cap:0,label:'暂停开仓'};
  const ratio=s.up/(s.up+s.down),seal=s.zt/(s.zt+s.broken||1);
  const cap=ratio<.28||s.dt>Math.max(10,s.zt)||s.index.change<=-2||seal<.38?0:
    ratio>=.55&&seal>=.65&&s.zt>2*s.dt?30:ratio>=.42&&seal>=.5?20:10;
  return {ratio,seal,cap,label:({0:'暂停开仓',10:'防守观察',20:'审慎试仓',30:'积极跟踪'})[cap]};
}
export function eligible(q){
  return /^(60[0135]|688|00[0123]|30[01])\d{3}$/.test(q.code)&&!!q.name&&!/ST|退|^[NC]|^XD|^DR|^XR/i.test(q.name)
    &&[q.amount,q.change,q.close,q.open,q.high,q.low,q.limit,q.prev,q.avg].every(Number.isFinite)
    &&q.low>0&&q.close>=q.low&&q.close<=q.high&&q.open>=q.low&&q.open<=q.high
    &&q.prev>0&&q.limit>q.prev&&q.close<=q.limit&&q.avg>=q.low-.02&&q.avg<=q.high+.02;
}
export function rank(stocks){
  const out=[];
  const valid=stocks.filter(eligible);
  for(const q of valid){
    if(q.amount<3||q.change<1.5||q.high<=q.low)continue;
    const room=pct(q.limit,q.close);
    // Include the candidate itself when it meets the same strength threshold.
    const peer=valid.filter(p=>p.group===q.group&&p.change>=2&&p.amount>=2);
    const peerTime=peer.map(p=>p.fromEast&&p.eastTime<p.time?p.eastTime:p.time).sort().at(-2);
    const peers=peer.length,rel=round(q.change-(q.groupPct??0));
    const theme=Math.min(18,peers*6)+(q.groupRank<=12?7:0);
    const flow=Math.min(25,Math.round(6*Math.log2(1+q.amount/3)));
    const strength=Math.min(20,Math.max(0,Math.round(rel*2.5)));
    const closePos=(q.close-q.low)/(q.high-q.low);
    const support=Math.round(12*closePos)+(q.close>=q.avg?8:0);
    const continuity=Math.min(10,Math.max(0,Math.round((q.boards||0)*3+(q.close>q.open?4:0))));
    const score=theme+flow+strength+support+continuity;
    out.push({...q,score,peer:peers,peerTime,rel,room,factors:[theme,flow,strength,support,continuity]});
  }
  const included=Object.create(null),result=[];
  // Keep room for pullbacks even when limit-ups dominate.
  let sealed=0;
  for(const q of out.sort((a,b)=>b.score-a.score||b.amount-a.amount||a.code.localeCompare(b.code))){
    if(q.room<=.5&&sealed>=5)continue;
    if((included[q.group]||0)>=2)continue;
    included[q.group]=(included[q.group]||0)+1;
    if(q.room<=.5)sealed++;
    result.push(q);if(result.length===10)break;
  }
  return result;
}
export function analyze(s,q,config=defaults,now=clock(),offline=false){
  const phase=state(s,now,offline),live=phase==='盘中监测';
  const market=climate(s),bars=q.bars||[],prior=bars.filter(b=>b[0]<s.day);
  const enough=prior.length>=10&&Math.abs(prior.at(-1)[2]-q.prev)<.015;
  const ma5=enough?mean(prior.slice(-5).map(b=>b[2])):null;
  const momentum=q.boards>0||q.change>=6;
  // Freeze a prior closing plan only if its close matches today's reference price.
  const carry=q.carry&&q.carry.day===prior.at(-1)?.[0]&&Math.abs(q.carry.close-q.prev)<.005?q.carry:null;
  const anchor=carry?carry.anchor:round(momentum?q.avg*.65+q.close*.35:q.avg);
  const lo=round(anchor*.996), hi=round(anchor*1.006), stop=round(lo*.967);
  const sell1=round(hi+1.5*(hi-stop)),sell2=round(hi+2.5*(hi-stop));
  // The 13:00 sample can repeat 11:30. Never bridge the lunch break or a gap.
  const start=now.hm>='1300'?'1300':'0930';
  const trace=(q.trace||[]).slice(-10).filter(p=>p[0]>=start&&p[0]<=now.hm&&age(now,s.day,p[0])<600);
  const last=trace.at(-1),last3=trace.slice(-3);
  const touch=trace.some(p=>p[1]>=lo&&p[1]<=hi);
  const fresh=q.day===s.day&&recent(age(now,s.day,q.time))&&!!last&&recent(age(now,s.day,last[0]))
    &&(!q.peerTime||recent(age(now,s.day,q.peerTime)))&&(!q.groupTime||recent(age(now,s.day,q.groupTime)));
  const inside=q.close>=lo&&q.close<=hi;
  const consecutive=last3.length===3&&last3.every((p,i)=>p[3]>0&&(!i||
    (age(now,s.day,last3[i-1][0])-age(now,s.day,p[0])===60&&p[3]>last3[i-1][3])));
  const recovery=consecutive&&last[1]>last3[0][1]&&last[1]>=q.avg&&q.close>=q.avg;
  const gates=[
    ['市场允许新增仓位',market.cap>0],
    ['强度分 ≥ 52，同组强股 ≥ 2（含达标本股）',q.score>=52&&q.peer>=2&&!!q.group&&q.group!=='未分类'],
    ['历史充足、昨收匹配且站上前五日均价',enough&&q.close>=ma5],
    ['同日连续竞价、行情新鲜',live&&fresh&&(!q.fromEast||recent(age(now,s.day,q.eastTime)))],
    ['留有成交空间，未封涨停',q.room>.5],
    ['十分钟内触带，现价仍在区间',inside&&touch],
    ['三分钟回升，站上日内均价',recovery]
  ];
  const ready=gates.every(g=>g[1]),qualified=gates.slice(0,3).every(g=>g[1]);
  const validConfig=[config.cash,config.cap,config.used,config.risk].every(Number.isFinite)
    &&config.cash>0&&config.risk>0&&config.used>=0&&config.cap>0;
  const allowed=validConfig?Math.max(0,Math.min(config.cap,market.cap-config.used)):0;
  const maxCash=config.cash*allowed/100;
  const budget=config.cash*config.risk/100;
  const riskUnit=hi-stop+hi*.003;
  const units=Math.floor(Math.min(maxCash/hi,budget/riskUnit,100000)/100)*100;
  const shares=qualified&&units>=(q.code.startsWith('688')?200:100)?units:0;
  const amount=round(shares*hi), size=shares?round(100*amount/config.cash):0;
  const status=!qualified?'仅观察':!shares?'仓位受限':!live?'等盘中确认':!gates[3][1]?'数据待更新':
    q.room<=.5?'封板不追':q.close<=stop?'本轮失效':q.close>hi?'等待回踩':ready?'条件满足':'等待承接';
  return {phase,market,lo,hi,anchor,stop,sell1,sell2,status,ready:ready&&shares>0,gates,
    shares,size,amount,budget,risk:round(shares*riskUnit),ma5,mode:momentum?'强势回踩':'均价收复',carry,qualified};
}
// Allocate portfolio headroom once, in rank order. Replaces each tick, never adds to earlier ticks.
export function plans(s,config=defaults,now=clock(),offline=false){
  let used=config.used;
  const groups=new Set();
  return s.stocks.map(q=>{
    const p=analyze(s,q,config,now,offline),same=groups.has(q.group);
    const live=analyze(s,q,{...config,used},now,offline);
    p.actual=p.ready&&!same?live.shares:0;
    if(p.actual){used+=p.actual*p.hi/config.cash*100;groups.add(q.group)}
    if(p.ready&&!p.actual)p.status=same?'同组已选':'总仓受限';
    p.ready=p.actual>0;
    p.actualAmount=p.actual?live.amount:0;
    p.actualSize=p.actual?live.size:0;
    p.actualRisk=p.actual?live.risk:0;
    return p;
  });
}
