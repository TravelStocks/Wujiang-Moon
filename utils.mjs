export const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
export async function getJSON(u){
  const r=await fetch(u,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('读取失败');return r.json();
}
export function download(name,rows){
 const csv=rows.map(r=>r.map(x=>{
   let v=String(x??'');
   if(typeof x==='string'&&(/^\s*[=+@-]/.test(v)||/^(0\d{5})$/.test(v)))v="'"+v;
   return '"'+v.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
