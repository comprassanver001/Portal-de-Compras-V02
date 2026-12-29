// Portal de Compras V2 · PISOS · motor de cálculo (sin pantalla)
// Reproduce la hoja «Surtimiento Pisos Porcelanite LAMOSA» para todas las sucursales a la vez y agrega: capacidad en M2,
// claves bloqueadas, reportes de back order de LAMOSA y DALTILE y el comparativo de OCs. Lo usan pisos.html y plan_admin.html.
// Unidad de cálculo: CAJA. M2 y tarimas salen del embalaje de cada clave.
(function(G){
'use strict';
const X=G.PISOS={version:'1.4'};
const norm=X.norm=s=>String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const num=X.num=v=>{if(typeof v==='number')return isFinite(v)?v:0;if(v==null||v==='')return 0;const n=Number(String(v).replace(/[$,\s]/g,''));return isFinite(n)?n:0;};
const cla=X.clave=v=>{const n=num(v);return n>0&&Number.isInteger(n)?n:null;};
X.oc=v=>{const m=/\d{6}/.exec(String(v==null?'':v));return m?Number(m[0]):null;};
const p2=n=>String(n).padStart(2,'0');
const MESN={JAN:1,ENE:1,FEB:2,MAR:3,APR:4,ABR:4,MAY:5,JUN:6,JUL:7,AUG:8,AGO:8,SEP:9,OCT:10,NOV:11,DEC:12,DIC:12};
// Fecha: Date, serie de Excel, AAAA-MM-DD, DD/MM/AAAA, DD-Mmm-AA (DALTILE) o «23. Diciembre 2026» (LAMOSA)
X.fecha=v=>{
  if(v==null||v==='')return null;
  const ok=(y,m,d)=>{if(y<100)y+=2000;const t=new Date(Date.UTC(y,m-1,d));return t.getUTCMonth()===m-1&&t.getUTCDate()===d&&y>=2015&&y<=2040?y+'-'+p2(m)+'-'+p2(d):null;};
  if(v instanceof Date)return isNaN(v)?null:ok(v.getFullYear(),v.getMonth()+1,v.getDate());
  if(typeof v==='number'){if(v<40000||v>60000)return null;const t=new Date(Math.round((Math.floor(v)-25569)*864e5));return ok(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate());}
  const s=norm(v);let m;
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)))return ok(+m[1],+m[2],+m[3]);
  if((m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(\s|$)/)))return ok(+m[3],+m[2],+m[1]);
  if((m=s.match(/^(\d{1,2})[.\-\/ ]+(?:DE )?([A-Z]{3})[A-Z]*[.\-\/ ]+(?:DE )?(\d{2,4})/))&&MESN[m[2]])return ok(+m[3],MESN[m[2]],+m[1]);
  return null;};
X.mas=(f,n)=>{const d=new Date(f+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Math.round(n));return d.toISOString().slice(0,10);};
X.dif=(a,b)=>Math.round((new Date(b+'T12:00:00Z')-new Date(a+'T12:00:00Z'))/864e5);
// Meses: 0 = 2024-01
X.mi=ym=>(Number(ym.slice(0,4))-2024)*12+Number(ym.slice(5,7))-1;
X.ym=i=>(2024+Math.floor(i/12))+'-'+p2(((i%12)+12)%12+1);
X.PARAM={lt:2,rp:1,z:2.05,traslado:3,produccion:9,fuente:'MIXTO',aviso:100,cap:{}};
X.FUERA=['DESCONTINUADO','BAJA','LIQUIDACION'];               // la hoja no sugiere estas
X.RESURT=['L+','LS','PRUEBA','INSUMO DE PRODUCCION','INSUMO PRODUCCION'];  // resurtibles en el portal
const rnd=x=>x>=0?Math.floor(x+0.5):-Math.floor(-x+0.5);
const med=a=>{const b=a.slice().sort((x,y)=>x-y),n=b.length;return n?(n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2):0;};
const prom=a=>a.reduce((x,y)=>x+y,0)/a.length;

