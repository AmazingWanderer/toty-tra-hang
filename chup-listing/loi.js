// Phần tính đường cho app Chụp listing
const SONG=[[[11.12,106.55],[11.05,106.6],[11.02,106.62],[10.985,106.642],[10.965,106.65],[10.945,106.652],[10.93,106.667],[10.915,106.685],[10.9,106.693],[10.885,106.697],[10.875,106.71],[10.863,106.7165],[10.85,106.7155],[10.84,106.708],[10.832,106.702],[10.826,106.708],[10.82,106.715],[10.826,106.727],[10.838,106.737],[10.825,106.747],[10.812,106.735],[10.803,106.728],[10.7985,106.7265],[10.792,106.7245],[10.787,106.7205],[10.781,106.71],[10.775,106.7075],[10.768,106.707],[10.764,106.715],[10.757,106.727],[10.752,106.742],[10.745,106.745],[10.7,106.76]],[[10.84,106.708],[10.846,106.695],[10.848,106.6785],[10.856,106.666],[10.86,106.651],[10.85,106.637],[10.838,106.629],[10.828,106.626],[10.822,106.621]],[[10.768,106.707],[10.764,106.701],[10.762,106.6985],[10.757,106.692],[10.7535,106.687],[10.7515,106.683],[10.75,106.669],[10.7485,106.66],[10.742,106.648],[10.736,106.636],[10.728,106.628]],[[10.757,106.727],[10.755,106.7215],[10.752,106.7015],[10.752,106.695],[10.75,106.686],[10.7475,106.68],[10.744,106.67],[10.741,106.661],[10.732,106.645],[10.723,106.634],[10.713,106.622]],[[10.818,106.637],[10.829,106.643],[10.829,106.661],[10.818,106.6715],[10.8105,106.668],[10.8075,106.656],[10.812,106.64],[10.818,106.637]]];
const CAU=[[10.985,106.642],[10.8945,106.6945],[10.863,106.7165],[10.826,106.708],[10.82,106.715],[10.7985,106.7265],[10.787,106.7205],[10.781,106.71],[10.7725,106.7073],[10.745,106.745],[10.848,106.6785],[10.856,106.666],[10.86,106.651],[10.85,106.637],[10.828,106.626],[10.822,106.621],[10.768,106.707],[10.764,106.701],[10.762,106.6985],[10.7535,106.687],[10.7515,106.683],[10.75,106.669],[10.7485,106.66],[10.742,106.648],[10.728,106.628],[10.755,106.7215],[10.752,106.7015],[10.75,106.686],[10.7475,106.68],[10.744,106.67],[10.741,106.661],[10.723,106.634],[10.713,106.622],[10.818,106.637],[10.829,106.643],[10.829,106.661],[10.818,106.6715],[10.8105,106.668],[10.8075,106.656],[10.812,106.64]];

