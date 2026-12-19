import {esc as e,download} from './utils.mjs';
const link=(url,title)=>'<a href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(title)+' ↗</a>';
const tag=t=>'<span class="chip">'+e(t)+'</span>';
const ts=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
const heading=(title,desc)=>'<div class="pagehead"><div><h1>'+title+'</h1><p class="lead">'+desc+'</p></div></div>';
const options=list=>list.map(t=>'<option>'+e(t)+'</option>').join('');
const table=(labels,body)=>'<div class="sheet"><table><thead><tr>'+labels.map(x=>'<th>'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div>';
const urlFor=(src,t)=>src.url+(t?'?t='+t:'');
const filterBar=(list,placeholder)=>'<div class="tools"><input id="query" type="search" placeholder="'+placeholder+'" aria-label="'+placeholder+'"><select aria-label="分类" id="filter"><option value="">全部分类</option>'+options(list)+'</select><span id="count" class="muted"></span><button class="mainbtn" id="csv">导出 CSV</button></div><div id="results"></div>';
function sourceCard(s,feature=false){
 return `<article class="doc ${feature?'featured':''}"><div class="row">${tag(s.category)}<small>${e(s.level)}</small></div>
 <h3>${e(s.title)}</h3><p>${e(s.note)}</p>
 <div class="tagrow">${link(s.url,s.category==='视频'?'打开视频':'打开来源')}${s.image?link(s.image,'查看截图'):''}</div></article>`;
}
export function research(route,l){
 const ref=Object.fromEntries(l.sources.map(s=>[s.id,s]));
 if(route==='library')return heading('视频与原文',`共 ${l.sources.length} 个来源条目，含 ${l.sources.filter(s=>s.category==='视频').length} 条视频链接。已抽帧核对两条参考视频，其他视频按公开标题、页面或检索摘要编目。部分剪辑同源，标题中的收益数字未经审计。`)+
 '<div class="grid two">'+sourceCard(ref.v1,true)+sourceCard(ref.v2,true)+'</div><h2 class="spaced">参考视频时间索引</h2><div class="panel">'+
 l.chapters.map(([t,title,note,id='v2'])=>'<details><summary>'+ts(t)+'　'+e(title)+'</summary><p>'+e(note)+'　'+link(urlFor(ref[id],t),'定位画面')+'</p></details>').join('')+
 '</div><h2 class="spaced">公开资料目录</h2>'+filterBar(['视频','文章','赛事与截图','署名发帖','赛事代发署名总结','待核验'],'搜索标题、发布者、日期或关键词');
 if(route==='trades')return heading('交割单研究',`${l.trades.length} 条观察，含 ${l.trades.filter(x=>x.kind==='视频分笔').length} 行视频分笔。按来源保留，同一事件可能在视频、赛事报道和截图中多次出现。没有取得完整券商流水，无法据此计算总收益或胜率。`)+
 '<div class="grid"><article class="doc"><h3>海格通信 · 接回后卖不掉</h3><p>1 月 14 日以 26.62 元接回 22.29 万股。按画面所示 1 月 20 日 18.76 元退出，价差损失约 175.20 万元，未计费用。连续跌停会使预设止损无法执行。</p><div class="tagrow">'+link(urlFor(ref.v2,324),'05:24 接回')+link(urlFor(ref.v2,332),'05:32 卖出')+'</div></article>'+
 '<article class="doc"><h3>中船特气 · 四笔不能代表全仓</h3><p>7 月 21 日 09:50 至 10:02，末四笔显示价从 170.369 元降至 162.16 元。这些记录只能说明分批参与，缺少完整初始仓位和风险预算。</p><div class="tagrow">'+link(urlFor(ref.v2,910),'15:10 末四笔')+link(ref.m2.url,'赛事总结')+'</div></article>'+
 '<article class="doc"><h3>常山北明 · 净增与成交</h3><p>12 月 1 日与 2 日截图相差 994,700 股。期末持股差额无法还原买入时刻、日内卖出或具体成交价格。</p><div class="tagrow">'+link(ref.t1201.url,'12 月 1 日')+link(ref.t1202.url,'12 月 2 日')+'</div></article></div>'+
 '<details class="panel spaced"><summary>显示价对照 · 6 只股票、11 个交易日、18 个价格均在当日区间内</summary><p>将重复的同一股票、日期、价格合并后，对照腾讯不复权日线。三位小数可能是均价。区间核对不验证真实成交、账户身份或盈利。</p>'+
 table(['交易日','证券','最低','最高','视频显示价','核对'],l.ranges.map(r=>'<tr><td>'+e(r.date)+'</td><td>'+e(r.name)+'</td><td>'+r.low+'</td><td>'+r.high+'</td><td>'+r.prices.join(' / ')+'</td><td>'+link(r.url,'查看日线')+'</td></tr>'))+'</details>'+
 '<p class="note">截图栏列示持有数量、现价或摊薄成本。空栏表示未披露，回顾日表示文章日期。东方海洋两行相同的记录可能重复。</p>'+
 filterBar([...new Set(l.trades.map(r=>r.kind))],'搜索股票、日期、动作或证据');
 return heading('从公开记录到交易规则','署名总结、赛事报道与视频能展示具体决策，但没有统一的买卖公式。以下模型尝试观察市场环境、方向强度和流动性。阈值由本项目设定，未对完整历史样本做收益回测。')+
 '<div class="grid">'+[ref.m1,ref.m2,ref.m3].map(s=>sourceCard(s)).join('')+'</div>'+
 '<h2 class="spaced">模型怎样形成一份计划</h2><div class="grid two">'+[
 ['市场与总仓','上涨占比＝上涨家数 ÷ 涨跌家数之和。封板率＝涨停 ÷（涨停＋炸板）。上涨不足 28%、跌停大于涨停与 10 家中的较大值、上证跌幅达 2% 或封板率低于 38%，任一项出现则停止开仓。上涨占比至少 55%、封板率至少 65% 且涨停超过跌停两倍时上限 30%。其余情形中上涨占比至少 42% 且封板率至少 50% 时上限 20%，否则为 10%。'],
 ['可交易范围','合并短线侠触板池、东方财富成交额前百、历史成交额样本及前期候选，逐股核对腾讯报价。筛选沪深 A 股，剔除 ST、退市标记、部分新股与除权标记、日内无价差、成交不足 3 亿、涨幅不足 1.5% 等。板块缺数据时用样本组均值替代。北交所、可转债、融资交易与上市首日定价不纳入。'],
 ['百分制排序','方向最多 25 分，每只同组强股 6 分，最多 18 分，板块前十二加 7 分。容量为 6 × log₂(1＋成交亿元 ÷ 3)，上限 25。相对同组的超额涨幅百分点乘 2.5，限制在 0 至 20 分。承接按日内高低位置乘 12，站上均价另加 8。延续按连板数乘 3，收于开盘价之上加 4，最多 10 分。分项取整，最高 100 分。'],
 ['候选与确认','每组最多两只，距涨停不超过 0.5% 的最多五只，总计最多十只。评分至少 52、同组至少两只涨幅不低于 2% 且成交不低于 2 亿的标的、有十天历史、价格不低于此前五日均收，才有计划额度。达到排名条件仍可能零仓。'],
 ['两类买点','已连板或涨幅至少 6% 时，观察锚点取日内均价的 65% 加最新价的 35%。其余观察回到均价。区间为锚点的 99.6% 至 100.6%。可匹配的前一日收盘计划在盘中优先，否则动态计算。盘中要在十分钟内触带、现价仍在区间、近三分钟回升并站上日内均价，距涨停超过 0.5%。行情滞后不触发。'],
 ['仓位与冲突','默认模拟本金 10 万元，单笔风险预算 0.4%，单股上限 12%。风险股数＝预算 ÷（买入上沿－失效价＋上沿 × 0.3%），预留摩擦成本。再取单股上限、组合剩余额度与风险股数中最小值，按 100 股向下取整，科创板不足 200 股不参与。按评分顺序分配，同组只取一只，单票模拟不超过 10 万股。'],
 ['卖点与条件失效','失效价为观察带下沿的 96.7%。用买入上沿减失效价得到每股风险 R，模拟减仓和退出位分别是上沿加 1.5R、2.5R。跌破失效线时取消当前买入，已持有可卖旧仓则评估退出。价格每日重算，需在模拟记录中保存原计划。触及价格不代表成交，普通 A 股当日新仓不可当日卖出。'],
 ['证据和盲区','方向强度只反映所选样本。真实产业供需、主观预期差、公告、盘口排队和可卖数量需独立复核。图中的 MA5 包括当前一根 K 线，开仓过滤只看前五日。日内观察不重建真实交易者的账户。默认参数未经收益验证，不复制历史杠杆或集中持仓。']
 ].map(([a,b],i)=>'<article class="doc"><span class="number">0'+(i+1)+'</span><h3>'+a+'</h3><p>'+b+'</p></article>').join('')+'</div>'+
 '<h2 class="spaced">证据与反例</h2><div class="grid two">'+l.findings.map(r=>'<article class="doc"><h3>'+e(r.topic)+'</h3><p>'+e(r.text)+'</p><div class="tagrow">'+r.sources.map(id=>link(ref[id].url,ref[id].title)).join('')+'</div></article>').join('')+'</div>'+
 '<div class="panel pad spaced"><h3>数据与交易制度</h3><p class="lead">仅在页面打开时轮询公开数据，无法保证无延迟。收盘后按交易日归档，周末和节假日不产生模拟新增仓位。</p><div class="tagrow">'+[
 ['https://duanxianxia.com/','短线侠'],['https://quote.eastmoney.com/','东方财富'],['https://gu.qq.com/','腾讯财经'],['https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml','上交所交易规则'],['https://docs.static.szse.cn/www/lawrules/rule/trade/current/W020260424690713155663.pdf','深交所交易规则']
 ].map(([href,t])=>link(href,t)).join('')+'</div></div>';
}
export function bindResearch(route,lib){
 if(route==='rules')return;
 const refs=Object.fromEntries(lib.sources.map(s=>[s.id,s]));
 const $=x=>document.getElementById(x),isTrade=route==='trades';
 function change(){
   const q=$('query').value.trim().toLowerCase(),type=$('filter').value;
   const rows=(isTrade?lib.trades:lib.sources).filter(r=>{
     const src=isTrade?refs[r.source]:r;
     return (!type||[r.kind,r.category,r.level].includes(type))&&
       [Object.values(r).join(' '),src.title,src.level].join(' ').toLowerCase().includes(q);
   });
   $('count').textContent=rows.length+' 条';
   $('results').innerHTML=!rows.length?'<div class="empty panel">没有匹配的资料，请调整关键词。</div>':isTrade?table(['日期 / 时间','股票','动作','价格口径（元）','数量 / 规模','说明','来源'],rows.map(r=>{
     const src=refs[r.source];
     return `<tr><td>${e(r.date)}<small>${e(r.time)}</small></td><td><b>${e(r.name)}</b><small>${e(r.code)}</small></td><td>${e(r.action)}</td><td>${e(r.price||'—')}</td><td>${e(r.size||'—')}</td><td class="wraptext">${e(r.note)}</td><td>${link(urlFor(src,r.sec),r.sec?ts(r.sec):r.kind)}<small>${e(src.level)}</small>${src.image?link(src.image,'原图'):''}</td></tr>`;
   })):'<div class="grid">'+rows.map(r=>sourceCard(r)).join('')+'</div>';
   $('csv').onclick=()=>download(isTrade?'交割单研究':'资料目录',isTrade?[['日期','时间','证券','动作','价格口径','数量或规模','说明','类别','证据','地址'],...rows.map(r=>[r.date,r.time,r.name,r.action,r.price,r.size,r.note,r.kind,refs[r.source].level,urlFor(refs[r.source],r.sec)])]:
   [['标题','类型','证据','备注','来源','公开截图'],...rows.map(s=>[s.title,s.category,s.level,s.note,s.url,s.image])]);
 }
 $('query').oninput=change;$('filter').onchange=change;change();
}