// ── Base de pisos (Excel Base_pisos.xlsx) ──
const cols=h=>{const m={};h.forEach((x,j)=>{const k=norm(x);if(k&&m[k]==null)m[k]=j;});return m;};
X.leerBase=aoas=>{
  const falta=['CATALOGO','SUCURSALES','VENTAS'].filter(n=>!aoas[n]||aoas[n].length<2);if(falta.length)throw new Error('Al archivo le falta la hoja '+falta.join(', ')+'.');
  const B={zonas:[],cat:[],ven:{},seg:[],exi:[],exS:{},completo:null},notas=[];
  {const A=aoas.SUCURSALES,c=cols(A[0]);['ZONA','SUCURSAL','CAPACIDAD M2'].forEach(k=>{if(c[k]==null)throw new Error('SUCURSALES: falta la columna '+k+'.');});
   for(const r of A.slice(1)){if(!r[c.ZONA])continue;B.zonas.push({z:String(r[c.ZONA]).trim(),s:norm(r[c.SUCURSAL]),cap:num(r[c['CAPACIDAD M2']]),lam:String(r[c['DESTINATARIO LAMOSA']]||'').split(/[,;\s]+/).filter(Boolean),dal:String(r[c['NOMBRE DALTILE']]||'').split(/[,;]+/).map(norm).filter(Boolean)});}}
  const suc=B.zonas.map(z=>z.s),zi=new Map(B.zonas.map(z=>[norm(z.z),z.z]));
  {const A=aoas.CATALOGO,c=cols(A[0]);['CLAVE','PROVEEDOR','CLAVE PROVEEDOR','M2 POR CAJA','CAJAS POR TARIMA','ESTATUS COMPRA'].forEach(k=>{if(c[k]==null)throw new Error('CATALOGO: falta la columna '+k+'.');});
   const v=new Set();for(const r of A.slice(1)){const k=cla(r[c.CLAVE]);if(!k)continue;if(v.has(k)){notas.push('Clave repetida en CATALOGO: '+k);continue;}v.add(k);
     const abc={};suc.forEach(s=>{const j=c['ABC '+s];if(j!=null&&r[j])abc[s]=norm(r[j]);});
     B.cat.push({c:k,n:String(r[c.DESCRIPCION]||''),p:norm(r[c.PROVEEDOR]),cp:norm(r[c['CLAVE PROVEEDOR']]),f:String(r[c.FORMATO]||''),m:num(r[c['M2 POR CAJA']]),t:num(r[c['CAJAS POR TARIMA']]),kg:num(r[c['KG POR TARIMA']]),e:norm(r[c['ESTATUS COMPRA']]),ant:norm(r[c['SUMAR VENTA DE ANTERIOR']])==='SI'?cla(r[c['CLAVE ANTERIOR']]):null,abc});}}
  {const A=aoas.VENTAS,c=cols(A[0]);const ms=[];A[0].forEach((h,j)=>{const f=h instanceof Date||typeof h==='number'?X.fecha(h):/^\d{4}-\d{2}$/.test(String(h).trim())?String(h).trim()+'-01':null;if(f)ms.push([j,X.mi(f)]);});
   if(!ms.length)throw new Error('VENTAS: no encontré las columnas de meses (AAAA-MM).');
   for(const r of A.slice(1)){const z=zi.get(norm(r[c.ZONA])),k=cla(r[c.CLAVE]);if(!z||!k)continue;const o=B.ven[z]=B.ven[z]||{},l=[];ms.forEach(([j,i])=>{const q=num(r[j]);if(q)l.push(i,Math.round(q*1000)/1000);});if(l.length)o[k]=l;}
   B.completo=X.ym(Math.max(...ms.map(x=>x[1])));}
  if(aoas.SEGUIMIENTO){const A=aoas.SEGUIMIENTO,c=cols(A[0]);for(const r of A.slice(1)){const k=cla(r[c.CLAVE]),oc=X.oc(r[c.OC]);if(!k||!oc)continue;B.seg.push([norm(r[c.PROVEEDOR])[0],oc,k,norm(r[c.SUCURSAL]),num(r[c.M2]),norm(r[c.ESTADO]).slice(0,3),X.fecha(r[c['FECHA PEDIDO']]),X.fecha(r[c['FECHA RECIBO']]),String(r[c.FACTURA]||'')]);}}
  if(aoas['EXISTENCIA SANVER']){const A=aoas['EXISTENCIA SANVER'],c=cols(A[0]);for(const r of A.slice(1)){const k=cla(r[c.CLAVE]);if(k)B.exi.push([k,num(r[c.CAJAS])]);}}
  // Existencias capturadas a mano de una sucursal que no viene en el archivo de Mas Ferre (renglón sin CAJAS = no capturado)
  if(aoas['EXISTENCIA SUCURSAL']){const A=aoas['EXISTENCIA SUCURSAL'],c=cols(A[0]);if(['SUCURSAL','CLAVE','CAJAS','FECHA'].some(k=>c[k]==null))throw new Error('EXISTENCIA SUCURSAL: debe traer SUCURSAL, CLAVE, CAJAS y FECHA.');
    const RS=new Map(B.cat.map(k=>[k.c,k]));let vac=0;for(const r of A.slice(1)){const k=cla(r[c.CLAVE]),s=norm(r[c.SUCURSAL]);if(!k||!s)continue;if(!suc.includes(s))throw new Error('EXISTENCIA SUCURSAL: no conozco la sucursal '+s+'.');
      const v=r[c.CAJAS];if(v==null||String(v).trim()===''){const q=RS.get(k);if(q&&X.RESURT.includes(q.e))vac++;continue;}
      if(isNaN(Number(String(v).replace(/[,\s]/g,''))))throw new Error('EXISTENCIA SUCURSAL: la clave '+k+' tiene un valor que no es número ('+v+').');
      const o=B.exS[s]=B.exS[s]||{f:null,q:[]};o.q.push([k,num(v)]);const f=X.fecha(r[c.FECHA]);if(f&&(!o.f||f>o.f))o.f=f;}
    Object.keys(B.exS).forEach(s=>{if(!B.exS[s].f)throw new Error('EXISTENCIA SUCURSAL: falta la FECHA de '+s+'.');});
    if(vac)notas.push(vac+' claves resurtibles sin existencia capturada en EXISTENCIA SUCURSAL'+(Object.keys(B.exS).length?' (se toman como 0)':''));}
  return{base:B,notas};};
X.preparar=B=>{B.K=new Map(B.cat.map(k=>[k.c,k]));B.KP=new Map();B.cat.forEach(k=>{if(k.cp)String(k.cp).split(/[,;\s]+/).forEach(x=>x&&B.KP.set(k.p[0]+x,k.c));});
  B.ZL=new Map();B.ZD=new Map();B.ZS=new Map();B.zonas.forEach(z=>{z.lam.forEach(d=>B.ZL.set(d,z.s));z.dal.forEach(d=>B.ZD.set(d,z.s));B.ZD.set(z.s,z.s);B.ZS.set(z.s,z);});return B;};
X.serie=(B,z,k,n)=>{const v=new Float64Array(n),pon=c=>{const l=(B.ven[z]||{})[c];if(l)for(let i=0;i<l.length;i+=2)if(l[i]<n)v[l[i]]+=l[i+1];};pon(k.c);if(k.ant)pon(k.ant);return v;};

