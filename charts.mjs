export const f=x=>Number.isFinite(x)?x.toFixed(2):'—';
export const tone=x=>x>0?'up':x<0?'down':'';
export const signed=x=>Number.isFinite(x)?(x>0?'+':'')+f(x)+'%':'—';
export const fmtTime=t=>t?.slice(0,2)+':'+t?.slice(2,4);
const red='#d74d3e',green='#15846a',gold='#b3843a';
export function spark(values){
  if(values.length<2)return '';
  const max=Math.max(...values),min=Math.min(...values),color=values.at(-1)>=values[0]?red:green;
  const pts=values.map((v,i)=>[100*i/(values.length-1),29-26*(v-min)/(max-min||1)].map(f).join(',')).join(' ');
  return '<svg aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none"><polygon points="0,32 '+pts+' 100,32" fill="'+color+'" opacity=".09"/><polyline fill="none" stroke="'+color+'" stroke-width="1.7" points="'+pts+'"/></svg>';
}
export function draw(q,plan,view){
 const daily=view==='day',bars=daily?q.bars:q.trace;
 if(!bars?.length)return '<div class="empty">暂未取得同日分时，信号停用。可切换查看日 K。</div>';
 const w=610,h=318,r=545,l=11,t=15,b=227,n=bars.length,span=daily?n:242;
 const x=i=>l+(r-l)*(i+.5)/span;
 const low=Math.min(...bars.map(a=>a[daily?4:1]),plan.lo,q.prev);
 const high=Math.max(...bars.map(a=>a[daily?3:1]),plan.hi,q.prev);
 const pad=(high-low)*.08||.1,max=high+pad,min=low-pad;
 const y=p=>t+(max-p)/(max-min)*(b-t);
 const label=(X,Y,val,align='start',fill='#697d77')=>'<text x="'+X+'" y="'+Y+'" fill="'+fill+'" text-anchor="'+align+'" font-size="13">'+val+'</text>';
 const line=(X,Y,x2,y2,c,dash='')=>'<line x1="'+X+'" y1="'+Y+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+'" stroke-dasharray="'+dash+'"/>';
 const path=(points,c)=>'<polyline fill="none" stroke-width="2" stroke="'+c+'" stroke-linejoin="round" points="'+points+'"/>';
 let s='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+(daily?'近四十个交易日K线与成交量':'当日分时价格、均价与成交量')+'">';
 for(let i=0;i<5;i++){
   const p=min+(max-min)*i/4;s+=line(l,y(p),r,y(p),'#e6ece9')+label(r+7,y(p)+4,f(p));
 }
 s+='<rect x="'+l+'" width="'+(r-l)+'" y="'+y(plan.hi)+'" height="'+(y(plan.lo)-y(plan.hi))+'" fill="#e0bf78" opacity=".22"/>';
 s+=line(l,y(plan.anchor),r,y(plan.anchor),gold,'5 4');
 const vols=bars.map((a,i)=>daily?a[5]:Math.max(0,a[3]-(bars[i-1]?.[3]||0))),vmax=Math.max(1,...vols);
 const bw=(r-l)/span*.68;
 bars.forEach((a,i)=>{
   const open=daily?a[1]:bars[i-1]?.[1]||q.prev,close=a[daily?2:1],c=close>=open?red:green,X=x(i);
   if(daily){
     s+=line(X,y(a[3]),X,y(a[4]),c)+'<rect x="'+(X-bw/2)+'" y="'+y(Math.max(open,close))+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y(open)-y(close)))+'" fill="'+c+'"/>';
   }
   const vh=43*vols[i]/vmax;
   s+='<rect x="'+(X-bw/2)+'" y="'+(284-vh)+'" height="'+vh+'" width="'+bw+'" fill="'+c+'" opacity=".6"/>';
 });
 if(daily){
   const ma=bars.map((a,i)=>i<4?'':x(i)+','+y(bars.slice(i-4,i+1).reduce((s,v)=>s+v[2],0)/5)).join(' ');
   s+=path(ma,'#4878a1');
 }else{
   const pts=bars.map((a,i)=>x(i)+','+y(a[1])).join(' ');
   s+='<polygon fill="#137361" opacity=".055" points="'+x(0)+','+b+' '+pts+' '+x(n-1)+','+b+'"/>';
   s+=path(pts,'#146e60')+path(bars.map((a,i)=>x(i)+','+y(a[2])).join(' '),gold);
 }
 for(const i of [0,1,2,3,4]){
   const j=Math.round((span-1)*i/4);
   s+=label(x(j),307,daily?bars[j][0].slice(5):['09:30','10:30','午休','14:00','15:00'][i],!i?'start':i===4?'end':'middle');
 }
 s+=label(r+7,272,'成交量')+'<g id="cross" visibility="hidden">'+line(0,t,0,285,'#466c63','3 3')+'</g></svg>';
 return '<div class="chart" data-chart>'+s+'<div class="readout"></div></div>';
}
export function bindChart(q,view){
 const el=document.querySelector('[data-chart]');if(!el)return;
 const svg=el.querySelector('svg'),cross=el.querySelector('#cross'),out=el.querySelector('.readout');
 const daily=view==='day',arr=daily?q.bars:q.trace,span=daily?arr.length:242;
 const report=i=>{
    const a=arr[i];
    out.textContent=daily?a[0]+'　开 '+f(a[1])+'　高 '+f(a[3])+'　低 '+f(a[4])+'　收 '+f(a[2]):
      fmtTime(a[0])+'　现价 '+f(a[1])+'　均价 '+f(a[2])+'　累计 '+(a[3]/10000).toFixed(2)+' 万手';
 };
 report(arr.length-1);
 svg.onpointermove=e=>{
   const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
   const i=Math.min(arr.length-1,Math.max(0,Math.floor((x-11)*span/534)));
   cross.setAttribute('visibility','visible');cross.setAttribute('transform','translate('+(11+(i+.5)*534/span)+' 0)');report(i);
 };
 svg.onpointerleave=()=>{cross.setAttribute('visibility','hidden');report(arr.length-1)};
}