// ---- Khoảng cách ước tính theo đường xe máy: sông, kênh và sân bay chỉ qua được ở chỗ có cầu ----
const RAD=Math.PI/180;
const chim=(a,b)=>6371*Math.hypot((b[1]-a[1])*RAD*Math.cos((a[0]+b[0])/2*RAD),(b[0]-a[0])*RAD);
const DOAN=SONG.flatMap(L=>L.slice(1).map((p,i)=>[L[i],p]));
const huong=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const cat=(a,b,c,d)=>huong(a,b,c)*huong(a,b,d)<0&&huong(c,d,a)*huong(c,d,b)<0;
function thong(a,b,ca,cb){
  const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,k=.0025,s=ca?Math.min(.45,k/L):0,t=cb?Math.min(.45,k/L):0;
  const x=[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s],y=[b[0]-(b[0]-a[0])*t,b[1]-(b[1]-a[1])*t];
  return !DOAN.some(([c,d])=>cat(x,y,c,d));
}
const G=CAU.length,CC=CAU.map((a,i)=>CAU.map((b,j)=>i!==j&&thong(a,b,true,true)?chim(a,b):Infinity));
for(let k=0;k<G;k++)for(let i=0;i<G;i++)for(let j=0;j<G;j++)if(CC[i][k]+CC[k][j]<CC[i][j])CC[i][j]=CC[i][k]+CC[k][j];
for(let i=0;i<G;i++)CC[i][i]=0;
const nhoCau=new Map();
function toiCau(p){            // từ một điểm tới từng cây cầu
  const k=p[0].toFixed(4)+','+p[1].toFixed(4); if(nhoCau.has(k))return nhoCau.get(k);
  const g=CAU.map(c=>thong(p,c,false,true)?chim(p,c):Infinity),r=CAU.map((_,j)=>Math.min(...g.map((d,i)=>d+CC[i][j])));
  if(nhoCau.size>900)nhoCau.clear(); nhoCau.set(k,r); return r;
}
function km(a,b){
  const d0=chim(a,b); if(d0<1e-6)return 0; let d=thong(a,b)?d0:Infinity;
  if(d===Infinity){const x=toiCau(a),y=toiCau(b);for(let i=0;i<G;i++)d=Math.min(d,x[i]+y[i])}
  if(d===Infinity)d=d0*1.4;
  return d0<.06?d0:.4*Math.min(1,d0/.4)+1.18*d;
}
const phut=d=>d<=.05?0:1+(d<=5?d/20:.25+(d-5)/30)*60;   // 20 km/h trong 5 km đầu, sau đó 30 km/h

// ---- Xếp đường ---- điểm: {i,l:[lat,lng],q:quận,p:phút đứng,s:[id cửa hàng]}
function dai(bd,ds,kt){let t=0,c=bd;for(const x of ds){t+=phut(km(c,x.l));c=x.l}return kt?t+phut(km(c,kt)):t}
function chon2(bd,ds,kt){      // gần nhất trước, rồi gỡ các đoạn bắt chéo
  const con=ds.slice(),r=[];let c=bd;
  while(con.length){let b=0,m=Infinity;con.forEach((x,i)=>{const d=km(c,x.l);if(d<m){m=d;b=i}});c=con[b].l;r.push(con.splice(b,1)[0])}
  let tot=dai(bd,r,kt),doi=true;
  while(doi){doi=false;
    for(let i=0;i<r.length-1;i++)for(let j=i+1;j<r.length;j++){const t=[...r.slice(0,i),...r.slice(i,j+1).reverse(),...r.slice(j+1)],d=dai(bd,t,kt);if(d<tot-.01){r.splice(0,r.length,...t);tot=d;doi=true}}
    for(let i=0;i<r.length;i++)for(let j=0;j<r.length;j++)if(i!==j){const t=r.slice(),[x]=t.splice(i,1);t.splice(j,0,x);const d=dai(bd,t,kt);if(d<tot-.01){r.splice(0,r.length,...t);tot=d;doi=true}}
  }
  return r;
}
function hoanVi(a){return a.length<2?[a]:a.flatMap((x,i)=>hoanVi([...a.slice(0,i),...a.slice(i+1)]).map(r=>[x,...r]))}
/** Thứ tự đi tiếp từ chỗ đang đứng: xong quận đang dở trước, rồi từng quận một, sao cho tính cả đường về là ngắn nhất */
function xep(bd,diem,ve,quanDo){
  const theo={};for(const x of diem)(theo[x.q]=theo[x.q]||[]).push(x);
  let ten=Object.keys(theo),dau=[];
  if(quanDo&&theo[quanDo]){dau=[quanDo];ten=ten.filter(t=>t!==quanDo)}
  let bo=[];
  if(ten.length>5){ten.sort((a,b)=>Math.min(...theo[a].map(x=>km(bd,x.l)))-Math.min(...theo[b].map(x=>km(bd,x.l))));bo=ten.slice(5);ten=ten.slice(0,5)}
  const tam={};for(const t in theo)tam[t]=[0,1].map(i=>theo[t].reduce((a,x)=>a+x.l[i],0)/theo[t].length);   // làm quận này thì ngó trước quận kế (hoặc nhà) để kết thúc ở phía đó
  const nho={},doan=(tu,t,toi)=>{const k=tu.join()+t+toi;return nho[k]=nho[k]||chon2(tu,theo[t],toi)};
  let tot=null,m=Infinity;
  for(const h of hoanVi(ten)){let c=bd,r=[];const H=[...dau,...h];for(let i=0;i<H.length;i++){const d=doan(c,H[i],H[i+1]?tam[H[i+1]]:ve);r=r.concat(d);c=d[d.length-1].l}
    const d=dai(bd,r,ve);if(d<m){m=d;tot=r}}
  for(const t of bo)tot=tot.concat(chon2(tot[tot.length-1].l,theo[t]));
  return tot||[];
}
/** Đường về: đi từ bd tới ve, chèn các điểm chưa có ảnh sao cho tổng thời gian thêm (đi vòng + chụp) không quá `them` phút.
 *  Thử bắt đầu từ từng điểm, lấy cách ghé được nhiều cửa hàng nhất, bằng nhau thì lấy cách nhanh hơn. */