// ── Cálculo de una sucursal (mismas reglas que la pestaña SURTIMIENTO) ──
// ex y bo: Map clave → cajas. o.nTot: cuántas claves entran al índice de temporada (la hoja usa un rango fijo; solo para validar)
X.zona=(B,z,ex,bo,P,o)=>{
  P=Object.assign({},X.PARAM,P);o=o||{};const T=X.mi(B.completo)+1;   // T = mes en curso (primer mes sin cerrar)
  const ser=new Map(B.cat.map(k=>[k.c,X.serie(B,z,k,T)]));
  const tot=new Float64Array(T);B.cat.slice(0,o.nTot||B.cat.length).forEach(k=>{const v=ser.get(k.c);for(let i=0;i<T;i++)tot[i]+=v[i];});
  const ok=[];for(let i=0;i<T;i++)if(tot[i]>0)ok.push(i);
  const an={};ok.forEach(i=>{const y=Math.floor(i/12);(an[y]=an[y]||[]).push(tot[i]);});
  const f=[];for(let m=0;m<12;m++){const s=ok.filter(i=>i%12===m).map(i=>tot[i]/prom(an[Math.floor(i/12)]));f.push(s.length<2?1:Math.max(0.5,Math.min(2,prom(s))));}
  const nL=Math.ceil(P.lt),nK=Math.ceil(P.lt+P.rp);let cj=0,ck=0;for(let a=1;a<=nK;a++){const q=f[(T+a)%12];if(a<=nL)cj+=q;ck+=q;}
  const filas=B.cat.map(k=>{
    const v=ser.get(k.c),h=[];for(let i=Math.max(0,T-12);i<T;i++)h.push(v[i]/f[i%12]);
    let fc=0,ss=0,sg=0;const p=h.findIndex(x=>x>0);
    if(p>=0){let u=h.slice(p);const me=med(u.filter(x=>x>0));u=u.map(x=>Math.min(x,3*me));const n=u.length,nz=[];u.forEach((x,i)=>{if(x>0)nz.push([i+1,x]);});
      if(nz.length){const adi=n/nz.length;let ses=u[0];for(let i=1;i<n;i++)ses+=0.3*(u[i]-ses);
        const iv=nz.map((a,i)=>a[0]-(i?nz[i-1][0]:0));let zh=nz[0][1],ph=iv[0];for(let i=1;i<nz.length;i++){zh+=0.15*(nz[i][1]-zh);ph+=0.15*(iv[i]-ph);}
        const lvl=adi<1.32?ses:(1-0.15/2)*zh/Math.max(ph,adi),b=prom(u),tr=n<6||!b?1:Math.min(1.3,Math.max(0.7,prom(u.slice(-3))/b));
        fc=lvl*(1+0.5*(tr-1));const sd=n<3?0.5*b:Math.sqrt(u.reduce((a,x)=>a+(x-b)*(x-b),0)/(n-1));sg=P.z*sd*Math.sqrt(P.lt);
        ss=Math.min(rnd(P.z*sd*Math.sqrt(P.lt)*cj/nL),Math.ceil(fc));}}
    const e=ex?rnd(ex.get(k.c)||0):null,q=(bo&&bo.get(k.c))||0,pos=(e||0)+q;let nec=0;
    if(ex&&fc>0&&k.t>0&&!X.FUERA.includes(k.e)&&pos<=fc*cj+ss)nec=Math.max(0,Math.ceil((fc*ck+ss-pos)/k.t));
    const su=(a,b)=>{let q=0;for(let i=Math.max(0,a);i<=b&&i<T;i++)q+=v[i];return q;},u4=su(T-4,T-1);
    // misma cuenta con otra venta mensual: antecedente (4 meses cerrados) o pronóstico (los 4 meses siguientes, del año anterior)
    const an4=u4,pr4=T>=11?su(T-11,T-8):0,nueva=T<11||!(su(0,T-8)>0);
    const cta=d0=>{const d=Math.max(0,d0),s=d>0?Math.min(rnd(sg),Math.ceil(d)):0,ob=d*(P.lt+P.rp)+s,pt=d*P.lt+s;return{d,ss:s,ob,pt,nec:ex&&d>0&&k.t>0&&!X.FUERA.includes(k.e)&&pos<=pt?Math.max(0,Math.ceil((ob-pos)/k.t)):0};};
    const cb={H:{d:fc,ss,ob:fc*ck+ss,pt:fc*cj+ss,nec},A:cta(an4/4),P:cta(pr4/4)};
    if(nueva&&an4>0)cb.P=Object.assign({},cb.A,{an:true});   // sin venta el año pasado: se toma el antecedente
    return{k,cb,abc:k.abc&&B.ZS&&B.zonas?k.abc[(B.zonas.find(q=>q.z===z)||{}).s]||'':'',fc,ss,ob:cb.H.ob,pt:cb.H.pt,ex:e,bo:q,pos,nec,v,u4:u4/4,ult:v[T-1]||0,an4,pr4,u12:su(T-12,T-1),con12:h.filter(x=>x>0).length};});
  return{z,f,cj,ck,filas,T};};

// Con qué venta mensual se calcula la compra: H = cálculo de la hoja, A = antecedente, P = pronóstico
X.usaBase=(R,b)=>{R.base=R.filas.length&&R.filas[0].cb[b]?b:'H';R.filas.forEach(r=>{const c=r.cb[R.base];r.fc=c.d;r.ss=c.ss;r.ob=c.ob;r.pt=c.pt;r.nec=c.nec;});return R;};

// ── Capacidad y propuesta ── nb(clave) = número base de la sucursal (número, 'B', 'BX', 'P'…)
X.plan=(R,cap,nb,P)=>{
  P=Object.assign({},X.PARAM,P);let exM=0,boM=0,ve=0;
  R.filas.forEach(r=>{r.nb=nb(r.k.c);exM+=(r.ex||0)*r.k.m;boM+=r.bo*r.k.m;ve+=Math.min(Math.max(0,r.pos),r.pt-r.ss)*r.k.m;
    r.motivo=!r.nec?'':typeof r.nb==='string'&&r.nb?'Bloqueada en la sucursal ('+r.nb+')':!X.RESURT.includes(r.k.e)?'No resurtible ('+r.k.e+')':'';
    r.pro=r.motivo?0:r.nec;r.dias=r.fc>0?(r.ex||0)/r.fc*30.4:null;r.cabe=0;});
  const libre=cap-exM-boM+ve;let q=Math.max(0,libre);
  const RK={AAA:0,A:1,B:2,C:3,N:3,X:4,Y:5};
  R.filas.filter(r=>r.pro>0).sort((a,b)=>a.pos/a.fc-b.pos/b.fc||(RK[a.abc]||9)-(RK[b.abc]||9)).forEach(r=>{const mt=r.k.m*r.k.t;r.cabe=mt>0?Math.min(r.pro,Math.floor(q/mt+1e-9)):0;q-=r.cabe*mt;});
  return Object.assign(R,{cap,exM,boM,ve,libre,ocup:cap?exM/cap:null,ocupLl:cap?(exM+boM)/cap:null,ocupProy:cap?(cap-libre)/cap:null,necT:R.filas.reduce((a,r)=>a+r.nec,0),proT:R.filas.reduce((a,r)=>a+r.pro,0),cabeT:R.filas.reduce((a,r)=>a+r.cabe,0),proM:R.filas.reduce((a,r)=>a+r.pro*r.k.t*r.k.m,0)});};

