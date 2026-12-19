import {clock,climate,state,plans,defaults,round} from './engine.mjs';
import {collect} from './feeds.mjs';
import {draw,bindChart,spark,fmtTime,f,tone,signed} from './charts.mjs';
import {research,bindResearch} from './research.mjs';
import {esc,download,getJSON} from './utils.mjs';
const $=q=>document.querySelector(q),app=$('#app'),modal=$('#modal');
const read=(key,d)=>{try{return JSON.parse(localStorage.getItem('moon1.'+key))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem('moon1.'+k,JSON.stringify(v));return true}catch{return false}};
const nr=x=>x.toLocaleString('zh-CN',{maximumFractionDigits:2});
let notifyTimer;
function notify(t){$('#notice').textContent=t;clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>$('#notice').textContent='',3300)}
let s,latest,archive='',days=[],lib,err='',busy=false,view='day',selected='',config={...defaults,...read('config',{})},records=read('journal',[]),next=0,shown;
let route=()=>location.hash.slice(1)||'market';
function signals(snapshot){return plans(snapshot,config,clock(),!!archive||!!err||snapshot===fallback)}
let fallback;
const button=(id,t,cl='')=>'<button id="'+id+'" class="'+cl+'">'+t+'</button>';
const chip=(text,cls='')=>'<span class="chip '+cls+'">'+esc(text)+'</span>';
function metrics(d,cap){
 const m=climate(d);
 return `<div class="stats"><div class="stat"><div class="sub">上证指数 <span>沪</span></div><div class="row"><strong>${f(d.index.close)}</strong><b class="${tone(d.index.change)}">${signed(d.index.change)}</b></div><small>昨收 ${f(d.index.prev)}</small></div>
 <div class="stat"><div class="sub">涨跌分布 <span>上涨 ${(m.ratio*100).toFixed(1)}%</span></div><div class="meter"><i style="width:${m.ratio*100}%"></i><em></em></div><div class="between"><b class="up">${nr(d.up)} 涨</b><b class="down">${nr(d.down)} 跌</b></div></div>
 <div class="stat"><div class="sub">涨停 / 跌停</div><div class="row"><strong class="up">${d.zt}</strong><span class="muted">/</span><strong class="down">${d.dt}</strong></div><small>炸板 ${d.broken} · 封板率 ${(m.seal*100).toFixed(1)}%</small></div>
 <div class="stat"><div class="sub">市场广度 · 净上涨</div><div class="between"><strong class="${tone(d.up-d.down)}">${d.up-d.down}</strong>${spark(d.history)}</div><small>成交额 ${nr(+d.turnover)} 亿</small></div>
 <div class="stat"><div class="sub">模拟总仓上限</div><div class="row"><strong class="green">${m.cap}%</strong>${chip(m.label)}</div><small>已用 ${config.used}% · 新增 ${f(cap)}%</small></div></div>`;
}
function market(){
 const scroll=$('.stocklist')?.scrollTop||0;
 s=archive?shown:latest;
 if(!s){app.innerHTML='<div class="panel empty spaced"><h2>暂无可核对的行情</h2><p>请检查网络，资料库可独立使用。</p>'+button('refresh','重新连接')+'</div>';$('#refresh').onclick=refresh;return}
 const now=clock(),offline=!!archive||!!err||s===fallback;
 const phase=state(s,now,offline),live=phase==='盘中监测',pp=signals(s),m=climate(s);
 const ix=Math.max(0,s.stocks.findIndex(q=>q.code===selected));
 const q=s.stocks[ix],p=pp[ix];
 selected=q?.code||'';
 const total=pp.reduce((v,a)=>v+a.actual*a.hi/config.cash*100,0);
 const notes=[...(s.warnings||[])];
 if(err&&!archive)notes.unshift('刷新失败，已暂停触发。'+err);
 if(phase==='等待同日数据'||phase==='行情延迟')notes.unshift('时标滞后，当前不发出新增信号');
 const stage=archive?'历史回看':live?'盘中监测':s.stamp==='1500'?'收盘计划':'行情观察';
 app.innerHTML=`<div class="pagehead"><div><div class="row"><h1>${stage}</h1><span class="flag ${live?'':'alert'}">${phase}</span></div>
 <div class="note">${s.day}　${fmtTime(s.stamp)} 北京时间 · 核对 ${s.count} 只股票 · ${live?'约 30 秒刷新':'非触发状态，新增仓位为 0'}</div></div>
 <div class="controls"><select id="day" aria-label="选择复盘日期"><option value="">最新行情</option>${days.map(d=>'<option '+(archive===d?'selected':'')+'>'+d+'</option>').join('')}</select>
 ${button('export','导出计划')}${button('refresh',busy?'更新中…':archive?'返回最新':'↻　刷新行情','mainbtn')}</div></div>
 ${metrics(s,total)}
 ${notes.length?'<div class="strip">'+notes.map(esc).join('　·　')+'</div>':''}
 ${q?`<div class="board">
 <section class="panel listbox"><div class="phead"><h2>精选观察池</h2>${chip(s.stocks.length+' 只')}</div>
 <div class="cols"><span>标的 / 方向</span><span>最新价</span><span>涨幅</span><span>评分</span></div><div class="stocklist">
 ${s.stocks.map((a,i)=>`<button class="stock ${i===ix?'active':''}" data-idx="${i}" aria-pressed="${i===ix}"><div><strong>${esc(a.name)}</strong><small>${a.code} · ${esc(a.group.slice(0,6))}</small></div><span>${f(a.close)}</span><span class="${tone(a.change)}">${signed(a.change)}</span><span class="score">${a.score}</span>${pp[i].actual?'<strong class="span green">模拟触发 '+pp[i].actual+' 股</strong>':''}</button>`).join('')}</div>
 <div class="foot">每组最多 2 只，近涨停最多 5 只。评分代表筛选顺序，与胜率无关。</div></section>
 <div class="stack"><section class="panel quotes"><div class="quotehead">
 <div class="between"><div class="quote"><h2>${esc(q.name)}</h2><span class="muted">${q.code}</span>${chip(q.group)}</div><a href="https://quote.eastmoney.com/${q.code.startsWith('6')?'sh':'sz'}${q.code}.html" target="_blank" rel="noopener">行情 ↗</a></div>
 <div class="quote ${tone(q.change)}"><strong class="price">${f(q.close)}</strong><b>${signed(q.change)}</b><small>昨收 ${f(q.prev)}</small></div>
 <div class="qnums">${[['开盘',q.open],['最高',q.high],['最低',q.low],['成交额',q.amount]].map(([k,v],i)=>'<div><small>'+k+'</small><b>'+f(v)+(i===3?' 亿':'')+'</b></div>').join('')}</div>
 <div class="between"><div class="tabs"><button data-view="day" class="${view==='day'?'active':''}">日 K</button><button data-view="minute" class="${view==='minute'?'active':''}">分时</button></div>
 <div class="legend"><i style="color:${view==='day'?'#4878a1':'#b3843a'}">${view==='day'?'MA5':'均价'}</i><i class="gold">观察带</i></div></div></div>
 ${draw(q,p,view)}</section>
 <section class="panel logic"><div class="phead"><h2>为什么入选</h2><a href="#rules">查看规则 ↗</a></div>
 <div class="chain"><div class="factors">${q.factors.map((v,i)=>['方向','容量','相对强度','承接','延续'][i]+' '+v+'/'+[25,25,20,20,10][i]).join('　')}</div>
 <div class="weights">${q.factors.map((v,i)=>'<i style="width:'+v+'%;opacity:'+(1-i*.14)+'"></i>').join('')}</div>
 ${[
 ['先看市场能承受多少风险',`上涨占比 ${f(m.ratio*100)}%，封板率 ${f(m.seal*100)}%，指数 ${signed(s.index.change)}。按规则将组合仓位上限设为 ${m.cap}%。`],
 ['再看同方向是否有人跟随',`${q.group}有 ${q.peer} 只达标强股（含符合条件的本股）。${q.proxy?'样本组均涨跌':'板块涨跌'} ${signed(q.groupPct)}，本股相差 ${f(q.rel)} 个百分点。来源标记为「${q.reason||q.group}」。`],
 ['检验成交和强度',`成交额 ${f(q.amount)} 亿，换手 ${f(q.turn)}%，日内均价 ${f(q.avg)} 元，前五日收盘均价 ${f(p.ma5)} 元。${q.boards?'行情标记 '+q.boards+' 连板。':''}${q.room<=.5?'接近涨停，暂不假设可以买到。':''}`],
 ['等待触发，条件变坏就取消',`${p.carry?'沿用 '+p.carry.day+' 收盘观察带。':'采用本期价格动态计算观察带。'}若同组转弱、跌破失效线或高于区间，放弃当前入场。若已有可卖旧仓，跌破失效线时评估退出，达到第一目标分批减仓，第二目标退出余仓。`]
 ].map(([a,b],i)=>'<div class="step"><b>0'+(i+1)+'</b><div><h3>'+a+'</h3><p>'+esc(b)+'</p></div></div>').join('')}</div></section>
 </div>
 <div class="stack"><section class="panel plan"><div class="planhead"><div class="between"><h2>${p.mode} · 模拟计划</h2>${chip(p.status)}</div>
 <div class="row"><strong>${f(p.actual*p.hi/config.cash*100)}%</strong>当前新增 · ${p.actual} 股</div>
 ${p.actual?'<p>本轮信号风险 ¥'+nr(p.actualRisk)+'</p>':''}<p>单独满足条件时，上限 ${f(p.size)}% · ${p.shares} 股</p></div>
 <div class="levels"><div class="span"><small>${live?'盘中':'参考'}买入区间 / 元</small><strong>${f(p.lo)} – ${f(p.hi)}</strong></div>
 <div><small>计划失效价</small><strong class="down">${f(p.stop)}</strong></div><div><small>单票上限风险</small><strong>¥${nr(p.risk)}</strong></div>
 <div><small>分批减仓价</small><strong class="up">${f(p.sell1)}</strong></div><div><small>余仓退出价</small><strong class="up">${f(p.sell2)}</strong></div></div>
 <div class="pad"><div class="between"><h3>入场条件</h3><small>${p.gates.filter(g=>g[1]).length} / ${p.gates.length} 通过</small></div>
 <div class="checks">${p.gates.map(([k,v])=>'<div><b class="tick '+(v?'yes':'')+'">'+(v?'✓':'·')+'</b>'+k+'</div>').join('')}</div>
 ${button('record','记入模拟记录','mainbtn wide')}</div>
 <div class="foot">按 ¥${nr(config.cash)} 模拟，单笔预算 ¥${nr(p.budget)}。当日新买普通 A 股受 T+1 约束，次日跳空或跌停可能使亏损超出预算。</div></section>
 <section class="panel sectors"><div class="phead"><h2>板块强度榜</h2><small>走势 / 涨跌幅</small></div>${s.sectors.slice(0,5).map(a=>`<div class="sector"><div><b>${esc(a.name)}</b><small>强度 ${a.strength}</small></div>${spark(a.line)}<strong class="${tone(a.pct)}">${signed(a.pct)}</strong></div>`).join('')}<div class="foot">短线侠板块强度排序，涨跌幅单列。强度高的板块也可能收跌。</div></section>
 </div></div>`:'<div class="panel empty"><h2>当前没有符合条件的候选</h2>保留现金，等待方向与成交改善。</div>'}
 <details class="panel bottomline"><summary>数据时间与覆盖范围</summary>
 <p>触板池 ${s.poolCount} 只，即时成交额榜 ${s.eastCount} 只，补充前期样本后按代码去重。最终 ${s.count} 只取得同日报价，非全市场逐股扫描。市场广度来自短线侠全市场统计。</p>
 <p>市场 ${fmtTime(s.marketTime)} · 主题 ${fmtTime(s.stamp)} · 指数 ${fmtTime(s.index.time)} · 当前股票 ${q?fmtTime(q.time):'—'}。报价为腾讯财经，日 K 为前复权历史与当日报价。收盘后供应商时标可晚于 15:00。估算按模拟区间上沿，多个计划不叠加。任一网络中断、切至后台或锁屏均可能影响刷新。</p></details>`;
 $('#refresh').disabled=busy;
 $('#refresh').onclick=()=>{archive='';shown=null;market();refresh()};
 $('#day').onchange=async e=>{
    const d=e.target.value;
    try{const snap=d?await getJSON('data/daily/'+d+'.json'):null;
      if(route()!=='market')return;
      archive=d;shown=snap;selected='';market();
    }catch{notify('该日归档不可用')}
 };
 $('#export').onclick=()=>download(s.day+'-计划',[['日期','状态','代码','名称','方向','评分','最新价','触发条件','买入下界','买入上界','失效','减仓','余仓退出','单票独立上限股数','本轮模拟新增股数','仍需满足'],...s.stocks.map((a,i)=>{const v=pp[i];return [s.day,phase,a.code,a.name,a.group,a.score,a.close,v.mode,v.lo,v.hi,v.stop,v.sell1,v.sell2,v.shares,v.actual,v.gates.filter(g=>!g[1]).map(g=>g[0]).join(' / ')]})]);
 if(!q)return;
 $('.stocklist').scrollTop=scroll;
 document.querySelectorAll('[data-idx]').forEach(el=>el.onclick=()=>{selected=s.stocks[+el.dataset.idx].code;market()});
 document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{view=el.dataset.view;market()});
 $('#record').onclick=()=>record(s,q,p);bindChart(q,view);
}
function showForm(title,body,submit,callback){
 $('#content').innerHTML='<form><div class="between"><h2>'+title+'</h2><button type="button" class="plain" aria-label="关闭">✕</button></div>'+body+'<button class="mainbtn">'+submit+'</button></form>';
 $('#content .plain').onclick=()=>modal.close();
 $('#content form').onsubmit=e=>{e.preventDefault();callback(Object.fromEntries(new FormData(e.target)));modal.close()};
 modal.showModal();
}
$('#risk').onclick=()=>showForm('模拟仓位设置',[
 ['cash','模拟本金（元）',1000,100000000,1],['risk','单笔风险预算（%）',.05,2,.05],['cap','单票仓位上限（%）',1,30,1],['used','已有仓位（%）',0,100,.1]
 ].map(([k,t,min,max,step])=>`<label>${t}<input type="number" min="${min}" max="${max}" step="${step}" name="${k}" value="${Number(config[k])}" required></label>`).join('')+
 '<p class="note">仅保存在本机。已有仓位请按实际情况填写，模拟记录不会改变它。组合上限随市场变化，单票按更小的额度计算。</p>','应用设置',data=>{
 config=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,+v]));if(!save('config',config))notify('本次有效，浏览器未允许保存');render()
});
function record(d,q,p){
 showForm('记录模拟判断',`<p>${esc(q.name)}　${q.code} · ${d.day}<br>观察 ${f(p.lo)}–${f(p.hi)}，失效 ${f(p.stop)}<br>本轮模拟新增 ${p.actual} 股，${p.status}</p>
 <label>判断<select name="decision"><option>继续观察</option><option>放弃计划</option><option>复盘旧仓</option>${p.actual?'<option>模拟触发</option>':''}</select></label>
 <label>判断理由或盘后复盘<textarea maxlength="1000" name="memo" placeholder="什么情况会改变你的判断？"></textarea></label><p class="note">只保留本机决策快照，不发送委托。</p>`,'保存记录',data=>{
 const row={date:d.day,time:fmtTime(d.stamp),code:q.code,name:q.name,score:q.score,band:f(p.lo)+'–'+f(p.hi),stop:p.stop,targets:p.sell1+' / '+p.sell2,shares:p.actual,status:p.status,...data};
 records.unshift(row);notify(save('journal',records)?'已保存到模拟记录':'当前浏览器无法持久保存');
 });
}
function journal(){
 const keys=['date','time','name','code','score','status','band','stop','targets','shares','decision','memo'];
 const fields=['行情日','时刻','名称','代码','评分','信号','观察带','失效','目标','模拟新增股数','判断','笔记'];
 app.innerHTML='<div class="pagehead"><div><h1>模拟记录</h1><p class="lead">记录当时的判断和计划。仅保存在此设备的浏览器，模拟新增股数表示记录时的信号。</p></div>'+button('logexport','导出 CSV')+'</div>'+
 (records.length?'<div class="sheet"><table><thead><tr>'+fields.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+records.map((r,i)=>'<tr>'+keys.map(k=>'<td class="'+(k==='memo'?'wraptext':'')+'">'+esc(r[k])+'</td>').join('')+'<td><button data-edit="'+i+'">补记</button></td></tr>').join('')+'</tbody></table></div>':'<div class="panel empty"><h2>还没有记录</h2><p>在个股计划里选择「记入模拟记录」，可以保存当时的观察带、失效价和判断。</p><a href="#market">查看行情与计划 →</a></div>');
 $('#logexport').onclick=()=>download('模拟记录',[fields,...records.map(r=>keys.map(k=>r[k]))]);
 document.querySelectorAll('[data-edit]').forEach(el=>el.onclick=()=>{const r=records[+el.dataset.edit];
 showForm('补充复盘 · '+esc(r.name),'<textarea name="memo" maxlength="1000">'+esc(r.memo)+'</textarea>','保存',d=>{r.memo=d.memo;save('journal',records);journal()})});
}
function render(){
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+route()));
 if(route()==='journal')journal();
 else if(['library','rules','trades'].includes(route())){
   if(lib){app.innerHTML=research(route(),lib);bindResearch(route(),lib)}
   else app.innerHTML='<div class="empty">资料暂未就绪，请刷新网页。</div>';
 }else market();
}
async function refresh(){
 if(busy||archive)return;
 busy=true;
 if($('#refresh')){$('#refresh').disabled=true;$('#refresh').textContent='更新中…'}
 try{
   const snap=await collect(latest);
   if(latest&&snap.day===latest.day&&snap.stamp<latest.stamp)throw Error('行情时间回退');
   latest=snap;err='';
   if(snap.marketTime==='1500'&&snap.stamp==='1500')save('last',snap);
 }catch(e){err=e.message||'行情源不可用'}
 finally{busy=false;next=Date.now()+(clock().poll?30000:180000);if(route()==='market'&&!archive)market()}
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0)});
const cache=read('last',null);
const [a,b,c]=await Promise.all(['data/latest.json','data/days.json','data/library.json'].map(u=>getJSON(u).catch(()=>null)));
days=b||[];lib=c;latest=fallback=cache?.day>a?.day||!a?cache:a;
render();refresh();
let lastPhase='',lastSignal='';
function tick(){
 const n=clock();$('#clock').textContent=n.time+' 北京';
 if(!document.hidden&&!archive&&!busy&&Date.now()>next)refresh();
 if(s&&route()==='market'&&!archive){
  const phase=state(s,n,!!err||s===fallback);
  const sig=phase==='盘中监测'?signals(s).map(p=>[p.status,p.actual,p.gates.map(a=>+a[1]).join('')].join('/')).join('|'):'';
  if(lastPhase!==phase||sig!==lastSignal)market();
  lastSignal=sig;
  lastPhase=phase;
 }
}
setInterval(tick,1000);tick();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(!archive&&clock().poll)refresh()}});