function duongVe(bd,ve,diem,them){
  const thang=phut(km(bd,ve));
  diem=diem.filter(x=>phut(km(bd,x.l))+phut(km(x.l,ve))-thang+x.p<=them);
  const n=diem.length,L=[bd,...diem.map(x=>x.l),ve],V=n+1;
  const M=L.map((a,i)=>L.map((b,j)=>i===j?0:phut(km(a,b))));
  const p=i=>diem[i-1].p,sl=i=>diem[i-1].s.length;
  const thoi=t=>{let c=0,d=-thang;for(const i of t){d+=M[c][i]+p(i);c=i}return d+M[c][V]};
  const gon=t=>{let m=thoi(t),doi=true;while(doi){doi=false;for(let i=0;i<t.length;i++)for(let j=0;j<t.length;j++)if(i!==j){const u=t.slice(),[x]=u.splice(i,1);u.splice(j,0,x);const d=thoi(u);if(d<m-.01){t=u;m=d;doi=true}}}return t};
  let nhat=[],so=0,ph=0;
  const chen=(r,kieu)=>{for(;;){let tot=null,m=-1;const co=thoi(r);
      for(let x=1;x<=n;x++){if(r.includes(x))continue;for(let j=0;j<=r.length;j++){const c=j?r[j-1]:0,k=j<r.length?r[j]:V,e=M[c][x]+M[x][k]-M[c][k]+p(x);
        if(co+e>them)continue;const g=(kieu?sl(x):1)/Math.max(.5,e);if(g>m){m=g;tot=[x,j]}}}
      if(!tot)return r;r=r.slice();r.splice(tot[1],0,tot[0]);r=gon(r)}};
  for(let x=0;x<=n;x++)for(const kieu of[0,1]){const r=chen(x?[x]:[],kieu),c=r.reduce((a,i)=>a+sl(i),0),d=thoi(r);if(c>so||(c===so&&c&&d<ph)){nhat=r;so=c;ph=d}}
  const ds=nhat.map(i=>diem[i-1]);
  return{ds,thang,them:so?ph:0,tong:thang+(so?ph:0)};
}

