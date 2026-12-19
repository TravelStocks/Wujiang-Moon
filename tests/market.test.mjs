import test from 'node:test';
import assert from 'node:assert/strict';
import {clock,climate,analyze,plans,rank,defaults,state} from '../engine.mjs';
import {minute,parseQT,timeAt,closingPlans,validateClose,collect} from '../feeds.mjs';

const day='2026-12-18';
const at=t=>clock(Date.parse(day+'T'+t+'+08:00'));
const now=at('10:00:30');
function sample(){
  const index={day,time:'100015',change:.8};
  const bars=['04','07','08','09','10','11','14','15','16','17'].map(d=>['2026-12-'+d,9.4,9.5,9.6,9.3,5000]);
  const trace=[['0958',9.98,10,5000],['0959',10,10,5150],['1000',10.02,10,5300]];
  const q={day,time:'100015',code:'600001',name:'测试甲',group:'甲组',groupRank:1,groupPct:1,amount:32,
    close:10.02,prev:9.5,high:10.10,low:9.5,open:9.7,limit:10.45,avg:10,change:5.47,bars,trace};
  const stocks=rank([q,{...q,code:'600002',name:'测试乙'}]);
  return {day,stamp:'1000',marketTime:'1000',index,up:3000,down:1000,zt:60,dt:5,broken:15,stocks};
}
const signal=s=>plans(s,defaults,now)[0];

test('行情时段按上海时间，连续竞价以外和历史模式不发信号',()=>{
  const s=sample();
  assert.equal(signal(s).ready,true);
  assert.deepEqual([0,15,135,136,256,257].map(timeAt),['0915','0930','1130','1300','1500','']);
  for(const t of ['09:25:00','11:30:00','12:50:00','14:57:00','15:00:00','16:00:00']){
    assert.equal(at(t).live,false);
    assert.ok(plans(s,defaults,at(t)).every(p=>!p.ready&&p.actual===0));
  }
  assert.equal(clock(now.ms+86400000).live,false);
  assert.equal(state(s,now,true),'历史快照');
  assert.equal(plans(s,defaults,now,true)[0].actual,0);
});

test('日期、指数、市场、板块、同组样本、个股或成交榜报价过期时停用',()=>{
  for(const mutate of [
    s=>s.day='2026-12-17',s=>s.index.day='2026-12-17',s=>s.index.time='095700',
    s=>s.marketTime='0957',s=>s.stamp='0957',s=>s.stocks[0].time='095700',
    s=>s.stocks[0].day='2026-12-17',s=>s.stocks[0].peerTime='095700',
    s=>s.stocks[0].groupTime='0957',s=>Object.assign(s.stocks[0],{fromEast:true,eastTime:'095700'}),
    s=>s.stocks[0].bars.at(-1)[2]=8,s=>s.stocks[0].bars.pop(),s=>s.stocks[0].room=.5,
    s=>s.stocks[0].trace=[],s=>s.stocks[0].peer=1,s=>s.stocks[0].group='未分类'
  ]){
    const s=sample();mutate(s);
    assert.equal(signal(s).actual,0,String(mutate));
  }
});

test('连续三分钟要求同场、有新增成交且时间连续，午后重新累计',()=>{
  const s=sample(),q=s.stocks[0];
  q.trace[0][0]='0957';
  assert.equal(signal(s).actual,0);
  q.trace[0][0]='0958';q.trace[1][3]=5000;
  assert.equal(signal(s).actual,0);
  s.stamp=s.marketTime='1301';
  s.index.time=q.time=q.peerTime='130115';
  q.trace=[['1130',9.98,10,5000],['1300',10,10,5010],['1301',10.02,10,5250]];
  assert.equal(plans(s,defaults,at('13:01:30'))[0].actual,0);
  s.stamp=s.marketTime='1302';
  s.index.time=q.time=q.peerTime='130215';
  q.trace.push(['1302',10.02,10,5300]);
  assert.ok(plans(s,defaults,at('13:02:30'))[0].actual>0);
});

test('仓位按组合分配，同组只选一只，余量不足时实际风险和金额同步缩小',()=>{
  const s=sample(),q=s.stocks[0];
  s.stocks.push({...q,code:'600003',group:'乙组'},{...q,code:'600004',group:'丙组'});
  const cfg={...defaults,used:18},p=plans(s,cfg,now);
  assert.equal(p[1].status,'同组已选');
  assert.equal(p[1].actual,0);
  assert.equal(p[1].ready,false);
  assert.ok(p[2].actual>0&&p[2].actual<p[2].shares);
  assert.ok(p[2].actualRisk<p[2].risk);
  assert.equal(p[3].actual,0);
  assert.ok(p.reduce((sum,v)=>sum+v.actualAmount,0)<=12000);
  assert.ok(p.every(v=>v.actual%100===0&&v.actualRisk<=v.budget));
  for(const bad of [{used:-1},{used:30},{risk:0},{cash:0},{cap:0},{cash:Infinity}]){
    assert.ok(plans(s,{...defaults,...bad},now).every(v=>!v.actual));
  }
  assert.equal(analyze(s,{...q,code:'688001'},{...defaults,cap:1.5},now).shares,0);
  assert.equal(analyze(s,q,{...defaults,cap:1.5},now).shares,100);
});