// ── Reporte de back order del proveedor, tal como se descarga ──
X.leerProveedor=(aoa,B)=>{
  let f0=-1,tipo=null;for(let i=0;i<Math.min(15,aoa.length);i++){const s=new Set((aoa[i]||[]).map(norm));
    if(s.has('DESTINATARIO')&&s.has('MATERIAL')&&s.has('CANTIDAD SOLICITADA')){f0=i;tipo='LAMOSA';break;}
    if(s.has('ORDEN COMPRA')&&s.has('ARTICULO')&&s.has('CAJA')){f0=i;tipo='DALTILE';break;}}
  if(!tipo)throw new Error('No reconozco el archivo. LAMOSA debe traer Destinatario, Material y Cantidad solicitada; DALTILE debe traer Orden Compra, Artículo y Caja.');
  const c=cols(aoa[f0]),g=(r,n)=>c[n]==null?null:r[c[n]],t=v=>String(v==null?'':v).trim();
  let fecha=null;for(let i=0;i<f0&&!fecha;i++)for(const v of aoa[i]||[]){fecha=X.fecha(v);if(fecha)break;}
  const lineas=[],sin=[];
  for(let i=f0+1;i<aoa.length;i++){const r=aoa[i]||[];const L=tipo==='LAMOSA',cp=norm(g(r,L?'MATERIAL':'ARTICULO'));if(!cp)continue;
    const c0=B.KP.get(tipo[0]+cp)||null,k=c0&&B.K.get(c0),mc=k?k.m:0,dest=L?t(g(r,'DESTINATARIO')):t(g(r,'LOCATION'))||t(g(r,'CIUDAD DESTINO'));
    const s=L?B.ZL.get(dest):B.ZD.get(norm(dest)),oc=X.oc(g(r,L?'PEDIDO CLIENTE/OC':'ORDEN COMPRA'));
    const um=L?norm(g(r,'UN.MEDIDA VENTA')):'',ca=L?0:num(g(r,'CAJA')),so=num(g(r,'CANTIDAD SOLICITADA'));
    const m2=L?(um==='CJ'?so*mc:so):(ca&&mc?ca*mc:num(g(r,'METROS'))),cj=L?(um==='CJ'?so:mc?so/mc:0):ca;
    const o={c:c0,cp,n:t(g(r,L?'TEXTO BREVE MATERIAL':'DESCRIPCION')),s:s||null,dest:L?t(g(r,'NOMBRE DESTINATARIO')):dest,oc,ocT:t(g(r,L?'PEDIDO CLIENTE/OC':'ORDEN COMPRA')),ped:t(g(r,L?'DOCUMENTO DE VENTAS':'# PEDIDO')),fp:X.fecha(g(r,L?'FECHA DEL DOCUMENTO':'FECHA CAPTURA PEDIDO')),
      m2:Math.round(m2*100)/100,cj:Math.round(cj*100)/100,conf:L?num(g(r,'CANTIDAD CONFIRMADA'))*(um==='CJ'?mc:1):null,fprod:X.fecha(g(r,'FECHA PRODUCCION')),fent:L?X.fecha(g(r,'FECHA DOC.ENTREGA')):null,ent:t(g(r,'ENTREGAS')),tr:t(g(r,'TRANSPORTE')),lote:t(g(r,'NUMERO DE LOTE')),fac:L?'':t(g(r,'FOLIO')),ffac:L?null:X.fecha(g(r,'FECHA')),planta:t(g(r,'DESCRIPCION CENTRO')),bloq:t(g(r,'BLOQUEO DE ENTREGA DE PEDIDO')),est:t(g(r,L?'STATUS DEL MATERIAL':'ESTATUS ARTICULO'))};
    o.et=X.etapa(o);lineas.push(o);
    const f=[];if(!c0)f.push('clave de proveedor desconocida');if(!s)f.push('sucursal desconocida');if(!oc)f.push('sin número de OC');if(!(m2>0))f.push('sin cantidad');if(f.length)sin.push({fila:i+1,cp,n:o.n,dest:o.dest,oc:o.ocT,por:f.join(', ')});}
  if(!lineas.length)throw new Error('El archivo no trae líneas de pedido.');
  return{prov:tipo,fecha,lineas,sin};};
// En tránsito = solo lo que ya tiene factura. Lo demás es pedido sin salida confirmada, aunque el proveedor reporte avance.
X.ETAPAS={TRANSITO:'En tránsito (con factura)',EMBARCADA:'Con transporte, sin factura',ENTREGA:'Entrega creada, sin factura',CONFIRMADA:'Material confirmado, sin factura',PRODUCCION:'En producción',BLOQUEADA:'Bloqueada: por confirmar con cliente',ESPERA:'Sin confirmar'};
X.etapa=o=>o.fac?'TRANSITO':o.tr?'EMBARCADA':o.ent?'ENTREGA':o.conf>0?'CONFIRMADA':o.bloq?'BLOQUEADA':o.fprod?'PRODUCCION':'ESPERA';
// Llegada estimada. Devuelve {f, por} o f=null si no hay con qué estimar (pedido vencido y sin confirmar)
X.llegada=(o,P,hoy)=>{P=Object.assign({},X.PARAM,P);const mx=f=>f<hoy?hoy:f;
  if(o.et==='TRANSITO')return o.ffac?{f:mx(X.mas(o.ffac,P.traslado)),por:'fecha de factura + '+P.traslado+' días',firme:true}:{f:X.mas(hoy,P.traslado),por:'facturado sin fecha: hoy + '+P.traslado+' días',firme:false};
  if(o.fent)return{f:mx(X.mas(o.fent,P.traslado)),por:'fecha de entrega + '+P.traslado+' días',firme:false};
  if(o.fprod)return{f:mx(X.mas(o.fprod,P.produccion)),por:'fecha de producción + '+P.produccion+' días',firme:false};
  if(o.fp){const f=X.mas(o.fp,P.lt*30.4);if(f>=hoy)return{f,por:'fecha de pedido + '+P.lt+' meses',firme:false};}
  return{f:null,por:'pedido vencido sin fecha del proveedor',firme:false};};