// ---- Ảnh Timemark ----
/** Đọc giờ chụp và GPS trong file JPEG. buf: 256 KB đầu là đủ. Trả {g:[lat,lng]|null, t:ms|null} */
function docExif(buf){
  const r={g:null,t:null},v=new DataView(buf),n=v.byteLength;
  try{
    if(v.getUint16(0)!==0xFFD8)return r;let p=2;
    while(p+4<n){const m=v.getUint16(p),l=v.getUint16(p+2);if((m&0xFF00)!==0xFF00||m===0xFFDA)break;
      if(m===0xFFE1&&v.getUint32(p+4)===0x45786966){
        const T=p+10,le=v.getUint16(T)===0x4949,u2=o=>v.getUint16(o,le),u4=o=>v.getUint32(o,le);
        const doc=o=>{const x={};if(!o)return x;for(let i=0,c=u2(T+o);i<c;i++){const e=T+o+2+i*12;x[u2(e)]={k:u2(e+2),c:u4(e+4),e:e+8}}return x};
        const chu=x=>{if(!x)return'';const o=x.c>4?T+u4(x.e):x.e;let s='';for(let i=0;i<x.c&&v.getUint8(o+i);i++)s+=String.fromCharCode(v.getUint8(o+i));return s};
        const do_=x=>{const o=T+u4(x.e),f=i=>{const b=u4(o+i*8+4);return b?u4(o+i*8)/b:0};return f(0)+f(1)/60+f(2)/3600};
        const G0=doc(u4(T+4)),E=G0[0x8769]?doc(u4(G0[0x8769].e)):{},G=G0[0x8825]?doc(u4(G0[0x8825].e)):{};
        const k=(chu(E[0x9003])||chu(E[0x9004])||chu(G0[0x0132])).match(/^(\d{4})\D(\d\d)\D(\d\d)\D(\d\d)\D(\d\d)\D(\d\d)/);
        if(k){const t=Date.UTC(+k[1],k[2]-1,+k[3],+k[4],+k[5],+k[6])-7*36e5;if(t>1.4e12)r.t=t}      // giờ Việt Nam
        if(G[2]&&G[4]){let a=do_(G[2]),b=do_(G[4]);if(/S/i.test(chu(G[1])))a=-a;if(/W/i.test(chu(G[3])))b=-b;if((a||b)&&Math.abs(a)<=90&&Math.abs(b)<=180)r.g=[a,b]}
        return r;
      }
      p+=2+l;
    }
  }catch{}
  return r;
}
/** Giờ chụp nằm trong tên file, ví dụ 20261229_102835 hay 2026-12-29 10.28.35 */
function gioTuTen(ten){const k=String(ten).match(/(20\d\d)[-_.]?([01]\d)[-_.]?([0-3]\d)[-_. T]+([0-2]\d)[-_.:h]?([0-5]\d)(?:[-_.:]?([0-5]\d))?/);
  return k?Date.UTC(+k[1],k[2]-1,+k[3],+k[4],+k[5],+(k[6]||0))-7*36e5:null}
/** Ảnh này thuộc cửa hàng nào.
 *  a: {g,t}; cua: [{id,l,chup:[[giây,người,lat,lng]]}]; ai: người chụp
 *  So GPS với cả toạ độ cửa hàng lẫn GPS thật của ảnh chụp bằng app; hai cửa hàng sát nhau thì xét thêm giờ chụp.
 *  Trả {id, chac, vi, gan:[id gần nhất...]} */