test('分组强度剔除风险股票，弱市及无效市场数据停止开仓',()=>{
  const s=sample(),[q,p]=s.stocks;
  const ranked=rank([q,{...p,name:'*ST测试'},{...p,code:'600005',group:'乙组'}]);
  assert.equal(ranked.length,2);
  assert.equal(ranked[0].peer,1);
  for(const weak of [{dt:100},{up:1},{zt:0},{index:{...s.index,change:-2}},{broken:NaN}]){
    assert.equal(climate({...s,...weak}).cap,0);
    assert.equal(signal({...s,...weak}).actual,0);
  }
});

test('昨收锚价在候选出榜重入后保留，昨收变化和残缺计划不沿用',()=>{
  const s=sample(),prev=sample(),q=prev.stocks[0];
  prev.day=prev.index.day=q.day='2026-12-17';
  prev.index.time=q.time='150015';
  prev.marketTime=prev.stamp='1500';
  q.trace=[['1500',9.5,9.4,5000]];q.close=9.5;q.avg=9.4;
  q.bars.unshift(['2026-12-03',9.4,9.5,9.6,9.3,5000]);
  const anchors=closingPlans(prev,day);
  assert.equal(anchors[q.code].anchor,9.4);
  const next=closingPlans({day,stocks:[],anchors},day);
  assert.equal(next[q.code].anchor,9.4);
  const r=s.stocks[0];r.carry=next[q.code];
  assert.equal(analyze(s,r).anchor,9.4);
  r.prev=9.6;
  assert.equal(analyze(s,r).carry,null);
  q.trace=[];
  assert.deepEqual(closingPlans(prev,day),{});
});

test('收盘归档不接纳集合竞价价格、旧分时或提前归档',()=>{
  const s=sample();s.stamp=s.marketTime='1500';s.index.time='150003';
  for(const q of s.stocks){q.time='150015';q.trace=[['1500',q.close,q.avg,9000]]}
  const close=at('15:01:00');
  assert.doesNotThrow(()=>validateClose(s,close));
  assert.throws(()=>validateClose(s,at('14:59:00')));
  s.stocks[1].time='145800';
  assert.throws(()=>validateClose(s,close));
  s.stocks[1].time='150010';s.stocks[0].trace=[];
  s.stocks[1].trace[0][0]='1459';
  assert.throws(()=>validateClose(s,close));
});

test('分时与报价统一使用手，科创板和主板均价一致，日期不符剔除',async t=>{
  const qty={'sh688001':15000,'sh600001':150};
  t.mock.method(globalThis,'fetch',async url=>{
    const sym=new URL(url).searchParams.get('code');
    return Response.json({data:{[sym]:{data:{date:'20261218',data:['1000 20 '+qty[sym]+' 300000']}}}});
  });
  for(const [sym,v] of Object.entries(qty)){
    const code=sym.slice(2);
    assert.deepEqual(await minute(code,day),[['1000',20,20,150]]);
    assert.deepEqual(await minute(code,'2026-12-17'),[]);
    const a=Array(52).fill('0');
    Object.assign(a,{1:'样本',2:code,3:20,4:19,5:19,30:'20261218100000',32:5,33:20,34:19,36:v,37:30,47:20.9,51:20});
    assert.equal(parseQT('v_'+sym+'="'+a.join('~')+'";')[sym].volume,150);
  }
});

test('仅少数报价返回时拒绝把残缺样本视为正常市场',async t=>{
  const codes=Array.from({length:50},(_,i)=>'600'+String(i).padStart(3,'0'));
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('ztlive_all'))return Response.json({date:day,result:'success',list:[]});
    if(url.includes('pmlive'))return Response.json({date:day,now:{SZ:[3000],XD:[1200],ZT:[50],DT:[5],ZBJS:[10],DPLN:[100]}});
    if(url.includes('platelive'))return Response.json({date:day,plates:[[1,'甲组',1,1,1,1]],series:{1:{value:{1000:1}}}});
    if(url.includes('qt.gtimg.cn')){
      const lines=['000001',...codes.slice(0,12)].map(code=>{
        const q=Array(52).fill('0');
        Object.assign(q,{1:'A',2:code,3:20,4:19,5:19,30:'20261218100000',32:5,33:20,34:19,36:150000,37:30000,47:20.9,51:20});
        return 'v_sh'+code+'="'+q.join('~')+'";';
      });
      return new Response(lines.join(''));
    }
    return Response.json({});
  });
  await assert.rejects(collect({day,baseline:codes.map(c=>[c,'甲组'])},now),/覆盖不足/);
});