// ── Facturas: reporte de facturación de LAMOSA tal como llega, o la plantilla del portal ──
X.PLANT_FAC=['PROVEEDOR','FACTURA','FECHA FACTURA','OC','CLAVE','SUCURSAL','CANTIDAD','UM'];
X.leerFacturas=(aoa,B)=>{
  let f0=-1,tipo=null;for(let i=0;i<Math.min(15,aoa.length);i++){const s=new Set((aoa[i]||[]).map(norm));
    if(s.has('FOLIO FACTURA / REMISION')&&s.has('CANTIDAD FACTURADA')&&s.has('MATERIAL')){f0=i;tipo='LAMOSA';break;}
    if(X.PLANT_FAC.every(h=>s.has(h))){f0=i;tipo='PLANTILLA';break;}}
  if(!tipo)throw new Error('No reconozco el archivo. Debe ser el reporte de facturación de LAMOSA (Folio Factura / Remisión, Material, Cantidad facturada) o la plantilla de facturas del portal.');
  const c=cols(aoa[f0]),g=(r,n)=>c[n]==null?null:r[c[n]],t=v=>String(v==null?'':v).trim(),L=tipo==='LAMOSA',m=new Map(),sin=[];let nc=0,otras=0;
  for(let i=f0+1;i<aoa.length;i++){const r=aoa[i]||[],fo=t(g(r,L?'FOLIO FACTURA / REMISION':'FACTURA'));const q=num(g(r,L?'CANTIDAD FACTURADA':'CANTIDAD'));if(!fo&&!q)continue;
    if(q<=0){nc++;continue;}
    const p=L?'LAMOSA':norm(g(r,'PROVEEDOR')),cl=L?B.KP.get('L'+norm(g(r,'MATERIAL')))||null:cla(g(r,'CLAVE')),k=cl&&B.K.get(cl);if(L&&!cl){otras++;continue;}
    const oc=X.oc(g(r,L?'NO DE PEDIDO A ORDEN DE COMPRA':'OC')),su=L?B.ZL.get(t(g(r,'DESTINATARIO'))):B.ZD.get(norm(g(r,'SUCURSAL'))),f=X.fecha(g(r,'FECHA FACTURA')),um=norm(g(r,L?'UN.MEDIDA VENTA':'UM'));
    const e=[];if(!fo)e.push('sin factura');if(p!=='LAMOSA'&&p!=='DALTILE')e.push('proveedor desconocido');if(!k)e.push('clave que no está en la base');if(!oc)e.push('sin número de OC');if(!su)e.push('sucursal desconocida');if(!f)e.push('sin fecha');if(!/^(M2|METRO|CAJA|CJ)/.test(um))e.push('unidad que no es M2 ni CAJA');else if(k&&!(k.m>0))e.push('clave sin M2 por caja');
    if(e.length){sin.push({fila:i+1,fo,cl:L?norm(g(r,'MATERIAL')):t(g(r,'CLAVE')),oc:t(g(r,L?'NO DE PEDIDO A ORDEN DE COMPRA':'OC')),por:e.join(', ')});continue;}
    const m2=/^(CAJA|CJ)/.test(um)?q*k.m:q,w=[p[0],fo,oc,cl,su].join('|'),x=m.get(w);if(x)x.m2=Math.round((x.m2+m2)*100)/100;else m.set(w,{p,fo,f,oc,c:cl,s:su,m2:Math.round(m2*100)/100});}
  return{tipo,lineas:[...m.values()],sin,notasCredito:nc,otras};};
X.llaveFac=x=>[x.p[0],x.fo,x.oc,x.c,x.s].join('|');
// Recepciones del sistema en M2 por OC + clave
X.recM2=(B,rec)=>{const m=new Map();(rec||[]).forEach(r=>{const c=Number(r.clave),k=B.K.get(c);if(!k)return;const q=Number(r.folio_oc)+'|'+c;m.set(q,(m.get(q)||0)+num(r.cantidad)*(/^METRO|^M2/.test(norm(r.unidad))?1:k.m||1));});return m;};
// Facturado que aún no se recibe. Lo recibido en el sistema se descuenta primero de lo que el seguimiento ya da por recibido.
// Una factura con más de X.FACV días sin recibo no cuenta: queda aparte para revisarla (viejas=true).
X.FACV=45;
X.transito=(B,fac,rec,hoy)=>{
  const seg=B.seg||[],yaR=new Map(),cerr=new Set(),L=new Map();
  seg.forEach(x=>{const q=x[1]+'|'+x[2];if(x[5]==='REC')yaR.set(q,(yaR.get(q)||0)+x[4]);if(x[5]!=='PEN'&&x[8])cerr.add(x[0]+'|'+x[8]+'|'+q);});
  seg.forEach(x=>{if(x[5]==='PEN'&&x[8]&&B.K.has(x[2])){const o={p:x[0]==='D'?'DALTILE':'LAMOSA',fo:x[8],f:null,oc:x[1],c:x[2],s:x[3],m2:x[4],fp:x[6]};L.set(X.llaveFac(o),o);}});
  (fac||[]).forEach(x=>{if(!B.K.has(x.c)||cerr.has(x.p[0]+'|'+x.fo+'|'+x.oc+'|'+x.c))return;const w=X.llaveFac(x),y=L.get(w);L.set(w,Object.assign({fp:y&&y.fp||null},x));});
  const R=X.recM2(B,rec),lib=new Map();
  return[...L.values()].sort((a,b)=>(a.f||a.fp||'')<(b.f||b.fp||'')?-1:1).map(x=>{const q=x.oc+'|'+x.c;if(!lib.has(q))lib.set(q,Math.max(0,(R.get(q)||0)-(yaR.get(q)||0)));const d=Math.min(x.m2,lib.get(q));lib.set(q,lib.get(q)-d);return Object.assign({},x,{m2:x.m2-d,tot:x.m2,vieja:!!(hoy&&x.f&&X.dif(x.f,hoy)>X.FACV)});}).filter(x=>x.m2>0.03*x.tot);};

// ── Pedido pendiente ── fuente: PROVEEDOR, HOJA o MIXTO
// MIXTO = reporte del proveedor + lo pendiente del seguimiento que el reporte no podía traer (reporte parcial o pedido posterior al reporte)
X.enCamino=(B,reps,fuente,tran)=>{
  const out=[],vis=new Set(),tq=new Map();
  (tran||[]).forEach(x=>{const k=B.K.get(x.c),q=x.oc+'|'+x.c;out.push({p:x.p,src:'FACTURA',c:x.c,cp:k.cp,n:k.n,s:x.s,oc:x.oc,fp:x.fp,m2:x.m2,cj:k.m?x.m2/k.m:0,conf:null,et:'TRANSITO',fac:x.fo,ffac:x.f});const l=tq.get(q)||[];l.push({f:x.f,m2:x.m2});tq.set(q,l);});
  // resta de una línea pendiente lo ya facturado después del reporte (o sin fecha), para no contarlo dos veces
  const resta=(o,fr)=>{const l=tq.get(o.oc+'|'+o.c);if(!l)return o;let m=o.m2;l.forEach(t=>{if(t.m2>0&&(!t.f||!fr||t.f>fr)){const d=Math.min(m,t.m2);m-=d;t.m2-=d;}});return m===o.m2?o:Object.assign({},o,{m2:m,cj:o.m2?o.cj*m/o.m2:0});};
  const pon=(o,fr,p,src)=>{o=Object.assign({p,src},resta(o,fr));if(!(o.m2>0.01))return;if(!o.fac)o.et=X.etapa(o);out.push(o);};
  if(fuente!=='HOJA')reps.forEach(R=>R.lineas.forEach(o=>{if(!o.c||!o.s||!B.K.has(o.c))return;vis.add(o.oc+'|'+o.c);pon(o,R.fecha,R.prov,'PROVEEDOR');}));
  if(fuente!=='PROVEEDOR')(B.seg||[]).forEach(x=>{if(x[5]!=='PEN'||x[8]||vis.has(x[1]+'|'+x[2]))return;const pr=x[0]==='D'?'DALTILE':'LAMOSA',R=reps.find(r=>r.prov===pr);
    if(fuente==='MIXTO'&&R&&R.completo&&!(x[6]&&R.fecha&&x[6]>R.fecha))return;
    const k=B.K.get(x[2]);if(!k)return;pon({c:x[2],cp:k.cp,n:k.n,s:x[3],oc:x[1],fp:x[6],m2:x[4],cj:k.m?x[4]/k.m:0,conf:null},null,pr,'HOJA');});
  return out;};