function chiaAnh(a,cua,ai){
  const L=cua.map(c=>{const m=c.chup.filter(x=>x[1]===ai);
    return{id:c.id,d:a.g?Math.min(chim(a.g,c.l),...c.chup.filter(x=>x[2]).map(x=>chim(a.g,[x[2],x[3]]))):Infinity,
      p:a.t?Math.min(Infinity,...m.map(x=>Math.abs(a.t/1000-x[0])/60)):Infinity}});
  const D=L.filter(x=>x.d<1/0).sort((x,y)=>x.d-y.d),G=L.filter(x=>x.p<=20).sort((x,y)=>x.p-y.p);
  const gan=[...new Set([...G.slice(0,3),...D.slice(0,6)].map(x=>x.id))];
  if(a.g){
    const o=D.filter(x=>x.d<=.6||(x.p<=5&&x.d<=1.2));      // GPS điện thoại chỉ tương đối, trong nhà hay lệch vài trăm mét
    if(!o.length)return{id:null,chac:false,vi:D.length?'GPS cách cửa hàng gần nhất '+(D[0].d<10?D[0].d.toFixed(1).replace('.',','):Math.round(D[0].d))+' km':'Không có cửa hàng nào gần',gan};
    const c=o.filter(x=>x.d<=o[0].d+.25);
    if(c.length===1){
      const gio=L.filter(x=>x.p<=5&&x.d<=1.2).sort((x,y)=>x.p-y.p);          // GPS lệch sang tiệm kế bên: tin giờ chụp
      if(gio.length&&gio[0].id!==c[0].id&&c[0].p>8&&(gio.length===1||gio[1].p-gio[0].p>=2))return{id:gio[0].id,chac:true,vi:'theo giờ chụp, GPS lệch '+Math.round(gio[0].d*100)*10+' m',gan};
      const kh=G[0];if(kh&&kh.p<=3&&kh.id!==c[0].id&&!(c[0].p<=20)&&(D.find(x=>x.id===kh.id)||{}).d>1)return{id:c[0].id,chac:false,vi:'GPS và giờ chụp chỉ hai cửa hàng khác nhau',gan};
      if(c[0].d>.3&&c[0].p>20)return{id:c[0].id,chac:false,vi:'GPS lệch khoảng '+Math.round(c[0].d*100)*10+' m',gan};
      return{id:c[0].id,chac:true,vi:c[0].p<=20?'theo GPS và giờ chụp':'theo GPS',gan};
    }
    const t=c.filter(x=>x.p<=20).sort((x,y)=>x.p-y.p);
    if(t.length&&(t.length===1||t[1].p-t[0].p>=2))return{id:t[0].id,chac:true,vi:'theo GPS và giờ chụp',gan};
    return{id:(t[0]||c[0]).id,chac:false,vi:'Có '+c.length+' cửa hàng sát nhau',gan};
  }
  if(G.length&&G[0].p<=5&&(G.length===1||G[1].p-G[0].p>=2))return{id:G[0].id,chac:true,vi:'theo giờ chụp, ảnh không có GPS',gan};
  return{id:G.length?G[0].id:null,chac:false,vi:a.t?'Ảnh không có GPS':'Ảnh không có GPS và giờ chụp',gan};
}
/** Tên file của Timemark: 20261229_113326_48_Hoa_Su__.jpeg */
const tenTm=t=>/^20\d{6}_\d{6}_\S*[a-z]\S*\.jpe?g$/i.test(t)||/timemark/i.test(t);
/** Nhìn dấu trong ảnh: thanh vàng đứng cạnh giờ (góc trái dưới) và chữ Timemark (góc phải dưới). d: RGBA */
function dauTm(d,W,H){
  const V=(x,y)=>{const i=(y*W+x)*4,r=d[i],g=d[i+1],b=d[i+2];return r>215&&g>150&&g<215&&b<110&&r-g>25};
  const m=Math.min(W,H);let n=0,x0=W,x1=0,y0=H,y1=0;
  for(let y=H-Math.round(m*.1);y<H;y++)for(let x=W-Math.round(m*.18);x<W;x++)if(V(x,y)){n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  if(n<m*m*.00012)return false;
  // chữ "Time" vàng gọn trong một ô nhỏ, ngay bên phải là chữ "mark" trắng: đủ để chắc, kể cả mẫu dấu có thanh màu khác
  const w=x1-x0+1,h=y1-y0+1;
  if(w>m*.04&&w<m*.1&&h>m*.012&&h<m*.04&&w>h*1.7){let t=0,c=0;for(let y=y0;y<=y1;y++)for(let x=x1+2;x<Math.min(W,x1+2+w*.85);x++){const i=(y*W+x)*4;c++;if(d[i]>215&&d[i+1]>215&&d[i+2]>215)t++}
    if(c&&t/c>.12&&t/c<.7)return true}
  let thanh=false;
  for(let x=Math.round(m*.08);x<m*.45&&!thanh;x++){let k=0,ho=0;for(let y=Math.round(H-m*.45);y<H-2;y++){if(V(x,y)){k++;ho=0}else if(++ho>2)k=0;
    if(k>m*.055){let r=0;for(let q=x;q<W&&V(q,y-3);q++)r++;for(let q=x-1;q>=0&&V(q,y-3);q--)r++;if(r<m*.014){thanh=true;break}}}}
  return thanh;
}
if(typeof module!=='undefined')module.exports={tenTm,dauTm,km,phut,xep,duongVe,dai,docExif,gioTuTen,chiaAnh};