// ── Existencia de tiendas a cajas ── inv: [{clave, datos:{u, t:{tienda:[existencia,…]}}}]
// El archivo de Mas Ferre a veces trae la clave en M2 (UNIBASMAY = METRO). También hay claves rotuladas CAJA con la cantidad en M2:
// se reconocen porque en 3 tiendas o más la cantidad no es entera, pero sí lo es al dividirla entre los M2 por caja.
X.invTiendas=(inv,B)=>{const M=new Map(),m2=new Set(),dud=new Set(),en=x=>Math.abs(x-Math.round(x))<.011;
  inv.forEach(r=>{const c=Number(r.clave),k=B.K.get(c),d=r.datos||{},t=d.t||{};if(!k)return;let esM=/^METRO|^M2/.test(norm(d.u));
    if(!esM&&k.m&&!en(k.m)){let a=0,b=0;Object.keys(t).forEach(s=>{const v=Number(t[s][0])||0;if(v<=0)return;if(en(v))b++;else{const q=v/k.m;if(Math.abs(q-Math.round(q))<Math.max(.011,Math.min(.05,q*.001)))a++;}});if(a>=3&&a>2*b){esM=true;dud.add(c);}}
    if(esM&&k.m)m2.add(c);const o={};Object.keys(t).forEach(s=>o[s]=(Number(t[s][0])||0)/(esM&&k.m?k.m:1));M.set(c,o);});
  return{M,m2,dud};};

// ── Venta en cajas ── en las claves con mínima en M2, la hoja y la plantilla traen unos meses en M2 y otros en cajas sin decirlo.
// Se reconoce por mes con todas esas claves juntas (cantidad entera tal cual = cajas; entera solo al dividir entre los M2 por caja = M2).
// uM: Map clave → true si su mínima es M2; may: Map clave → {mes: cajas de mayoreo ya convertidas}, para no dividirlas otra vez. Devuelve los meses corregidos
X.mesesM2=L=>{const n={};L.forEach(([f,i,v])=>{if(!(v>=3))return;const q=v/f,a=Math.abs(v-Math.round(v))<.012,b=Math.abs(q-Math.round(q))<Math.max(.012,Math.min(.05,q*.001));if(a!==b)(n[i]=n[i]||[0,0])[a?1:0]++;});
  return new Set(Object.keys(n).filter(i=>n[i][0]>n[i][1]).map(Number));};
X.ventaCajas=(B,uM,may)=>{const F=new Map();B.cat.forEach(k=>{if(!(k.m>0)||Math.abs(k.m-Math.round(k.m))<.02)return;if(uM.has(k.c))F.set(k.c,k.m);if(k.ant&&uM.has(k.ant)&&!F.has(k.ant))F.set(k.ant,k.m);});
  const L=[];Object.keys(B.ven).forEach(z=>{if(z!=='Tantoyuca')F.forEach((f,c)=>{const l=B.ven[z][c]||[];for(let i=0;i<l.length;i+=2)L.push([f,l[i],l[i+1]]);});});const S=X.mesesM2(L);
  if(S.size)Object.keys(B.ven).forEach(z=>F.forEach((f,c)=>{const l=B.ven[z][c];if(!l)return;B.ven[z][c]=l.map((v,j)=>{if(!(j%2)||!S.has(l[j-1]))return v;const y=z==='Tantoyuca'&&may&&may.get(c)?Math.min(v,Math.max(0,Number(may.get(c)[X.ym(l[j-1])])||0)):0;return Math.round((y+(v-y)/f)*1000)/1000;});}));
  return[...S].sort((a,b)=>a-b).map(X.ym);};

// ── Meses de inventario ── venta4 = suma de 4 meses (como la hoja: existencia ÷ (venta ÷ 4)); sin venta = null
X.meses=(cajas,venta4)=>venta4>0?cajas/(venta4/4):null;
X.GRUPO=a=>({AAA:'ALTA',A:'ALTA',B:'MEDIA',C:'MEDIA',X:'LENTA',Y:'LENTA',N:'NUEVOS'})[a]||'SIN CLASIFICAR';

// ── A qué sucursal se le puede pedir (pestaña MOVIMIENTOS): sobrantes de las paradas anteriores ──
X.RUTA={SANVER:['Tantoyuca','','Tantoyuca','Tantoyuca'],ALAMO:['Tihuatlan','','Tantoyuca','Alamo'],BODEGA:['Huejutla','','Tantoyuca','Huejutla'],'DEL CARMEN':['Tamazunchale','Huejutla','Tantoyuca','Tamazunchale'],'LA FUENTE':['Huejutla','','Tantoyuca','Huejutla'],'LA RIVERA':['Tuxpan','','Tantoyuca','Tuxpan'],MANTE:['Mante','Valles','Tantoyuca','Mante'],MARTINEZ:['Martinez','Alamo','Tantoyuca','Martinez'],NARANJOS:['Naranjos','Tuxpan','Tantoyuca','Naranjos'],'PUEBLO VIEJO':['Tampico','','Tantoyuca','Tampico'],TAMPICO:['Tampico','','Tantoyuca','Tampico'],TIHUATLAN:['Alamo','','Tantoyuca','Tihuatlan'],TUXPAN:['Tuxpan','Alamo','Tantoyuca','Tuxpan'],VALLES:['Valles','Tamazunchale','Huejutla','Valles'],ZACATIPAN:['Tamazunchale','Huejutla','Tantoyuca','Tamazunchale'],COATZINTLA:['Coatzintla','Alamo','Tantoyuca','Coatzintla']};
X.MOV={obj:4,max:5,min:{ALTA:4.5,NUEVOS:4.5,MEDIA:3,LENTA:2},dias:{AAA:125,A:125,B:168,C:168,N:168,X:0,Y:0}};
X.ORDENS=['SANVER','ALAMO','BODEGA','DEL CARMEN','LA FUENTE','LA RIVERA','MANTE','MARTINEZ','NARANJOS','PUEBLO VIEJO','TAMPICO','TIHUATLAN','TUXPAN','VALLES','ZACATIPAN','COATZINTLA'];
X.parada=(o,d)=>{if(o===d||!X.RUTA[o]||!X.RUTA[d])return 0;const z=X.RUTA[d][3];for(let i=0;i<3;i++)if(X.RUTA[o][i]&&X.RUTA[o][i]===z)return i+1;return 0;};
// D: Map sucursal → {ex, bo, vm, abc} de una clave; ct = cajas por tarima. Devuelve por sucursal {sob, nec, pedir, envia:[p1,p2,p3], reg}
X.movs=(D,ct)=>{const M=X.MOV,S=X.ORDENS.filter(s=>D.has(s)),o={};
  S.forEach(s=>{const x=D.get(s),dd=M.dias[x.abc],g=X.GRUPO(x.abc);let sob=0,nec=0;
    if(ct>0&&dd!=null){const kc=dd/30*x.vm,km=(M.min[g]!=null?M.min[g]:M.min.MEDIA)*x.vm,q=x.ex-Math.max(kc,km);if(q>0)sob=Math.floor(q/ct);}
    if(ct>0&&x.vm>0){const nd=M.obj*x.vm-x.ex-x.bo;if(nd>0)nec=Math.max(0,Math.min(rnd(nd/ct),Math.floor((M.max*x.vm-x.ex-x.bo)/ct)));}
    o[s]={sob,nec,pedir:'',envia:['','',''],reg:''};});
  S.forEach(s=>{if(s==='SANVER')return;
    let r=o[s].nec;const p=[];for(let i=1;i<=3&&r>0;i++)S.forEach(q=>{if(r>0&&X.parada(q,s)===i&&o[q].sob>0){const n=Math.min(r,o[q].sob);p.push([q,n]);r-=n;}});o[s].pedir=p;
    r=o[s].sob;if(r<=0)return;for(let i=1;i<=3;i++){const l=[];S.forEach(q=>{if(r>0&&X.parada(s,q)===i&&o[q].nec>0){const n=Math.min(r,o[q].nec);l.push([q,n]);r-=n;}});o[s].envia[i-1]=l;}
    const v=D.get('SANVER');o[s].reg=v&&ct>0?Math.max(0,Math.min(r,Math.floor((M.max*v.vm-v.ex)/ct))):0;});
  return o;};

// ── Comparativo de OCs: sistema, proveedor, seguimiento de la hoja y entradas reales ──
X.CAT={SUCURSAL:['Va a otra sucursal','Corregir el destino en el sistema o avisar al proveedor'],SIN_SISTEMA:['El proveedor la tiene y el sistema no','Revisar si falta la OC o esa clave en la OC'],CERRADA:['El proveedor la tiene y en el sistema está cerrada','Confirmar con el proveedor si aún la va a surtir'],CANTIDAD:['Cantidad distinta','Revisar cantidad y unidad de la OC'],RECIBIDA:['Ya se recibió y sigue abierta','Cerrar en el sistema'],CANCELADA:['Cancelada en el seguimiento y sigue abierta','Cancelar en el sistema'],PARCIAL:['Entrega parcial: el proveedor ya no tiene el resto','Cerrar el saldo o volver a pedirlo'],SOLO_SISTEMA:['Solo está abierta en el sistema','Preguntar al proveedor; si no existe, cancelarla'],POR_VALIDAR:['Sin reporte para comparar','Cargar el reporte completo del proveedor'],COINCIDE:['Coincide','Nada por hacer']};
X.sucSis=d=>{const n=norm(d);if(!n)return'SANVER';return{'M DE LA TORRE':'MARTINEZ','M. DE LA TORRE':'MARTINEZ','MARTINEZ DE LA TORRE':'MARTINEZ','EL CARMEN':'DEL CARMEN','TANTOYUCA':'SANVER','CIUDAD VALLES':'VALLES','CD VALLES':'VALLES'}[n]||n;};
X.comparar=(B,oc,rec,reps)=>{
  const pv=new Map(),sg=new Map(),rc=new Map(),out=[],eq=(a,b)=>Math.abs(a-b)<=0.03*Math.max(Math.abs(a),Math.abs(b))+0.01;
  reps.forEach(R=>R.lineas.forEach(o=>{if(!o.c||!o.oc)return;const q=o.oc+'|'+o.c,x=pv.get(q);if(x){x.m2+=o.m2;if(o.s&&!x.ss.includes(o.s))x.ss.push(o.s);}else pv.set(q,{m2:o.m2,ss:[o.s||'?'],p:R.prov,fp:o.fp,ped:o.ped,et:o.et});}));
  (B.seg||[]).forEach(x=>{const q=x[1]+'|'+x[2],y=sg.get(q);if(!y||x[5]==='PEN'||(x[5]==='REC'&&y.e==='CAN'))sg.set(q,{e:x[5],s:x[3],m2:x[4],fr:x[7],fac:x[8]});});
  (rec||[]).forEach(r=>{const q=Number(r.folio_oc)+'|'+Number(r.clave),x=rc.get(q)||{q:0,f:null};x.q+=num(r.cantidad);const f=String(r.fecha||'').slice(0,10);if(!x.f||f>x.f)x.f=f;rc.set(q,x);});
  const vis=new Set();
  oc.forEach(l=>{const c=Number(l.clave),k=B.K.get(c);if(!k)return;const q=Number(l.folio)+'|'+c,p=pv.get(q),h=sg.get(q),r=rc.get(q);
    const ab=!l.cerrada_en&&!l.cancelada&&num(l.cantidad_pend)>0;vis.add(q);if(!ab&&!p)return;
    const pend=num(l.cantidad_pend),u=norm(l.uc),ref=p?p.m2:h?h.m2:0;let m2=/^METRO|^M2/.test(u)?pend:u==='CAJA'?pend*k.m:ref&&!eq(pend,ref)&&eq(pend*k.m,ref)?pend*k.m:pend;
    const pr=/DAL.?TILE/i.test(l.proveedor||'')?'DALTILE':/LAMOSA|PORCELANITE/i.test(l.proveedor||'')?'LAMOSA':norm(l.proveedor),R=reps.find(x=>x.prov===pr),fo=String(l.fecha_oc||'').slice(0,10);
    const sS=X.sucSis(l.entrega_directa?l.destino||'(sin destino)':l.destino),sR=p?p.ss.join(' / '):h?h.s:null,rq=r&&num(l.cantidad_ped)?r.q/num(l.cantidad_ped):0;
    let cat;
    if(p)cat=!ab?'CERRADA':!p.ss.includes(sS)||p.ss.length>1?'SUCURSAL':eq(p.m2,m2)?'COINCIDE':'CANTIDAD';
    else if(rq>=0.97||(h&&h.e==='REC'&&!r))cat='RECIBIDA';
    else if(h&&h.e==='CAN')cat='CANCELADA';
    else if(h&&h.e==='REC')cat='PARCIAL';
    else if(!R||!R.completo||(R.fecha&&fo>R.fecha))cat=h&&h.e==='PEN'?(sR&&sR!==sS?'SUCURSAL':'COINCIDE'):'POR_VALIDAR';
    else if(h&&h.e==='PEN'&&h.fac)cat=sR&&sR!==sS?'SUCURSAL':'COINCIDE';
    else if(rq>0)cat='PARCIAL';
    else cat='SOLO_SISTEMA';
    const edS=sS!=='SANVER',edR=sR?!/^SANVER$/.test(sR):null;
    out.push({cat,oc:Number(l.folio),c,n:k.n,p:pr,fo,sS,sR,edS,edR,ed:sR==null?'':sS===sR?'OK':edS!==edR?'TIPO':'SUC',m2:ab?m2:0,mP:p?p.m2:null,mR:r?r.q:null,fR:r?r.f:h&&h.fr||null,h:h?h.e:null,et:p?p.et:null,obs:l.observaciones||''});});
  pv.forEach((p,q)=>{if(vis.has(q))return;const[o,c]=q.split('|').map(Number),k=B.K.get(c),h=sg.get(q),r=rc.get(q);out.push({cat:'SIN_SISTEMA',oc:o,c,n:k?k.n:'',p:p.p,fo:p.fp,sS:null,sR:p.ss.join(' / '),edS:null,edR:!p.ss.includes('SANVER'),ed:'',m2:0,mP:p.m2,mR:r?r.q:null,fR:r?r.f:null,h:h?h.e:null,et:p.et,obs:''});});
  return out;};

// ── Venta mensual por zona desde la plantilla de ventas (VENTAS_MF_SUCURSALES + VENTAS_MAYOREO + CONVERSIONES) ──
// Solo agrega meses nuevos; los ya guardados no cambian. mapa: sucursal → zona. Devuelve {base, nuevos, aviso}
X.SUCZONA={AHUATENO:'Tantoyuca',ARISTA:'Tantoyuca',CENTRO:'Bodega',ATLAPEXCO:'Bodega',CHICONTEPEC:'Tantoyuca',MERCADO:'Tantoyuca',MORA:'Tantoyuca',PINTURAS:'Tantoyuca','SAN SEBASTIAN':'Tantoyuca',TEMPOAL:'Tantoyuca',EBANO:'Tantoyuca',TAMIAHUA:'La Rivera-Tamiahua'};
X.agregarVentas=(B,ao,mesFin,mesDe,factores)=>{
  const u=X.mi(B.completo),fin=X.mi(mesFin);if(fin<=u)return{nuevos:[],aviso:'Pisos ya tiene la venta hasta '+B.completo+'.'};
  const Z=new Map(B.zonas.map(z=>[z.s,z.z])),ck=new Set();B.cat.forEach(k=>{ck.add(k.c);if(k.ant)ck.add(k.ant);});
  const ac={},rev={g:0,n:0},vistos=new Set(),esF=(k,un,fa)=>k&&k.m>0&&(/^METRO|^M2/.test(un)||Math.abs(fa/k.m-1)<.02);let S2=new Set();
  const lee=(A,may)=>{if(!A||!A.length)throw new Error('falta la hoja '+(may?'VENTAS_MAYOREO':'VENTAS_MF_SUCURSALES'));const h=A[0].map(norm),ic=h.findIndex(x=>x==='CLAVE'||x==='IDART'),is=h.indexOf('SUCURSAL'),iu=h.findIndex(x=>/^UNIDAD/.test(x));
    const ms=[];A[0].forEach((x,j)=>{const m=mesDe(x);if(m){const i=X.mi(m);if(i>=u&&i<=fin)ms.push([j,i]);}});ms.forEach(m=>{if(!may)vistos.add(m[1]);});
    if(!may){const L=[];for(const r of A.slice(1)){const k=B.K.get(cla(r[ic]));if(k&&esF(k,iu>=0?norm(r[iu]):'',factores&&factores.get(k.c)||1))ms.forEach(([j,i])=>L.push([k.m,i,num(r[j])]));}S2=X.mesesM2(L);}
    for(const r of A.slice(1)){const c=cla(r[ic]);if(!c||!ck.has(c))continue;const s=may?'SANVER':norm(r[is]),z=Z.get(s)||X.SUCZONA[s];if(!z)continue;
      const k=B.K.get(c),un=iu>=0?norm(r[iu]):'',d=/^METRO|^M2/.test(un)&&k&&k.m?k.m:1,fa=!may&&factores&&factores.get(c)||1;
      ms.forEach(([j,i])=>{const q=!may&&esF(k,un,fa)?num(r[j])/(S2.has(i)?k.m:1):num(r[j])/d/fa;if(!q)return;if(i===u)rev.n+=q;const o=ac[z]=ac[z]||{},l=o[c]=o[c]||{};l[i]=(l[i]||0)+q;});}};
  lee(ao.tiendas,false);lee(ao.mayoreo,true);
  const nuevos=[];for(let i=u+1;i<=fin;i++)if(vistos.has(i))nuevos.push(i);if(nuevos.length!==fin-u)throw new Error('la plantilla no trae todos los meses entre '+B.completo+' y '+mesFin);
  Object.values(B.ven).forEach(o=>Object.values(o).forEach(l=>{for(let i=0;i<l.length;i+=2)if(l[i]===u)rev.g+=l[i+1];}));
  Object.keys(ac).forEach(z=>{const o=B.ven[z]=B.ven[z]||{};Object.keys(ac[z]).forEach(c=>nuevos.forEach(i=>{const q=ac[z][c][i];if(q){(o[c]=o[c]||[]).push(i,Math.round(q*1000)/1000);}}));});
  const dif=rev.g?rev.n/rev.g-1:0;B.completo=mesFin;
  return{nuevos:nuevos.map(X.ym),aviso:Math.abs(dif)>0.1?'La venta de '+X.ym(u)+' en la plantilla difiere '+Math.round(dif*100)+'% de la guardada para pisos: revisar unidades antes de usar la propuesta.':''};};
X.empacar=B=>({zonas:B.zonas,cat:B.cat,ven:B.ven,seg:B.seg,exi:B.exi,exS:B.exS||{},completo:B.completo});
if(typeof module!=='undefined')module.exports=X;
})(typeof window!=='undefined'?window:globalThis);
