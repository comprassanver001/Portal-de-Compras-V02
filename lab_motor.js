// Portal de Compras V2 · LABORATORIO · motor de pronóstico y niveles de inventario
// Ambiente de pruebas: este archivo NO lo usa el portal de producción.
// Sin dependencias. El mismo código corre en el navegador (window.LAB) y en la prueba histórica (Node).
//
// Convención: una serie es un arreglo de ventas mensuales alineado a una lista global de meses.
//   o  = posición del primer mes a pronosticar (la historia es [0, o)).
//   m0 = mes del año (0 = enero) de la posición 0.
//   v  = arreglo 0/1 del mismo largo: 1 = el mes cuenta, 0 = no cuenta (agotado, antes de la primera venta…).
(function(root){
'use strict';
const L={VERSION:'0.8.0'};

// ── Variables del cálculo (todas modificables; estos son los valores sugeridos) ──
L.PARAM={
  // Nivel de venta
  HIST:12,            // meses de historia para el nivel
  MEDIA_VIDA:6,       // un mes de hace MEDIA_VIDA meses pesa la mitad que el último
  TOPE_PICO:5,        // un mes se topa a TOPE_PICO × la mediana de los meses con venta
  // Crecimiento por grupo (últimos 12 meses contra los 12 previos)
  CREC_MIN:-0.20, CREC_MAX:0.25, CREC_AMORT:0.5, CREC_MIN_CLAVES:5,
  // Índice de temporada (sub-subgrupo → subgrupo → grupo)
  IDX_K:10,           // con IDX_K clave-años pesa la mitad lo propio y la mitad el nivel superior
  IDX_MIN:0.3, IDX_MAX:3, IDX_MESES_MIN:6, IDX_TOPE:4,
  // Venta intermitente
  SBA_ALFA:0.10, TSB_ALFA:0.10, TSB_BETA:0.10,
  // Tendencia amortiguada
  TEND_ALFA:0.30, TEND_BETA:0.10, TEND_PHI:0.85, TEND_HIST:24,
  // Mismo mes del año pasado
  ANIO_CREC_MIN:0.7, ANIO_CREC_MAX:1.4,
  // Meses sospechosos de agotado cuando no hay dato de existencia
  REGULAR:10, RACHA:2,
  // Selección del método por clave
  H_SEL:3,            // se compara la venta acumulada de H_SEL meses
  ORIGENES:18,        // meses de prueba que se miran hacia atrás
  MIN_ORIGENES:12,    // con menos pruebas la clave usa el método de su tipo de venta
  MARGEN:0.30,        // el método propio debe ganarle 30% al del tipo para usarse (con menos margen, elegir por clave no mejoró en la prueba)
  // Rango e inventario
  SERVICIO:{'SAGRADOS':0.98,'ALTA ROTACION':0.95,'MEDIA ROTACION':0.90,'LENTA ROTACION':0.85,'NUEVOS':0.90},
  SERVICIO_DEF:0.90,
  TE_FUENTE:0,        // 0 = T. entrega del portal; 1 = el real medido con las recepciones (si la clave o su proveedor tienen dato)
  TE_CUANTIL:0.8,     // tiempo de entrega real: el que cubre esta parte de las OCs (incluye su variación)
  OFERTAS_ACTIVA:1,   // sumar la distribución adicional de las ofertas cargadas
  APERTURAS_ACTIVA:1, // sumar las aperturas de tiendas capturadas
  DIAS_REACCION:7,    // días entre que suena la alarma y se levanta el pedido (se suman al T. entrega)
  COBERTURA_MESES:0,  // meses de venta que debe cubrir cada pedido; 0 = los meses objetivo de cada clave
  // Red: mayoreo y tiendas Mas Ferre
  RED_ACTIVA:1,       // 1 = ajustar «pedir hasta» con el inventario y el número base de las tiendas
  RED_MESES:24,       // meses para medir qué parte de la venta de tiendas surte el CEDI
  RED_MESES_MALOS:['2026-03','2026-08'],   // meses con venta MF incompleta: no se usan
  LLENADO:1,          // 1 = claves con llenado de tiendas: la venta a pronosticar es lo que se vende al cliente (mayoreo + venta de las tiendas), no lo que el CEDI mandó a llenar tiendas
  LLENADO_MESES_MF:6, // tiendas con más de estos meses de venta en inventario (y arriba de su número base)
  LLENADO_MIN:20,     // piezas mínimas mandadas de más a las tiendas en 12 meses
  LLENADO_PARADO:0.5, // parte mínima de lo mandado de más que sigue en las tiendas
  // Mes en curso: usar la venta que ya lleva el mes para ajustar el pronóstico
  PARCIAL_ACTIVA:0,   // 1 = usar la venta del mes en curso (por omisión no: solo meses cerrados, decisión del 24-nov-2026)
  PARCIAL_MIN_AVANCE:0.2,   // no se usa antes de que haya transcurrido esta parte del mes (pocos días dicen poco)
  PARCIAL_TOPE:2,     // el ritmo del mes no puede proyectar más de TOPE veces (ni menos de 1/TOPE) lo pronosticado
  CON_BO:1,           // 1 = el BO del CEDI cuenta como disponible (decisión 24-nov-2026: los pedidos en tránsito se restan siempre)
  FACT_ALARMA:1.2,    // regla actual del portal: alarma con menos de T. entrega × este factor
  H_MAX:9,            // horizonte máximo que se puede probar con el historial
  // Regla de temporalidad y picos (24-nov-2026)
  REGLA_TEMP:1,       // 1 = todas las claves usan la regla (ritmo base suavizado × temporada); 0 = el método que elija la prueba
  PICO_SUAVIZA:0,     // 1 = los picos que no se repiten se quitan del ritmo base; 0 = solo se detectan y reportan (la prueba con historial dio pronósticos más cortos al quitarlos)
  PICO_VECES:2.5,     // un mes es pico si vende más de PICO_VECES × su venta normal…
  PICO_PZAS:3,        // …y al menos PICO_PZAS piezas más que su venta normal
  PICO_MESES:6,       // venta normal de un mes = mediana de los PICO_MESES meses anteriores (versión mensual)
  PICO_DIAS:28,       // venta normal de un día = mediana de los PICO_DIAS días anteriores (versión diaria)
  PICO_DUR:5,         // con venta diaria: hasta PICO_DUR días seguidos es pico; más es cambio de nivel
  PICO_ALERTA:0.40,   // alerta «mes dominado por pico» si el pico es más de esta parte de la venta del mes
  RITMO_PCT:0.70,     // si vendió en al menos esta parte de sus meses con inventario: nivel ponderado; si no, promedio de los meses suavizados
  ESC_PROPIA:0,       // 1 = usar la temporada propia de la clave cuando tenga 2 años y ESC_PZAS; 0 = siempre la de su familia (la propia aumentó el error en la prueba)
  ESC_PZAS:30,        // temporada propia de la clave si vendió al menos ESC_PZAS en ese mes del año anterior (y tiene 2 años); si no, la de su familia
  ESC_DIF:0.15,       // si los escalones de distintos años difieren más de esto: «temporalidad variable» y se compra con el más bajo
  FASE_BAJA:0.95, FASE_SUBE:1.05, // escalón del mes siguiente: menor = BAJANDO, mayor = SUBIENDO
  TOPE_PRON:0,        // >0: el pronóstico no pasa de TOPE_PRON × el ritmo del último mes con su temporada (0 = sin tope; con 2 la prueba quedó más corta)
  COB_BAJANDO_SEM:4,
  CORTE_TEMPORADA:1,  // 1 = la compra no cubre la siguiente temporada alta (mes con índice ≥ EST_ALTA después de meses bajos): eso va como «compra estratégica»  // si la temporada va BAJANDO, la compra cubre como máximo estas semanas (lo demás es «compra estratégica»)
  SEG_TEMPORADA:1,    // 1 = el inventario de seguridad usa los errores de los mismos meses del año (±1), de la misma familia
  EST_BAJA:0.8,       // periodo de temporada baja: su índice de temporada promedio es menor a esto
  EST_ALTA:1.25,      // periodo de temporada alta: su índice promedio es mayor a esto
  EST_K:60,           // peso de los errores de esos meses contra los de todo el año: con EST_K errores pesan la mitad
  EST_MIN_POZO:30,    // mínimo de errores de esos meses en la familia; si no alcanza, subgrupo, tipo de venta y al final todo el año
  K_MEZCLA:8,         // con K_MEZCLA pruebas pesa la mitad el error propio y la mitad el del tipo
  SEG_MAX:6,          // el inventario de seguridad no pasa de SEG_MAX meses de venta esperada (0 = sin tope)
  PISO_ESCALA:0.25,   // el error se mide contra al menos 25% de la venta promedio
  // Calificación de confiabilidad
  CONF_A:0.25, CONF_B:0.50, CONF_MIN_PRUEBAS:10
};
// Tiempo de entrega real (días) de una clave: cuantil TE_CUANTIL de sus OCs completas, mezclado con el de su proveedor.
// Peso de la clave = n ÷ (n + 3): con 3 OCs propias pesa la mitad. Sin proveedor con 5 OCs, la clave necesita 3 propias. Si no, null.
L.teReal=(k,prov,P)=>{
  const qd=(a,p)=>{const b=a.slice().sort((x,y)=>x-y);const i=(b.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return b[lo]+(b[hi]-b[lo])*(i-lo);};
  const p=P.TE_CUANTIL||0.8,a=k.teA||[],b=(prov&&k.tePv&&prov[k.tePv])||[],n=a.length,nP=b.length;
  if(nP<5&&n<3)return null;
  const qc=n?qd(a,p):null,qp=nP>=5?qd(b,p):null,w=qp==null?1:n/(n+3);
  return{q:Math.round(Math.max(1,w*(qc||0)+(1-w)*(qp||0))*10)/10,n,nP,prov:k.tePv||'',med:n?Math.round(qd(a,0.5)*10)/10:null,fuente:qp==null?'clave':n?'clave y proveedor':'proveedor'};
};
// Demanda planeada por mes (posición 0 = mes en curso). Ofertas: la distribución adicional a tiendas y mayoreo, tal cual la planeó el
// desarrollador (sale toda del CEDI). Aperturas: inventario inicial de la tienda nueva en su mes de apertura y su venta en los meses
// siguientes (con temporada); se multiplica después por la parte de la venta de tiendas que surte el CEDI.
L.extras=(k,f,I,mo0,P)=>{
  const m=new Float64Array(14),apm=new Float64Array(14),apb=new Float64Array(14),of=[],ap=[];
  // la distribución de una oferta sale del CEDI antes de que empiece la oferta: se toma completa al inicio de su mes; la del mes en curso ya salió
  if(P.OFERTAS_ACTIVA)(k.of||[]).forEach(o=>{if(o.j<1||o.j>13)return;const q=(o.t||0)+(o.my||0);if(q>0){m[o.j]+=q;of.push(o);}});
  // el inventario inicial de la tienda nueva sale del CEDI antes de abrir: al inicio de su mes (si abre este mes, repartido en lo que queda)
  (k.ap||[]).forEach(a=>{if(a.j<0||a.j>13)return;let tot=0;if(a.j>=1)apb[a.j]+=a.base||0;else apm[a.j]+=a.base||0;tot+=a.base||0;
    for(let j=a.j;j<14;j++){const v=(a.v||0)*(I?I[(mo0+j)%12]:1)*(j===a.j?(a.fr!=null?a.fr:0.5):1);apm[j]+=v;tot+=v;}
    if(tot>0)ap.push(a);});
  return{m,apm,apb,of,ap};
};
// Suma de la demanda planeada dentro de los próximos h meses contados desde hoy (p0 = parte del mes en curso que ya pasó)
L.extraEn=(m,p0,h)=>{let s=0;for(let j=0;j<m.length;j++){const a=Math.max(0,j-p0),b=Math.min(h,j+1-p0);if(b>a)s+=m[j]*(b-a)/Math.max(1e-9,(j+1-p0)-Math.max(0,j-p0));}return s;};
// Ofertas: cantidades al inicio de cada mes; entran si el mes empieza antes de h meses contados desde hoy
L.extraIni=(m,p0,h)=>{let s=0;for(let j=1;j<m.length;j++)if(j-p0<h)s+=m[j];return s;};
// ── Archivo de ofertas de SANVER ──
// hojas = [{nombre, aoa}]. Busca en cada hoja el renglón de encabezados con «ID» y columnas «PLAN ó 30%» (una por tienda; el nombre de la
// tienda va en el renglón de arriba). Regresa por hoja las claves con su distribución adicional por tienda.
L.MESES_ES=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
L.ofertasLeer=hojas=>{
  const N=x=>String(x==null?'':x).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  const num=x=>{if(typeof x==='number')return x;const v=Number(String(x==null?'':x).replace(/,/g,''));return isFinite(v)?v:0;};
  const out=[];
  hojas.forEach(({nombre,aoa})=>{
    let h=-1;for(let i=0;i<Math.min(12,aoa.length);i++){const r=(aoa[i]||[]).map(N);if(r.indexOf('ID')>=0&&r.some(c=>c.startsWith('PLAN')))if(h<0)h=i;}
    if(h<0)return;
    const H=(aoa[h]||[]).map(N),A=(h>0?aoa[h-1]:[])||[],iID=H.indexOf('ID'),iD=H.indexOf('DESCRIPCION'),iV=H.indexOf('VIGENCIA');
    const cols=[];H.forEach((c,j)=>{if(c.startsWith('PLAN')){const t=N(A[j])||N(nombre).replace(/^OF\s+/,'');cols.push([j,t]);}});
    const iMy=H.findIndex(c=>c.indexOf('MAYOREO')>=0&&(c.indexOf('DIST')>=0||c.indexOf('VOLUMEN')>=0||c.indexOf('PLAN')>=0));
    const filas=new Map();let sec='';
    for(let i=h+1;i<aoa.length;i++){const r=aoa[i]||[],c=Math.round(num(r[iID]));
      if(!(c>0)){if(iD>=0&&r[iD])sec=String(r[iD]).trim();continue;}
      let x=filas.get(c);if(!x){x={clave:c,desc:iD>=0?String(r[iD]||'').trim():'',vig:iV>=0&&r[iV]?String(r[iV]).trim():'',sec,t:{},vt:0,my:0};filas.set(c,x);}
      cols.forEach(([j,t])=>{const q=num(r[j]);if(q>0){x.t[t]=(x.t[t]||0)+q;x.vt+=q;}});
      if(iMy>=0){const q=num(r[iMy]);if(q>0)x.my+=q;}}
    const f=[...filas.values()];
    out.push({hoja:nombre,tiendas:cols.map(c=>c[1]),filas:f,conVol:f.filter(x=>x.vt>0||x.my>0).length,total:f.reduce((a,x)=>a+x.vt+x.my,0),mayoreo:iMy>=0,
      mes:(()=>{const n=N(nombre);const m=L.MESES_ES.findIndex(z=>n.indexOf(z)>=0);return m>=0?m+1:null;})()});
  });
  return out;
};
L.METODOS={
  EST:'Nivel con temporada y crecimiento',
  REC:'Últimos meses con temporada',
  P12:'Promedio 12 meses',
  SBA:'Intermitente (tamaño ÷ intervalo)',
  TSB:'Intermitente (probabilidad × tamaño)',
  TEND:'Tendencia amortiguada',
  ANIO:'Mismo mes del año pasado',
  MEZ:'Mezcla nivel + año pasado',
  CMB:'Combinado (nivel con temporada + promedio 12)',
  CM3:'Combinado de tres (nivel, promedio 12, intermitente)',
  REGLA:'Regla de temporalidad (ritmo base × temporada de la familia)',
  PORTAL:'Método actual del portal'
};
L.params=p=>{const o=Object.assign({},L.PARAM,p||{});o.SERVICIO=Object.assign({},L.PARAM.SERVICIO,(p&&p.SERVICIO)||{});o.CON_BO=1;// los pedidos en tránsito se restan siempre, aunque una publicación anterior lo tenga apagado
  return o;};

// ── Utilidades ──
const mediana=a=>{if(!a.length)return NaN;const b=Array.from(a).sort((x,y)=>x-y);const n=b.length;return n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2;};
const clip=(x,a,b)=>Math.min(b,Math.max(a,x));
// Cuantil (interpolado) de un arreglo YA ordenado
// Posición p×(n+1): con pocas pruebas no se subestima el extremo (corrección de muestra chica)
const cuantilOrd=(b,p)=>{const n=b.length;if(!n)return NaN;if(n===1)return b[0];const h=clip(clip(p,0,1)*(n+1)-1,0,n-1),i=Math.floor(h);return i>=n-1?b[n-1]:b[i]+(h-i)*(b[i+1]-b[i]);};
L.mediana=mediana;L.cuantilOrd=cuantilOrd;
// Suma de los primeros H meses de f (H puede ser fraccional)
L.acum=(f,H,desde)=>{let t=0;const d=desde||0;for(let k=0;k<Math.ceil(H);k++){const x=f[d+k];if(x==null||isNaN(x))return NaN;t+=Math.min(1,H-k)*x;}return t;};

// ── Meses que cuentan ──
// Sin dato de existencia: clave regular (vendió ≥ REGULAR de los 12 meses previos) con una racha de ≥ RACHA meses en cero = sospechoso de agotado.
// Solo se mira la historia anterior a o (nunca información futura).
L.validos=(s,o,P,extra,lleg)=>{
  const v=new Uint8Array(s.length);let ini=-1;
  for(let t=0;t<o;t++)if(s[t]>0){ini=t;break;}
  // desde la llegada de la clave (primera existencia): los meses con inventario sin venta también cuentan
  if(lleg!=null&&lleg>=0&&lleg<o&&(ini<0||lleg<ini))ini=lleg;
  if(ini<0)return v;
  for(let t=ini;t<o;t++){
    v[t]=1;
    if(extra&&extra[t]===0){v[t]=0;continue;}
    if(s[t]>0)continue;
    let n=0;for(let i=1;i<=12&&t-i>=0;i++)if(s[t-i]>0)n++;
    if(n<P.REGULAR)continue;
    let r=1;for(let x=t-1;x>=0&&!(s[x]>0);x--)r++;
    for(let x=t+1;x<o&&!(s[x]>0);x++)r++;
    if(r>=P.RACHA)v[t]=0;
  }
  return v;
};

// ── Índices de temporada por familia (sin información futura) ──
// items: [{s, v, llaves:[subsub, sub, grupo]}]. Devuelve función llaves → Float64Array(12) (promedio 1).
L.indices=(items,o,m0,P)=>{
  const niv=[new Map(),new Map(),new Map()];
  const get=(M,k)=>{let x=M.get(k);if(!x){x={s:new Float64Array(12),n:new Float64Array(12),c:0};M.set(k,x);}return x;};
  for(const it of items){
    if(it.consulta)continue;
    const s=it.s,v=it.v;
    for(let fin=o;fin-12>=0;fin-=12){
      const a=fin-12;let tot=0,nv=0,nz=0;
      for(let t=a;t<fin;t++)if(v[t]){tot+=s[t];nv++;if(s[t]>0)nz++;}
      if(nv<10||nz<P.IDX_MESES_MIN||!(tot>0))continue;
      const prom=tot/nv;
      for(let j=0;j<3;j++){
        const x=get(niv[j],it.llaves[j]);x.c++;
        for(let t=a;t<fin;t++)if(v[t]){const mo=(m0+t)%12;x.s[mo]+=Math.min(P.IDX_TOPE,s[t]/prom);x.n[mo]++;}
      }
    }
  }
  const norm=I=>{let t=0;for(let i=0;i<12;i++){I[i]=clip(I[i],P.IDX_MIN,P.IDX_MAX);t+=I[i];}t/=12;for(let i=0;i<12;i++)I[i]/=t;return I;};
  const uno=new Float64Array(12).fill(1);
  const res=[new Map(),new Map(),new Map()];
  const mezcla=(x,padre)=>{const I=new Float64Array(12);for(let i=0;i<12;i++){const n=x.n[i];const propio=n>0?x.s[i]/n:padre[i];I[i]=(n*propio+P.IDX_K*padre[i])/(n+P.IDX_K);}return norm(I);};
  niv[2].forEach((x,k)=>res[2].set(k,mezcla(x,uno)));
  // el subgrupo necesita saber su grupo, y el sub-subgrupo su subgrupo: se toma de la primera clave que los trae
  const padreDe=[new Map(),new Map()];
  for(const it of items){if(!padreDe[0].has(it.llaves[0]))padreDe[0].set(it.llaves[0],it.llaves[1]);if(!padreDe[1].has(it.llaves[1]))padreDe[1].set(it.llaves[1],it.llaves[2]);}
  niv[1].forEach((x,k)=>res[1].set(k,mezcla(x,res[2].get(padreDe[1].get(k))||uno)));
  niv[0].forEach((x,k)=>res[0].set(k,mezcla(x,res[1].get(padreDe[0].get(k))||res[2].get(padreDe[1].get(padreDe[0].get(k)))||uno)));
  const f=ll=>res[0].get(ll[0])||res[1].get(ll[1])||res[2].get(ll[2])||uno;
  f.tablas=res;f.cuentas=niv;return f;
};

// ── Crecimiento por grupo (amortiguado) ──
L.crecimiento=(items,o,P)=>{
  const out=new Map();if(o<24)return k=>1;
  const por=new Map();
  for(const it of items){
    if(it.consulta)continue;
    let a=0,na=0,b=0,nb=0;
    for(let t=o-12;t<o;t++)if(it.v[t]){a+=it.s[t];na++;}
    for(let t=o-24;t<o-12;t++)if(it.v[t]){b+=it.s[t];nb++;}
    if(na<6||nb<6||!(a>0)||!(b>0))continue;
    const k=it.llaves[2];(por.get(k)||por.set(k,[]).get(k)).push((a/na)/(b/nb));
  }
  por.forEach((a,k)=>{if(a.length>=P.CREC_MIN_CLAVES)out.set(k,Math.pow(clip(mediana(a),1+P.CREC_MIN,1+P.CREC_MAX),P.CREC_AMORT));});
  const f=k=>out.get(k)||1;f.tabla=out;return f;
};

// ── Métodos de pronóstico: cada uno devuelve Float64Array(H) con la venta mensual de o, o+1, … ──
const nivel=(s,v,o,I,m0,hist,mv,tope)=>{
  const a=Math.max(0,o-hist);const y=[],w=[],nz=[];
  for(let t=a;t<o;t++){if(!v[t])continue;const d=s[t]/I[(m0+t)%12];y.push(d);w.push(Math.pow(0.5,(o-1-t)/mv));if(s[t]>0)nz.push(d);}
  if(!y.length)return 0;
  const med=nz.length?mediana(nz):Infinity;let sy=0,sw=0;
  for(let i=0;i<y.length;i++){sy+=Math.min(y[i],tope*med)*w[i];sw+=w[i];}
  return sw>0?sy/sw:0;
};
L.nivel=nivel;
// ── Picos ──
// Venta normal de un mes = mediana de los PICO_MESES meses válidos anteriores (incluye ceros).
// Es pico si vende > PICO_VECES × normal y ≥ PICO_PZAS piezas más. Si el mismo mes del año fue pico en otro año (±1 o ±2 años), es
// PICO RECURRENTE (temporada, Navidad…): se deja en la historia porque forma parte de la temporada. Los demás se reemplazan por la venta normal.
// dd (opcional): por mes [venta, venta de pico, alerta] calculado con la venta diaria; manda sobre la versión mensual.
L.suavizar=(s,v,P,dd)=>{
  const n=s.length,out=Float64Array.from(s),pico=new Float64Array(n),es=new Uint8Array(n),norm=new Float64Array(n),al=new Array(n).fill(null);
  for(let t=0;t<n;t++){
    if(dd&&dd[t]){pico[t]=Math.max(0,Math.min(s[t],dd[t][1]||0));if(pico[t]>0)es[t]=1;al[t]=dd[t][2]||null;norm[t]=s[t]-pico[t];continue;}
    if(!v[t])continue;const a=[];for(let x=t-1;x>=0&&a.length<P.PICO_MESES;x--)if(v[x])a.push(s[x]);
    if(a.length<3)continue;const md=mediana(a);norm[t]=md;
    if(md>0&&s[t]>P.PICO_VECES*md&&s[t]-md>=P.PICO_PZAS){es[t]=1;pico[t]=s[t]-md;}
  }
  const rec=new Uint8Array(n);
  for(let t=0;t<n;t++)if(es[t])for(const d of [-24,-12,12,24]){const x=t+d;if(x>=0&&x<n&&es[x]){rec[t]=1;break;}}
  for(let t=0;t<n;t++){if(es[t]&&!rec[t]&&(P.PICO_SUAVIZA||(dd&&dd[t])))out[t]=s[t]-pico[t];if(es[t]&&s[t]>0&&pico[t]/s[t]>P.PICO_ALERTA&&!al[t])al[t]='mes dominado por pico';}
  return{s:out,pico,es,rec,al};
};
// ── Venta diaria → resumen por mes (Parte A de la regla) ──
// dias: Map clave → Map 'AAAA-MM-DD' → piezas (ya sin entregas directas). Devuelve Map clave → Map mes → {venta,pico,dv,dp,alerta}.
// Venta normal de un día = mediana de los PICO_DIAS días anteriores (incluye ceros). Día pico: > PICO_VECES × normal y ≥ PICO_PZAS más.
// Días pico seguidos (o separados por 1 día): hasta PICO_DUR días = pico (se quita lo que pasa de lo normal); más = cambio de nivel (se respeta).
// Más de 2 picos separados en un mes = «mes irregular»: no se quita nada.
// ed (opcional): Map clave → {'AAAA-MM': piezas de entrega directa del mes}. La venta diaria no trae la entrega directa por separado,
// así que se quita del mes empezando por los días más grandes (bajándolos a la venta normal del mes) y, si sobra, de todos los días en proporción.
L.quitarED=(v,t0,iso,edC)=>{
  if(!edC)return 0;const porMes=new Map();for(let i=0;i<v.length;i++){const m=iso(t0+i*864e5).slice(0,7);if(edC[m]>0)(porMes.get(m)||porMes.set(m,[]).get(m)).push(i);}
  let tot=0;porMes.forEach((ix,m)=>{let rest=edC[m];const con=ix.filter(i=>v[i]>0),md=mediana(con.map(i=>v[i]));
    con.sort((a,b)=>v[b]-v[a]);for(const i of con){if(rest<=0)break;const q=Math.min(rest,Math.max(0,v[i]-md));v[i]-=q;rest-=q;tot+=q;}
    if(rest>0){const sum=con.reduce((a,i)=>a+v[i],0);if(sum>0){const f=Math.min(1,rest/sum);con.forEach(i=>{const q=v[i]*f;v[i]-=q;tot+=q;});}}});
  return tot;
};
L.diario=(dias,P,ed)=>{
  const out=new Map(),ds=d=>Date.parse(d+'T00:00:00Z'),iso=x=>new Date(x).toISOString().slice(0,10);
  dias.forEach((m,c)=>{
    const ks=[...m.keys()].sort();if(!ks.length)return;const t0=ds(ks[0]),t1=ds(ks[ks.length-1]),n=Math.round((t1-t0)/864e5)+1;
    const v=new Float64Array(n);m.forEach((q,d)=>{v[Math.round((ds(d)-t0)/864e5)]+=q;});
    const edQ=L.quitarED(v,t0,iso,ed&&ed.get(c));
    const nor=new Float64Array(n),pk=new Uint8Array(n);
    for(let i=0;i<n;i++){if(i<7)continue;const a=[];for(let j=Math.max(0,i-P.PICO_DIAS);j<i;j++)a.push(v[j]);const md=mediana(a);nor[i]=md;
      if(v[i]>P.PICO_VECES*md&&v[i]-md>=P.PICO_PZAS)pk[i]=1;}
    // episodios de días pico
    const quita=new Uint8Array(n),cambio=new Uint8Array(n);
    for(let i=0;i<n;){if(!pk[i]){i++;continue;}let j=i,last=i;while(j+1<n&&(pk[j+1]||(j+2<n&&pk[j+2]&&!pk[j+1]))){j++;if(pk[j])last=j;}
      let dur=0;for(let x=i;x<=last;x++)if(pk[x])dur++;
      for(let x=i;x<=last;x++)if(pk[x]){if(dur<=P.PICO_DUR)quita[x]=1;else cambio[x]=1;}
      i=last+1;}
    const R=new Map();
    for(let i=0;i<n;i++){const mes=iso(t0+i*864e5).slice(0,7);let r=R.get(mes);if(!r)R.set(mes,r={venta:0,pico:0,dv:0,dp:0,ep:0,ult:-9,cambio:false,alerta:null});
      r.venta+=v[i];if(v[i]>0)r.dv++;if(quita[i]){r.dp++;r.pico+=v[i]-nor[i];if(i-r.ult>2)r.ep++;r.ult=i;}if(cambio[i])r.cambio=true;}
    R.forEach(r=>{if(r.ep>2){r.alerta='mes irregular, revisar';r.pico=0;}else if(r.venta>0&&r.pico/r.venta>P.PICO_ALERTA)r.alerta='mes dominado por pico';else if(r.cambio)r.alerta='cambio de nivel';delete r.ult;delete r.ep;delete r.cambio;});
    out.set(c,R);if(edQ>0)R.edQuitada=edQ;
  });
  return out;
};
// Productos lentos (A5): si la clave vendió en menos de 10 días del mes, se usa el porcentaje de pico de su familia
L.diarioFamilia=(res,famDe)=>{
  const F=new Map();res.forEach((R,c)=>{const f=famDe(c);if(!f)return;R.forEach((r,mes)=>{const k=f+'|'+mes;const x=F.get(k)||{v:0,p:0};x.v+=r.venta;x.p+=r.pico;F.set(k,x);});});
  res.forEach((R,c)=>{const f=famDe(c);R.forEach((r,mes)=>{if(r.dv>=10||!f)return;const x=F.get(f+'|'+mes);if(!x||!(x.v>0))return;const pct=x.p/x.v;r.pico=r.venta*pct;if(pct>0&&!r.alerta)r.alerta='pico de familia';});});
  return res;
};
// ── Temporada propia de la clave (B2/B3) ──
// Índice por año = venta del mes ÷ promedio de su año (serie suavizada, solo años con 10+ meses válidos). Mediana con 3 años, promedio con 2.
// Se usa el propio en un mes si hay 2 años y ese mes del año anterior vendió ≥ ESC_PZAS; si no, el de la familia (I).
L.indicePropio=(sS,v,o,m0,I,P)=>{
  const anios=[];for(let fin=o;fin-12>=0&&anios.length<3;fin-=12){let t0=0,nv=0;for(let t=fin-12;t<fin;t++)if(v[t]){t0+=sS[t];nv++;}
    if(nv<10||!(t0>0))break;const prom=t0/nv,r=new Array(12).fill(null);for(let t=fin-12;t<fin;t++)if(v[t])r[(m0+t)%12]=sS[t]/prom;anios.push({r,fin});}
  const out=Float64Array.from(I),fuente=new Array(12).fill('familia'),varb=new Array(12).fill(false);
  if(anios.length>=2&&P.ESC_PROPIA){
    const ult=anios[0];
    for(let mo=0;mo<12;mo++){
      const xs=anios.map(a=>a.r[mo]).filter(x=>x!=null);if(xs.length<2)continue;
      // venta de ese mes en el año anterior
      let ant=null;for(let t=ult.fin-12;t<ult.fin;t++)if((m0+t)%12===mo)ant=sS[t];
      if(ant==null||ant<P.ESC_PZAS)continue;
      out[mo]=xs.length>=3?mediana(xs):xs.reduce((a,b)=>a+b,0)/xs.length;fuente[mo]=xs.length>=3?'clave 3 años':'clave 2 años';
    }
    let t=0;for(let i=0;i<12;i++){out[i]=clip(out[i],P.IDX_MIN,P.IDX_MAX);t+=out[i];}t/=12;for(let i=0;i<12;i++)out[i]/=t;
    // escalones por año (mes ÷ mes anterior) para ver si la temporada es consistente
    for(let mo=0;mo<12;mo++){const pm=(mo+11)%12,es=anios.map(a=>a.r[mo]!=null&&a.r[pm]>0?a.r[mo]/a.r[pm]:null).filter(x=>x!=null);
      if(es.length>=2&&Math.max(...es)-Math.min(...es)>P.ESC_DIF)varb[mo]=es;}
  }
  return{I:out,fuente,varb,anios:anios.length};
};
// ── Ritmo base y pronóstico de la regla ──
L.regla=(sS,v,o,m0,Ifam,g,P)=>{
  const IP=L.indicePropio(sS,v,o,m0,Ifam,P),I=IP.I,mo=h=>(m0+o+h)%12;
  let nv=0,nz=0,sum=0;for(let t=Math.max(0,o-12);t<o;t++)if(v[t]){nv++;if(sS[t]>0)nz++;sum+=sS[t]/I[(m0+t)%12];}
  const regular=nv>0&&nz/nv>=P.RITMO_PCT;
  // regular: nivel ponderado de los meses cerrados; si no: promedio de los meses con inventario (cuenta los ceros), sin temporada
  let base=regular?nivel(sS,v,o,I,m0,P.HIST,P.MEDIA_VIDA,P.TOPE_PICO):(nv?sum/nv:0);base*=g;
  // tope: no más de TOPE_PRON × el ritmo del último mes con venta (sin temporada), solo en claves regulares
  let ult=null;for(let t=o-1;t>=Math.max(0,o-3);t--)if(v[t]){ult=sS[t]/I[(m0+t)%12];break;}
  let topado=false;if(P.TOPE_PRON>0&&regular&&ult!=null&&ult>0&&base>P.TOPE_PRON*ult){base=P.TOPE_PRON*ult;topado=true;}
  const f=new Float64Array(12);for(let h=0;h<12;h++)f[h]=Math.max(0,base*I[mo(h)]);
  return{f,I,base,regular,meses:nv,conVenta:nz,topado,fuente:IP.fuente,varb:IP.varb,anios:IP.anios};
};
// Fase de la temporada: escalón = índice del mes siguiente ÷ índice del mes actual (mo0 = mes actual)
L.fase=(I,mo0,P)=>{const e=I[(mo0+1)%12]/I[mo0];const f=e<P.FASE_BAJA?'BAJANDO':e>P.FASE_SUBE?'SUBIENDO':'ESTABLE';
  // inicio de la siguiente temporada alta: primer mes (desde el siguiente) con índice ≥ EST_ALTA después de un mes con índice < 1
  let ini=null;for(let h=1;h<12;h++){if(I[(mo0+h)%12]>=P.EST_ALTA&&I[(mo0+h-1)%12]<1){ini=h;break;}}
  return{escalon:e,fase:f,inicio:ini};};
L.pronosticar=(c,H,P)=>{
  // c = {s, v, o, m0, I (12), g (crecimiento), portal (venta mensual del método actual, opcional)}
  const {s,v,o,m0,I}=c;const g=c.g||1;const F={};
  const mo=h=>(m0+o+h)%12;
  const plano=x=>new Float64Array(H).fill(Math.max(0,x||0));
  // EST: nivel sin temporada, ponderado a lo reciente, × crecimiento × índice
  const le=nivel(s,v,o,I,m0,P.HIST,P.MEDIA_VIDA,P.TOPE_PICO)*g;
  F.EST=new Float64Array(H);for(let h=0;h<H;h++)F.EST[h]=le*I[mo(h)];
  // REC: lo más reciente (4 meses), con temporada
  const lr=nivel(s,v,o,I,m0,4,2,P.TOPE_PICO);
  F.REC=new Float64Array(H);for(let h=0;h<H;h++)F.REC[h]=lr*I[mo(h)];
  // P12: promedio simple de los 12 meses válidos (picos topados)
  {const y=[],nz=[];for(let t=Math.max(0,o-12);t<o;t++)if(v[t]){y.push(s[t]);if(s[t]>0)nz.push(s[t]);}
   const med=nz.length?mediana(nz):Infinity;let t=0;y.forEach(x=>t+=Math.min(x,P.TOPE_PICO*med));F.P12=plano(y.length?t/y.length:0);}
  // SBA y TSB: venta intermitente
  {let z=null,p=null,q=1,b=null,zt=null;const a=P.SBA_ALFA;
   for(let t=0;t<o;t++){if(!v[t])continue;const x=s[t];
     if(x>0){if(z==null){z=x;p=q;}else{z+=a*(x-z);p+=a*(q-p);}q=1;}else q++;
     if(zt==null){if(x>0){zt=x;b=0.5;}}else{if(x>0){zt+=P.TSB_ALFA*(x-zt);b+=P.TSB_BETA*(1-b);}else b+=P.TSB_BETA*(0-b);}}
   F.SBA=plano(z!=null&&p>0?(1-a/2)*z/p:0);F.TSB=plano(zt!=null?b*zt:0);}
  // TEND: nivel y tendencia amortiguada sobre la serie sin temporada
  {let l=null,bt=0;const a0=Math.max(0,o-P.TEND_HIST);const ini=[];
   for(let t=a0;t<o;t++){if(!v[t])continue;const d=s[t]/I[(m0+t)%12];
     if(l==null){ini.push(d);if(ini.length===3){l=(ini[0]+ini[1]+ini[2])/3;}continue;}
     const lp=l;l=P.TEND_ALFA*d+(1-P.TEND_ALFA)*(lp+P.TEND_PHI*bt);bt=P.TEND_BETA*(l-lp)+(1-P.TEND_BETA)*P.TEND_PHI*bt;}
   if(l==null)l=ini.length?ini.reduce((x,y)=>x+y,0)/ini.length:0;
   F.TEND=new Float64Array(H);let acc=0;for(let h=0;h<H;h++){acc+=Math.pow(P.TEND_PHI,h+1)*bt;F.TEND[h]=Math.max(0,(l+acc)*I[mo(h)]);}}
  // ANIO: el mismo mes del año pasado × cómo va este año contra el pasado
  {let a=0,b=0,n=0;for(let t=o-6;t<o;t++){if(t-12<0||!v[t]||!v[t-12])continue;a+=s[t];b+=s[t-12];n++;}
   const r=n>=3&&b>0?clip(a/b,P.ANIO_CREC_MIN,P.ANIO_CREC_MAX):1;
   F.ANIO=new Float64Array(H);for(let h=0;h<H;h++){let t=o+h-12;while(t>=o)t-=12;F.ANIO[h]=(t>=0&&v[t])?s[t]*r:F.EST[h];}}
  // MEZ: mitad nivel con temporada de la familia, mitad año pasado de la propia clave
  F.MEZ=new Float64Array(H);for(let h=0;h<H;h++)F.MEZ[h]=(F.EST[h]+F.ANIO[h])/2;
  F.CMB=new Float64Array(H);F.CM3=new Float64Array(H);
  for(let h=0;h<H;h++){F.CMB[h]=(F.EST[h]+F.P12[h])/2;F.CM3[h]=(F.EST[h]+F.P12[h]+F.TSB[h])/3;}
  // REGLA: ritmo base de la serie suavizada (sin picos que no se repiten) × temporada (propia de la clave o de su familia), con topes
  {const R=L.regla(c.sS||s,v,o,m0,I,g,P);F.REGLA=R.f;F._I=R.I;F._regla=R;}
  if(c.portal!=null)F.PORTAL=plano(c.portal);
  return F;
};

// ── Mes en curso ──
// par = venta que lleva el mes, p = parte del mes transcurrida (0 a 1), f0 = pronóstico del mes completo, ref = venta mensual de referencia.
// El ritmo del mes (par ÷ p) se mezcla con el pronóstico; pesa más conforme avanza el mes (peso = p). Devuelve el cierre estimado del mes.
L.mesEnCurso=(par,p,f0,ref,P)=>{
  const base=f0>0?f0:(ref||0);let ritmo=par/p;
  if(base>0)ritmo=clip(ritmo,base/P.PARCIAL_TOPE,base*P.PARCIAL_TOPE);
  const mes=(1-p)*f0+p*ritmo;                 // venta mensual que se usa para lo que falta del mes
  return{ritmo:par/p,mes,cierre:par+(1-p)*mes,resto:(1-p)*mes};
};
// Venta acumulada de los próximos H meses contados desde hoy: primero lo que falta del mes en curso (q = 1 − p del mes), luego los meses siguientes
L.acumHoy=(resto,q,fSig,H)=>!(q>0)?L.acum(fSig,H):H<=q?resto*H/q:resto+L.acum(fSig,H-q);

// ── Tipo de venta (para el método por omisión y para agrupar errores) ──
// REGULAR: vende casi todos los meses y varía poco · ERRATICA: vende casi todos los meses pero varía mucho
// INTERMITENTE: vende algunos meses, cantidades parecidas · IRREGULAR: vende algunos meses y cantidades muy distintas
L.tipo=(s,v,o)=>{
  const nz=[];let n=0;for(let t=Math.max(0,o-24);t<o;t++){if(!v[t])continue;n++;if(s[t]>0)nz.push(s[t]);}
  if(n<6||nz.length<2)return'SIN HISTORIA';
  const adi=n/nz.length;const m=nz.reduce((a,b)=>a+b,0)/nz.length;let q=0;nz.forEach(x=>q+=(x-m)*(x-m));const cv2=(q/nz.length)/(m*m);
  return adi<1.32?(cv2<0.49?'REGULAR':'ERRATICA'):(cv2<0.49?'INTERMITENTE':'IRREGULAR');
};

// ── Selección del método ──
// pruebas: por método, arreglo de |error| de las pruebas pasadas de la clave (mismo orden y largo para todos)
// omision: método del tipo de venta. Devuelve {m, propio:boolean}
L.elegir=(errPorMetodo,n,omision,P)=>{
  if(n<P.MIN_ORIGENES||errPorMetodo[omision]==null)return{m:omision,propio:false};
  let best=omision,eb=errPorMetodo[omision];
  for(const m in errPorMetodo){if(errPorMetodo[m]<eb){eb=errPorMetodo[m];best=m;}}
  if(best!==omision&&eb<=(1-P.MARGEN)*errPorMetodo[omision])return{m:best,propio:true};
  return{m:omision,propio:false};
};

// ── Rango del pronóstico ──
// u = (venta real − pronóstico) ÷ escala, de pruebas pasadas. Mezcla el cuantil propio con el del tipo de venta.
L.cuantilMezcla=(propiosOrd,tipoOrd,p,P)=>{
  const n=propiosOrd?propiosOrd.length:0;const qt=tipoOrd&&tipoOrd.length?cuantilOrd(tipoOrd,p):NaN;
  if(n<3)return isNaN(qt)?0:qt;
  const qp=cuantilOrd(propiosOrd,p);if(isNaN(qt))return qp;
  const w=n/(n+P.K_MEZCLA);return w*qp+(1-w)*qt;
};
// Temporada del periodo que empieza en el mes mo0 y dura H meses: 0 baja, 1 normal, 2 alta (índice de temporada promedio del periodo)
L.temporada=(I,mo0,H,P)=>{let t=0,w=0;for(let h=0;h<Math.ceil(H);h++){const f=Math.min(1,H-h);t+=I[(mo0+h)%12]*f;w+=f;}const x=w?t/w:1;return x<P.EST_BAJA?0:x>P.EST_ALTA?2:1;};
L.escala=(F,prom12,H,P)=>Math.max(F,P.PISO_ESCALA*prom12*H,0);   // 0 = sin venta ni pronóstico: no hay con qué medir

// ── Niveles de inventario ──
// Los pedidos se disparan con la alarma (revisión diaria), no en fechas fijas:
//   punto de pedido = venta que no se rebasa, con la probabilidad del nivel de servicio, durante T. entrega + días de reacción
//   pedir hasta     = punto de pedido + venta esperada de los meses de cobertura del pedido
L.inventario=(x,P)=>{
  // x = {Fh (pronóstico en el periodo de protección), Dm (venta mensual esperada), esc, qServ, Fcic (venta esperada de la cobertura), ex, bo, conBO}
  const tope=P.SEG_MAX>0&&x.Dm>0?P.SEG_MAX*x.Dm:Infinity;
  const punto=Math.max(0,x.Fh+Math.min(tope,Math.max(0,x.qServ)*x.esc));
  const hasta=punto+Math.max(0,x.Fcic||0);
  const disp=(x.ex||0)+(x.conBO?(x.bo||0):0);
  return{punto,hasta,seguridad:punto-x.Fh,disp,propuesta:Math.max(0,hasta-disp),pedir:disp<=punto,
    dias:x.Dm>0?Math.max(0,(disp-punto)/(x.Dm/30)):null};
};

// ── Confiabilidad ──
// error = Σ|pronóstico − real| ÷ Σ real en las pruebas de la clave (venta de H_SEL meses)
L.calificar=(errRel,n,P)=>n<P.CONF_MIN_PRUEBAS||errRel==null||isNaN(errRel)?'C':errRel<=P.CONF_A?'A':errRel<=P.CONF_B?'B':'C';

// ── Red: mayoreo y tiendas Mas Ferre ──
// Lectura de la plantilla de ventas y del archivo de existencias (como matrices de renglones) y cálculo por clave.
L.red={ALIAS:{'PUEBLA':'CHOLULA','VALLES':'CIUDAD VALLES','MARTINEZ':'MARTINEZ DE LA TORRE','SAN RAFAEL':'SN RAFA'},NO_SURTE:['B','BX','P']};
const nrm=x=>String(x==null?'':x).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const num=x=>{if(typeof x==='number')return isFinite(x)?x:0;if(x==null||x==='')return 0;const v=Number(String(x).replace(/,/g,''));return isFinite(v)?v:0;};
const cla=x=>{const v=Math.round(num(x));return v>0&&Math.abs(v-num(x))<1e-6?v:null;};
// Encabezado de mes → 'AAAA-MM' (acepta '2024-01', '01/01/2024', fecha o número de serie de Excel)
L.red.mes=h=>{
  if(h==null||h==='')return null;const p2=x=>String(x).padStart(2,'0');
  if(h instanceof Date)return isNaN(h)?null:h.getUTCFullYear()+'-'+p2(h.getUTCMonth()+1);
  if(typeof h==='number'){if(h<30000||h>80000)return null;const d=new Date(Math.round((h-25569)*86400000));return d.getUTCFullYear()+'-'+p2(d.getUTCMonth()+1);}
  const s=String(h).trim();let m=/^(\d{4})-(\d{1,2})/.exec(s);if(m)return m[1]+'-'+p2(m[2]);
  m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);return m?m[3]+'-'+p2(m[2]):null;
};
const unidadN=u=>{let s=nrm(u).replace(/\s*\d+$/,'');return s==='1-PZA'?'PIEZA':s;};
L.red.unidad=unidadN;
// aoas = {mayoreo, tiendas, base, conv}: cada una es una matriz (primer renglón = encabezados). mesFin = último mes completo 'AAAA-MM'.
// Devuelve lo que se guarda por clave: mayoreo y venta MF por mes, y por tienda su venta mensual promedio y su número base.
L.red.reducir=(aoas,mesFin,opc)=>{
  const o=Object.assign({convertir:true},opc||{}),notas=[];
  const ini='2023-01',meses=[];{let[y,m]=ini.split('-').map(Number);for(;;){const k=y+'-'+String(m).padStart(2,'0');if(k>mesFin)break;meses.push(k);if(++m>12){m=1;y++;}}}
  const T=meses.length,mi=new Map(meses.map((m,i)=>[m,i]));
  const col=(hdr,nombres)=>{for(let j=0;j<hdr.length;j++)if(nombres.indexOf(nrm(hdr[j]).replace(/[_ ]/g,''))>=0)return j;return -1;};
  const cmes=hdr=>{const r=[];hdr.forEach((h,j)=>{const m=L.red.mes(h);if(m&&mi.has(m))r.push([j,mi.get(m)]);});return r;};
  // factores de conversión (hoja CONVERSIONES): la venta MF de esas claves viene multiplicada por el factor
  const F=new Map();
  if(o.convertir&&aoas.conv&&aoas.conv.length){const h=aoas.conv[0],ic=col(h,['CLAVE']),ir=col(h,['RESULTADO']);let ifa=-1;h.forEach((x,j)=>{if(nrm(x).indexOf('FACTOR')===0)ifa=j;});
    if(ic>=0&&ir>=0&&ifa>=0)for(let i=1;i<aoas.conv.length;i++){const r=aoas.conv[i],k=cla(r[ic]),f=num(r[ifa]);if(k&&f>0&&f!==1&&nrm(r[ir]).indexOf('CONVERTIDA')===0)F.set(k,Math.max(f,F.get(k)||0));}
    notas.push(F.size+' claves con venta MF dividida entre su factor de conversión');}
  const filas=new Map(),fila=k=>{let x=filas.get(k);if(!x){x={my:new Float64Array(T),mf:new Float64Array(T),t:{},uv:null};filas.set(k,x);}return x;};
  // mayoreo
  {const A=aoas.mayoreo||[];if(!A.length)throw new Error('La plantilla no tiene la hoja VENTAS_MAYOREO.');const h=A[0],ic=col(h,['CLAVE','IDART']),cm=cmes(h);if(ic<0||!cm.length)throw new Error('VENTAS_MAYOREO: no encontré la columna CLAVE o los meses.');
   for(let i=1;i<A.length;i++){const r=A[i],k=cla(r[ic]);if(!k)continue;let x=null;for(const[j,t]of cm){const v=num(r[j]);if(v){x=x||fila(k);x.my[t]+=v;}}}}
  // tiendas
  const A=aoas.tiendas||[];if(!A.length)throw new Error('La plantilla no tiene la hoja VENTAS_MF_SUCURSALES.');
  const h=A[0],is=col(h,['SUCURSAL']),ic=col(h,['CLAVE','IDART']),iu=col(h,['UNIDADBVENTA','UNIDADBVENT','UNIDAD']),cm=cmes(h);
  if(is<0||ic<0||!cm.length)throw new Error('VENTAS_MF_SUCURSALES: no encontré SUCURSAL, CLAVE o los meses.');
  const mfIni=Math.min.apply(null,cm.map(x=>x[1])),malo=new Uint8Array(T);(o.mesesMalos||L.PARAM.RED_MESES_MALOS).forEach(m=>{if(mi.has(m))malo[mi.get(m)]=1;});
  const tot=new Map(),tt=s=>{let x=tot.get(s);if(!x){x=new Float64Array(T);tot.set(s,x);}return x;};
  const ser=[];   // [clave, sucursal, serie]
  for(let i=1;i<A.length;i++){const r=A[i],k=cla(r[ic]),s=nrm(r[is]);if(!k||!s)continue;const f=F.get(k)||1,v=new Float64Array(T);let hay=0;
    for(const[j,t]of cm){const q=num(r[j])/f;if(q){v[t]+=q;hay=1;}}if(!hay)continue;
    const x=fila(k),T_=tt(s);for(let t=0;t<T;t++)if(v[t]){x.mf[t]+=v[t];T_[t]+=v[t];}
    if(iu>=0&&!x.uv&&r[iu])x.uv=unidadN(r[iu]);ser.push([k,s,v]);}
  // por tienda: primer mes con venta, cerrada (sin venta en los últimos 3 meses) y crecimiento (mediana de sus claves, 12 contra 12 previos)
  const tiendas=[...tot.keys()].sort(),prim={},cerr=[],crec={};
  tiendas.forEach(s=>{const x=tot.get(s);let p=-1;for(let t=0;t<T;t++)if(x[t]>0){p=t;break;}prim[s]=p;let u=0;for(let t=T-3;t<T;t++)u+=x[t];if(!(u>0))cerr.push(s);});
  const ok=(s,t)=>t>prim[s]&&t>=mfIni&&!malo[t];
  const rat={};ser.forEach(([k,s,v])=>{if(prim[s]+1>T-24)return;let a=0,na=0,b=0,nb=0;for(let t=T-12;t<T;t++)if(ok(s,t)){a+=v[t];na++;}for(let t=T-24;t<T-12;t++)if(ok(s,t)){b+=v[t];nb++;}
    if(na>=6&&nb>=6&&a>0&&b>0)(rat[s]=rat[s]||[]).push((a/na)/(b/nb));});
  tiendas.forEach(s=>{const a=rat[s];crec[s]=a&&a.length>=50?Math.pow(clip(mediana(a),0.8,1.25),0.5):1;});
  ser.forEach(([k,s,v])=>{let a=0,n=0;for(let t=T-12;t<T;t++)if(ok(s,t)){a+=v[t];n++;}if(n&&a>0)fila(k).t[s]=[Math.round(a/n*1000)/1000,null];});
  // número base por tienda (hoja BASE DE NEGOCIO): número, o la letra que trae la celda (B, BX, P, D, V), o vacío
  {const B=aoas.base||[];if(!B.length)throw new Error('La plantilla no tiene la hoja BASE DE NEGOCIO.');const hb=B[0],ib=col(hb,['IDART','CLAVE']);if(ib<0)throw new Error('BASE DE NEGOCIO: no encontré la columna IDART.');
   const cs=[];tiendas.forEach(s=>{const n=nrm(L.red.ALIAS[s]||s);for(let j=0;j<hb.length;j++)if(nrm(hb[j])===n){cs.push([s,j]);return;}notas.push('La tienda '+s+' no tiene columna en BASE DE NEGOCIO');});
   const vistos=new Set();for(let i=1;i<B.length;i++){const r=B[i],k=cla(r[ib]);if(!k||vistos.has(k))continue;vistos.add(k);let x=filas.get(k);
     for(const[s,j]of cs){const c=r[j];if(c==null||c==='')continue;const b=typeof c==='number'?Math.max(0,c):(isNaN(Number(c))?nrm(c):Math.max(0,Number(c)));if(b===0&&!(x&&x.t[s]))continue;
       x=x||fila(k);if(x.t[s])x.t[s][1]=b;else x.t[s]=[0,b];}}}
  // compacto: series como pares [posición, cantidad, …]
  const par=v=>{const r=[];for(let t=0;t<T;t++)if(v[t])r.push(t,Math.round(v[t]*1000)/1000);return r;};
  const out=[];filas.forEach((x,k)=>out.push({clave:k,datos:{my:par(x.my),mf:par(x.mf),t:x.t,uv:x.uv}}));
  return{meta:{meses,mfIni:meses[mfIni],tiendas,cerradas:cerr,crec,primer:prim,convertidas:F.size},filas:out,notas};
};
// Existencias MF por tienda: aoa con columnas SUCURSAL, CLAVE, EXISTENCIA, PEND ENT, UNIBASMAY, FECHA (el encabezado puede no estar en el primer renglón)
L.red.inventario=aoa=>{
  let f0=-1;for(let i=0;i<Math.min(15,aoa.length);i++){const r=(aoa[i]||[]).map(nrm);if(r.indexOf('CLAVE')>=0&&r.indexOf('EXISTENCIA')>=0&&r.indexOf('SUCURSAL')>=0){f0=i;break;}}
  if(f0<0)throw new Error('No encontré las columnas SUCURSAL, CLAVE y EXISTENCIA.');
  const h=aoa[f0].map(nrm),is=h.indexOf('SUCURSAL'),ic=h.indexOf('CLAVE'),ie=h.indexOf('EXISTENCIA'),ip=h.indexOf('PEND ENT'),iu=h.indexOf('UNIBASMAY'),ifx=h.indexOf('FECHA');
  const m=new Map(),uni=new Map();let neg=0,fecha=null;const tiendas=new Set();
  for(let i=f0+1;i<aoa.length;i++){const r=aoa[i];if(!r)continue;const k=cla(r[ic]),s=nrm(r[is]);if(!k||!s)continue;tiendas.add(s);
    let e=num(r[ie]);if(e<0){neg++;e=0;}const p=ip>=0?Math.max(0,num(r[ip])):0;
    let x=m.get(k);if(!x){x={};m.set(k,x);}const a=x[s]||(x[s]=[0,0]);a[0]+=e;a[1]+=p;
    if(iu>=0&&r[iu]){const u=unidadN(r[iu]);let c=uni.get(k);if(!c){c={};uni.set(k,c);}c[u]=(c[u]||0)+1;}
    if(ifx>=0){const f=L.red.mes(r[ifx])&&(r[ifx] instanceof Date?r[ifx].toISOString().slice(0,10):(typeof r[ifx]==='number'?new Date(Math.round((r[ifx]-25569)*86400000)).toISOString().slice(0,10):String(r[ifx]).slice(0,10)));if(f&&(!fecha||f>fecha))fecha=f;}}
  const out=[];m.forEach((t,k)=>{const c=uni.get(k);let u=null;if(c){let b=0;for(const z in c)if(c[z]>b){b=c[z];u=z;}}
    for(const s in t){t[s][0]=Math.round(t[s][0]*1000)/1000;t[s][1]=Math.round(t[s][1]*1000)/1000;if(!t[s][0]&&!t[s][1])delete t[s];}out.push({clave:k,datos:{u,t}});});
  return{meta:{fecha,tiendas:[...tiendas].sort(),negativas:neg},filas:out};
};
// Junta lo guardado de una clave (ventas de la red + existencias por tienda) alineado a los meses del cálculo
L.red.armar=(dat,inv,meta,MES)=>{
  const T=MES.length,pos=new Map(MES.map((m,i)=>[m,i])),den=p=>{const v=new Float64Array(T);for(let i=0;i<(p||[]).length;i+=2){const t=pos.get(meta.meses[p[i]]);if(t!=null)v[t]=p[i+1];}return v;};
  const t=[],it=(inv&&inv.t)||{},vt=(dat&&dat.t)||{},nom=new Set(Object.keys(vt).concat(Object.keys(it)));
  nom.forEach(s=>{const a=vt[s]||[0,null],b=it[s]||[0,0];t.push({s,v:a[0]||0,b:a[1],ex:b[0]||0,pe:b[1]||0});});
  let mi=0;for(let i=0;i<T;i++)if(MES[i]>=meta.mfIni){mi=i;break;}
  return{my:den(dat&&dat.my),mf:den(dat&&dat.mf),t,uv:dat?dat.uv:null,ui:inv?inv.u:null,crec:meta.crec||{},cerradas:new Set(meta.cerradas||[]),mfIni:mi};
};
// Cálculo por clave. r = {my:[T], mf:[T], t:[{s, v, b, ex, pe}], uv, ui, crec:{}, cerradas:Set}; x = {s (venta SANVER), f (pronóstico mensual), I, mo0 (mes del año del primer mes pronosticado), meses, H, cob, hasta, punto, Fcic}
L.red.calcular=(r,x,P)=>{
  const T=x.s.length,malo=m=>P.RED_MESES_MALOS.indexOf(m)>=0;let d=0,m_=0,n=0,sv12=0,my12=0,mf12=0,n12=0;
  for(let t=T-1;t>=0&&n<P.RED_MESES;t--){if(malo(x.meses[t])||!(t>=r.mfIni))continue;n++;d+=Math.max(0,x.s[t]-Math.min(r.my[t],x.s[t]));m_+=r.mf[t];
    if(n12<12){n12++;sv12+=x.s[t];my12+=Math.min(r.my[t],x.s[t]);mf12+=r.mf[t];}}
  const alfa=m_>0?clip(d/m_,0,1):0;
  const pMy=sv12>0?clip(my12/sv12,0,1):0,pTi=sv12>0?clip(alfa*mf12/sv12,0,1-pMy):0;
  // índice de temporada acumulado en el periodo que cubre la compra (protección + cobertura)
  const Hc=Math.min(12,x.H+x.cob);let sI=0;for(let h=0;h<Math.ceil(Hc);h++)sI+=Math.min(1,Hc-h)*x.I[(x.mo0+h)%12];
  const uok=!r.ui||!r.uv||r.ui===r.uv;let so=0,need=0,exc=0,inv=0,base=0,soB=0;const det=[];
  r.t.forEach(z=>{if(r.cerradas.has(z.s))return;const noS=typeof z.b==='string'&&L.red.NO_SURTE.indexOf(z.b)>=0,b=typeof z.b==='number'?z.b:0;
    const v=z.v*(r.crec[z.s]||1),s_=v*sI,iv=(z.ex||0)+(z.pe||0);inv+=iv;
    if(noS){soB+=s_;det.push([z.s,v,s_,z.b,iv,0,0]);return;}
    const nd=uok?Math.max(0,s_+b-iv):s_,ex_=uok?Math.max(0,iv-b-s_):0;so+=s_;need+=nd;exc+=ex_;base+=b;det.push([z.s,v,s_,z.b==null?'':z.b,iv,nd,ex_]);});
  const aj=P.RED_ACTIVA&&uok?alfa*(need-so):0;
  const hasta=Math.max(x.punto,x.hasta+aj),vm=r.t.reduce((a,z)=>r.cerradas.has(z.s)?a:a+z.v,0);
  const r1=v=>Math.round(v*100)/100;
  return{alfa,pMy,pTi,pOt:Math.max(0,1-pMy-pTi),so:r1(so),need:r1(need),exc:r1(exc),inv:r1(inv),base:r1(base),soB:r1(soB),aj:r1(hasta-x.hasta),ajCalc:r1(aj),uok,uv:r.uv,ui:r.ui,
    mesesMF:vm>0&&uok?r1(inv/vm):null,vm:r1(vm),hasta,det:det.map(a=>[a[0],r1(a[1]),r1(a[2]),a[3],r1(a[4]),r1(a[5]),r1(a[6])])};
};

// ── Llenado de tiendas ──
// Cuando el CEDI mandó a las tiendas MF mucho más de lo que venden y esa mercancía sigue parada en las tiendas (arriba de su número base),
// lo que salió del CEDI no es consumo sino inventario puesto en tiendas. En esas claves la venta a pronosticar es lo que se vende al cliente:
// mayoreo + venta de las tiendas, desde que hay venta de tiendas; los meses con venta de tiendas incompleta no cuentan.
// Lo que las tiendas tienen de más lo descuenta después el ajuste por tiendas (red). Devuelve la misma clave o una copia con la serie cambiada.
L.llenado=(k,MES,P)=>{
  const r=k.red;if(!P.LLENADO||!r||!r.mf||(r.ui&&r.uv&&r.ui!==r.uv))return k;
  const T=MES.length;let inv=0,base=0;r.t.forEach(z=>{if(r.cerradas.has(z.s))return;inv+=(z.ex||0)+(z.pe||0);if(typeof z.b==='number')base+=z.b;});
  let sv=0,my=0,mf=0,nmf=0;for(let t=Math.max(0,T-12);t<T;t++){sv+=k.s[t]||0;my+=Math.min(r.my[t]||0,k.s[t]||0);mf+=r.mf[t]||0;if(r.mf[t]>0)nmf++;}
  const dist=sv-my,mas=dist-mf;
  if(!(nmf>=3&&inv>base&&inv>P.LLENADO_MESES_MF*mf/12&&mas>=P.LLENADO_MIN&&inv>=P.LLENADO_PARADO*mas))return k;
  const s=k.s.slice(),ag=k.ag?k.ag.slice():new Array(T).fill(0),malo=new Set(P.RED_MESES_MALOS);let ini=r.mfIni;
  for(let t=ini;t<T;t++){s[t]=(r.my[t]||0)+(r.mf[t]||0);if(malo.has(MES[t]))ag[t]=1;}
  return Object.assign({},k,{s,ag,par:null,sCedi:k.s,llenado:{inv:Math.round(inv),base:Math.round(base),sobra:Math.round(inv-base),dist12:Math.round(dist),mf12:Math.round(mf),my12:Math.round(my),desde:MES[ini]}});
};
// ── Cálculo completo: prueba histórica + niveles vigentes ──
// D = {meses:['AAAA-MM',…], claves:[{c,rot,g,sg,ssg,lt,pm,ex,bo,s:[venta por mes], ag:[1 = mes agotado] (opcional)}],
//      portal:(i,o)=>venta mensual del método actual con información anterior a la posición o (opcional)}
// En cada mes de prueba solo se usa información anterior a ese mes.
L.TIPOS=['REGULAR','ERRATICA','INTERMITENTE','IRREGULAR','SIN HISTORIA'];
L.ROT_PRUEBA=['SAGRADOS','ALTA ROTACION','MEDIA ROTACION'];
L.correr=(D,Pin,hooks)=>{
  const P=L.params(Pin),av=(hooks&&hooks.progreso)||(()=>{});
  const MES=D.meses,T=MES.length,m0=Number(MES[0].slice(5))-1,K=D.claves.map(k=>L.llenado(k,MES,P)),n=K.length;
  const MET=['EST','REC','P12','SBA','TSB','TEND','ANIO','MEZ','CMB','CM3','REGLA'],nM=MET.length,iM={};MET.forEach((m,i)=>iM[m]=i);
  const O_MIN=12,nO=T-O_MIN+1,oi=o=>o-O_MIN,TIPOS=L.TIPOS;
  const hb=H=>H<=2?0:H<=4?1:2;
  const F3=new Float32Array(n*nO*nM),FH=new Float32Array(n*nO*nM);
  const A3=new Float32Array(n*nO).fill(NaN),AH=new Float32Array(n*nO).fill(NaN),PR=new Float32Array(n*nO),TP=new Uint8Array(n*nO),CL=new Uint8Array(n*nO).fill(1);
  const TE=K.map(k=>L.teReal(k,D.teProv,P));
  const Hp=K.map((k,i)=>clip((P.TE_FUENTE&&TE[i]?TE[i].q/30.4:(k.lt||0))+P.DIAS_REACCION/30,0.25,P.H_MAX));
  const noAg=K.map(k=>{if(!k.ag)return null;const e=new Uint8Array(T).fill(1);for(let t=0;t<T;t++)if(k.ag[t])e[t]=0;return e;});
  const vFin=K.map((k,i)=>L.validos(k.s,T,P,noAg[i],k.lleg));
  const ll=K.map(k=>[k.g+'|'+(k.sg||'')+'|'+(k.ssg||''),k.g+'|'+(k.sg||''),k.g]);
  const ultimo=new Array(n);
  // Picos: serie suavizada por clave (con venta diaria si se cargó; si no, versión mensual)
  const SU=K.map((k,i)=>L.suavizar(k.s,vFin[i],P,k.dd?MES.map(m=>k.dd[m]||null):null));
  // 1. Pronósticos de todos los métodos en todos los meses de origen
  for(let o=O_MIN;o<=T;o++){
    // claves de solo consulta (producción): usan la temporada y el crecimiento de su familia, pero no los forman (no mueven a las demás)
    const items=K.map((k,i)=>({s:k.s,v:L.validos(k.s,o,P,noAg[i],k.lleg),llaves:ll[i],consulta:!!k.consulta}));
    const idx=L.indices(items,o,m0,P),cre=L.crecimiento(items,o,P);
    for(let i=0;i<n;i++){
      const k=K[i],it=items[i],I=idx(it.llaves),g=cre(it.llaves[2]);
      const F=L.pronosticar({s:k.s,sS:SU[i].s,v:it.v,o,m0,I,g},12,P);const b=i*nO+oi(o);
      for(let m=0;m<nM;m++){const f=F[MET[m]];F3[b*nM+m]=L.acum(f,P.H_SEL);FH[b*nM+m]=L.acum(f,Hp[i]);}
      let t=0,c=0;for(let x=Math.max(0,o-12);x<o;x++)if(it.v[x]){t+=k.s[x];c++;}PR[b]=c?t/c:0;
      TP[b]=TIPOS.indexOf(L.tipo(k.s,it.v,o));
      CL[b]=L.temporada(I,(m0+o)%12,Hp[i],P);
      // venta real posterior: no se usa si en esos meses la clave estuvo agotada
      const libre=(a,z)=>{for(let x=a;x<z;x++)if(!vFin[i][x]&&(k.s[x]===0||(noAg[i]&&!noAg[i][x])))return false;return true;};
      if(o+P.H_SEL<=T&&libre(o,o+P.H_SEL)){let a=0;for(let h=0;h<P.H_SEL;h++)a+=k.s[o+h];A3[b]=a;}
      const hc=Math.ceil(Hp[i]);if(o+hc<=T&&libre(o,o+hc))AH[b]=L.acum(k.s,Hp[i],o);
      if(o===T)ultimo[i]={F,I,g,v:it.v,IR:F._I,RG:F._regla};
    }
    av('Pronósticos de prueba · '+(MES[o]||'vigente'),0.5*(o-O_MIN+1)/nO);
  }
  // 2. Método con lo conocido antes de t
  const elegirEn=t=>{
    const a=Math.max(O_MIN,t-P.H_SEL-P.ORIGENES+1),bf=t-P.H_SEL;
    const err=new Float64Array(n*nM),cnt=new Uint16Array(n),sumA=new Float64Array(n);
    for(let i=0;i<n;i++)for(let o=a;o<=bf;o++){const b=i*nO+oi(o);const A=A3[b];if(isNaN(A))continue;cnt[i]++;sumA[i]+=A;for(let m=0;m<nM;m++)err[i*nM+m]+=Math.abs(F3[b*nM+m]-A);}
    const tot=TIPOS.map(()=>new Float64Array(nM));const tt=oi(Math.min(t,T));
    for(let i=0;i<n;i++){if(K[i].consulta||cnt[i]<3||!(sumA[i]>0))continue;const tp=TP[i*nO+tt];for(let m=0;m<nM;m++)tot[tp][m]+=err[i*nM+m]/(sumA[i]/cnt[i]);}
    const omi=tot.map(x=>{let b=iM.CMB;if(x[b]===0&&x[0]===0)return b;for(let m=0;m<nM;m++)if(x[m]<x[b])b=m;return b;});
    const sel=new Uint8Array(n),propio=new Uint8Array(n),gr=new Uint8Array(n),GR={A:0,B:1,C:2};
    for(let i=0;i<n;i++){
      const e={};for(let m=0;m<nM;m++)e[MET[m]]=err[i*nM+m];
      const r=P.REGLA_TEMP?{m:'REGLA',propio:false}:L.elegir(e,cnt[i],MET[omi[TP[i*nO+tt]]],P);sel[i]=iM[r.m];propio[i]=r.propio?1:0;
      gr[i]=GR[L.calificar(sumA[i]>0?err[i*nM+sel[i]]/sumA[i]:NaN,cnt[i],P)];
    }
    return{sel,propio,omi,cnt,err,sumA,gr};
  };
  // Errores pasados del método elegido, al periodo de protección; se juntan entre claves parecidas (tipo, horizonte, confiabilidad)
  const erroresEn=(t,E)=>{
    // Errores pasados por grupo. Con SEG_TEMPORADA se guardan también por mes del año en que empieza el periodo, para
    // usar los de los mismos meses (±1) de la misma familia: así diciembre se compara con noviembre-enero de otros años.
    const propios=new Array(n),propiosM=new Array(n),pozo=TIPOS.map(()=>[0,1,2].map(()=>[0,1,2].map(()=>[[],[],[],[]])));const tt=oi(Math.min(t,T));
    const fam=new Map(),fp=(key,x)=>{let a=fam.get(key);if(!a)fam.set(key,a=[]);a.push(x);};
    for(let i=0;i<n;i++){
      const hc=Math.ceil(Hp[i]),a=Math.max(O_MIN,t-hc-P.ORIGENES-6),bf=t-hc;const u=[],um=[[],[],[],[],[],[],[],[],[],[],[],[]];
      for(let o=a;o<=bf;o++){const b=i*nO+oi(o);const A=AH[b];if(isNaN(A))continue;const F=FH[b*nM+E.sel[i]];const e=L.escala(F,PR[b],Hp[i],P);
        if(e>1e-6){const x=Math.min(20,(A-F)/e),mo=(m0+o)%12;u.push(x);um[mo].push(x);
          if(L.ROT_PRUEBA.indexOf(K[i].rot)>=0&&!K[i].consulta){const z=pozo[TP[i*nO+tt]][hb(Hp[i])][E.gr[i]];z[CL[b]].push(x);z[3].push(x);
            if(P.SEG_TEMPORADA){const hh=hb(Hp[i]);fp('f|'+ll[i][0]+'|'+hh+'|'+mo,x);fp('s|'+ll[i][1]+'|'+hh+'|'+mo,x);fp('t|'+TP[i*nO+tt]+'|'+hh+'|'+E.gr[i]+'|'+mo,x);}}}}
      u.sort((x,y)=>x-y);propios[i]=u;propiosM[i]=um;
    }
    pozo.forEach(a=>a.forEach(b=>b.forEach(c=>c.forEach(z=>z.sort((x,y)=>x-y)))));
    const JC=new Map(),junta=(pre,mo)=>{const key=pre+'#'+mo;let r=JC.get(key);if(r)return r;r=[];for(const d of [-1,0,1]){const z=fam.get(pre+'|'+((mo+d+12)%12));if(z)for(const x of z)r.push(x);}r.sort((x,y)=>x-y);JC.set(key,r);return r;};
    // para el periodo que empieza en t: mismos meses (±1) de la misma familia; si no alcanza, del subgrupo; luego del mismo tipo de venta; si no, todo el año
    const de=(i,tipo,hx)=>{const c=pozo[tipo][hb(hx)][E.gr[i]],cT=CL[i*nO+tt],hh=hb(hx),mo=(m0+Math.min(t,T))%12,pa=propios[i],pt=c[3];
      const todo=p=>L.cuantilMezcla(pa,pt,p,P);
      if(!P.SEG_TEMPORADA)return{pr:pa,pz:pt,cls:cT,est:false,de:'todo el año',w:0,q:todo};
      // errores de los mismos meses (±1) por niveles, como los índices de temporada: familia → subgrupo → tipo de venta → todo el año.
      // Cada nivel pesa n ÷ (n + EST_K) y el resto lo pone el nivel de arriba.
      const pm=[];for(const d of [-1,0,1])for(const x of propiosM[i][(mo+d+12)%12])pm.push(x);pm.sort((x,y)=>x-y);
      const niv=[['f|'+ll[i][0]+'|'+hh,'familia'],['s|'+ll[i][1]+'|'+hh,'subgrupo'],['t|'+tipo+'|'+hh+'|'+E.gr[i],'tipo de venta']].map(([pre,nom])=>({z:junta(pre,mo),nom})).filter(x=>x.z.length>=P.EST_MIN_POZO);
      if(!niv.length)return{pr:pa,pz:pt,cls:cT,est:false,de:'todo el año',w:0,q:todo};
      const q=p=>{let v=todo(p);for(let k=niv.length-1;k>=0;k--){const z=niv[k].z,w=z.length/(z.length+P.EST_K);v=w*L.cuantilMezcla(k===0?pm:[],z,p,P)+(1-w)*v;}return v;};
      const z0=niv[0].z;return{pr:pm,pz:z0,cls:cT,est:true,de:niv.map(x=>x.nom+' '+x.z.length).join(', '),w:z0.length/(z0.length+P.EST_K),q};};
    return{propios,pozo,de};
  };
  // 3. Prueba
  const enU=i=>L.ROT_PRUEBA.indexOf(K[i].rot)>=0;
  const nueva=()=>({n:0,ae:0,se:0,sa:0,at:0,corto:0,pasa:0,nr:0});
  const sumar=(M,F,A,esc)=>{M.n++;M.ae+=Math.abs(F-A)/esc;M.se+=(F-A)/esc;M.sa+=A/esc;if(A>0){M.nr++;const r=F/A;if(Math.abs(r-1)<=0.3)M.at++;if(r<0.7)M.corto++;if(r>1.5)M.pasa++;}};
  const cerrar=M=>M.n?{n:M.n,error:M.ae/M.sa,sesgo:M.se/M.sa,atina30:M.at/M.nr,muyCorto:M.corto/M.nr,sePasa:M.pasa/M.nr}:null;
  const pruebas=[];for(let t=O_MIN+P.H_SEL+P.MIN_ORIGENES;t+P.H_SEL<=T;t++)pruebas.push(t);
  const escC=new Float64Array(n);for(let i=0;i<n;i++){let s=0,c=0;for(const t of pruebas){const A=A3[i*nO+oi(t)];if(!isNaN(A)){s+=A;c++;}}escC[i]=c&&s>0?s/c:0;}
  const res={},acc=(m,g)=>((res[m]=res[m]||{})[g]=res[m][g]||nueva());
  const cal={},accC=g=>cal[g]=cal[g]||{n:0,cN:0,cA:0,mN:0,mA:0,obj:0,dem:0,fN:0,fA:0,aN:[],aA:[]};
  const porG={A:nueva(),B:nueva(),C:nueva()};const GN=['A','B','C'];
  // totales de la prueba por clave (para juntar resultados de varios escenarios en el laboratorio)
  const PC=new Float64Array(n*14);
  const MOTOR='Motor',ACT='Método actual del portal';
  pruebas.forEach((t,ip)=>{
    const E=elegirEn(t),er=erroresEn(t,E);
    for(let i=0;i<n;i++){
      if(K[i].consulta||!enU(i)||!(escC[i]>0))continue;
      const b=i*nO+oi(t),A=A3[b];const pd=D.portal?D.portal(i,t):null;
      if(!isNaN(A)){
        for(const g of ['Todas',K[i].rot,TIPOS[TP[b]]]){
          sumar(acc(MOTOR,g),F3[b*nM+E.sel[i]],A,escC[i]);
          if(pd!=null)sumar(acc(ACT,g),pd*P.H_SEL,A,escC[i]);
          if(g==='Todas')for(let m=0;m<nM;m++)sumar(acc(L.METODOS[MET[m]],g),F3[b*nM+m],A,escC[i]);
        }
        sumar(porG[GN[E.gr[i]]],F3[b*nM+E.sel[i]],A,escC[i]);
        {const F=F3[b*nM+E.sel[i]],o=i*14,es=escC[i];PC[o]++;PC[o+1]+=Math.abs(F-A)/es;PC[o+2]+=(F-A)/es;PC[o+3]+=A/es;if(A>0){PC[o+7]++;const r=F/A;if(Math.abs(r-1)<=0.3)PC[o+4]++;if(r<0.7)PC[o+5]++;if(r>1.5)PC[o+6]++;}}
      }
      const AHt=AH[b];
      if(!isNaN(AHt)){
        const p=P.SERVICIO[L.rotSrv(K[i],P)]||P.SERVICIO_DEF,F=FH[b*nM+E.sel[i]],esc=L.escala(F,PR[b],Hp[i],P);
        const q=er.de(i,TP[b],Hp[i]).q(p);
        const punto=L.inventario({Fh:F,Dm:F/Hp[i],esc,qServ:q},P).punto;
        const pA=pd!=null?pd*(K[i].lt||0)*P.FACT_ALARMA:null,em=escC[i]/P.H_SEL;
        {const o=i*14;PC[o+8]++;if(AHt<=punto+1e-9)PC[o+9]++;PC[o+10]+=punto/em;PC[o+11]+=p;PC[o+12]+=Math.max(0,AHt-punto)/em;PC[o+13]+=AHt/em;}
        for(const g of ['Todas',K[i].rot]){const c=accC(g);c.n++;c.obj+=p;if(AHt<=punto+1e-9)c.cN++;c.mN+=punto/em;c.aN.push(punto/em);c.dem+=AHt/em;c.fN+=Math.max(0,AHt-punto)/em;
          if(pA!=null){if(AHt<=pA+1e-9)c.cA++;c.mA+=pA/em;c.aA.push(pA/em);c.fA+=Math.max(0,AHt-pA)/em;}}
      }
    }
    av('Prueba · '+MES[t],0.5+0.45*(ip+1)/pruebas.length);
  });
  const resumen={};for(const m in res){resumen[m]={};for(const g in res[m])resumen[m][g]=cerrar(res[m][g]);}
  const calibracion={};for(const g in cal){const c=cal[g],hp=!!D.portal;calibracion[g]={n:c.n,objetivo:c.obj/c.n,cubreMotor:c.cN/c.n,mesesMotor:c.mN/c.n,medMotor:mediana(c.aN),surtidoMotor:1-c.fN/c.dem,
    cubreActual:hp?c.cA/c.n:null,mesesActual:hp?c.mA/c.n:null,medActual:hp?mediana(c.aA):null,surtidoActual:hp?1-c.fA/c.dem:null};}
  // 4. Niveles vigentes por clave
  const E=elegirEn(T),er=erroresEn(T,E);const claves=new Array(n);
  for(let i=0;i<n;i++){
    const k=K[i],u=ultimo[i],b=i*nO+oi(T),m=MET[E.sel[i]],H=Hp[i];let f=u.F[m],par=null;
    const p=P.SERVICIO[L.rotSrv(k,P)]||P.SERVICIO_DEF,cob=P.COBERTURA_MESES>0?P.COBERTURA_MESES:(k.pm||1);
    // Regla de temporalidad: fase del mes siguiente, escalón conservador si la temporada es variable, cobertura máxima si va bajando
    let RG=null,cobC=cob;
    // parte del mes en curso que ya pasó: si se usa la venta del mes en curso, el horizonte se cuenta desde hoy (igual que más abajo)
    const pcX=D.parcial,off=(pcX&&P.PARCIAL_ACTIVA&&pcX.p>=P.PARCIAL_MIN_AVANCE&&pcX.p<1&&k.par!=null&&(k.ex||0)>0)?Math.max(0,Math.min(1,pcX.pHoy!=null?pcX.pHoy:pcX.p)):0;
    if(P.REGLA_TEMP&&u.RG){const mo0=(m0+T)%12,I2=u.IR,fs=L.fase(I2,mo0,P),vb=u.RG.varb[(mo0+1)%12];let cons=null;
      if(fs.fase==='BAJANDO'&&vb){const emin=Math.min(...vb);if(emin<fs.escalon){cons=emin;const fc=emin/fs.escalon;f=Float64Array.from(f,(x,h)=>h>=1?x*fc:x);}}
      if(fs.fase==='BAJANDO')cobC=Math.min(cob,P.COB_BAJANDO_SEM*7/30.4);
      // no comprar para la siguiente temporada alta si empieza después de que llegue el pedido: se cubre hasta el mes anterior
      // inicio y horizonte en la misma escala: meses desde hoy (inicio cuenta desde el primer día del mes en curso)
      let corte=null;const iniR=fs.inicio!=null?fs.inicio-off:null;if(P.CORTE_TEMPORADA&&iniR!=null&&iniR>H&&iniR<H+cobC){corte=fs.inicio;cobC=Math.max(0,iniR-H);}
      const SUi=SU[i],tu=T-1,mn=(mo0+1)%12;let rec=null;
      {const rs=[];for(let t=T+1-12;t>=0&&t>=T+1-36;t-=12)if(SUi.rec[t]&&k.s[t]-SUi.pico[t]>0)rs.push(SUi.pico[t]/(k.s[t]-SUi.pico[t]));if(rs.length)rec=mediana(rs);}
      RG={ventaMes:k.s[tu],picoMes:SUi.es[tu]&&!SUi.rec[tu]?SUi.pico[tu]:0,recMes:!!SUi.rec[tu],alertaMes:SUi.al[tu],ritmo:u.RG.base,regular:u.RG.regular,meses:u.RG.meses,conVenta:u.RG.conVenta,
        topado:u.RG.topado,fuente:u.RG.fuente[mn],anios:u.RG.anios,variable:vb||null,conservador:cons,escalon:fs.escalon,fase:fs.fase,inicio:fs.inicio,
        pronMes:f[0],pronSig:f[1],picoRec:rec,cobOrig:cob,cob:cobC,corte,
        picos12:(()=>{let a=0,c=0;for(let t=Math.max(0,T-12);t<T;t++)if(SUi.es[t]&&!SUi.rec[t]){a+=SUi.pico[t];c++;}return{piezas:a,meses:c};})()};}
    let Fh=L.acum(f,H),Fhc=L.acum(f,Math.min(12,H+cob));
    // Mes en curso: con la venta que lleva el mes se estima su cierre, se actualiza el nivel y el horizonte se cuenta desde hoy
    const pc_=D.parcial;
    if(pc_&&P.PARCIAL_ACTIVA&&pc_.p>=P.PARCIAL_MIN_AVANCE&&pc_.p<1&&k.par!=null&&(k.ex||0)>0){
      const z=L.mesEnCurso(Math.max(0,k.par),pc_.p,f[0],PR[b],P);
      const s2=k.s.concat([z.cierre]),e2=noAg[i]?(()=>{const e=new Uint8Array(T+1).fill(1);e.set(noAg[i]);return e;})():null;
      const f2=L.pronosticar({s:s2,v:L.validos(s2,T+1,P,e2),o:T+1,m0,I:u.I,g:u.g},12,P)[m],q=Math.max(0,1-(pc_.pHoy!=null?pc_.pHoy:pc_.p)),resto=q*z.mes;
      par={v:k.par,p:pc_.p,ritmo:z.ritmo,antes:f[0],cierre:z.cierre,resto,sigAntes:f[1],sig:f2[0]};
      Fh=L.acumHoy(resto,q,f2,H);Fhc=L.acumHoy(resto,q,f2,Math.min(12,H+cob));
      f=Float64Array.from([z.cierre].concat(Array.from(f2).slice(0,11)));
    }
    const esc=L.escala(Fh,PR[b],H,P),Dm=Fh/H;
    const ZE=er.de(i,TP[b],H),pozo=ZE.pz,pr=ZE.pr,q=ZE.q;
    // Demanda adicional ya planeada (ofertas y aperturas de tiendas), por mes a partir del mes en curso
    const p0=par?Math.max(0,Math.min(1,pc_.pHoy!=null?pc_.pHoy:pc_.p)):0;
    const EX=L.extras(k,f,u.I,(m0+T)%12,P);
    // Nivel de inventario para un periodo de protección Hx y una cobertura cx (se usa también para compra nacional e importación)
    const nivel=(Hx,cx)=>{
      let Fx=Fh,Fxc=Fhc;
      if(Hx!==H||cx!==cob){if(par){const q_=Math.max(0,1-(pc_.pHoy!=null?pc_.pHoy:pc_.p));Fx=L.acumHoy(par.resto,q_,Float64Array.from(f.slice(1)),Hx);Fxc=L.acumHoy(par.resto,q_,Float64Array.from(f.slice(1)),Math.min(12,Hx+cx));}
        else{Fx=L.acum(f,Hx);Fxc=L.acum(f,Math.min(12,Hx+cx));}}
      const eh=L.extraIni(EX.m,p0,Hx),ec=L.extraIni(EX.m,p0,Math.min(12,Hx+cx));
      const ex_=Hx===H?esc:L.escala(Fx,PR[b],Hx,P),qq=Hx===H?q:er.de(i,TP[b],Hx).q;
      let iv=L.inventario({Fh:Fx+eh,Dm:Fx/Hx,esc:ex_,qServ:qq(p),Fcic:Math.max(0,(Fxc+ec)-(Fx+eh)),ex:k.ex,bo:k.bo,conBO:!!P.CON_BO},P),rd=null;
      if(k.red){rd=L.red.calcular(k.red,{s:k.s,f,I:u.I,mo0:(m0+T)%12,meses:MES,H:Hx,cob:cx,hasta:iv.hasta,punto:iv.punto},P);
        rd.hastaSin=iv.hasta;iv=Object.assign({},iv,{hasta:rd.hasta,propuesta:Math.max(0,rd.hasta-iv.disp)});}
      // aperturas: lo que la tienda nueva necesita del CEDI (inventario inicial + venta), por la parte que surte el CEDI
      const fa=rd?rd.alfa:1,ah=EX.ap.length?(L.extraEn(EX.apm,p0,Hx)+L.extraIni(EX.apb,p0,Hx))*fa:0,ahc=EX.ap.length?(L.extraEn(EX.apm,p0,Math.min(12,Hx+cx))+L.extraIni(EX.apb,p0,Math.min(12,Hx+cx)))*fa:0;
      if(ahc>0&&P.APERTURAS_ACTIVA){const punto=iv.punto+ah,hasta=Math.max(punto,iv.hasta+ahc);iv=Object.assign({},iv,{punto,hasta,propuesta:Math.max(0,hasta-iv.disp),pedir:iv.disp<=punto,
        dias:Dm>0?Math.max(0,(iv.disp-punto)/(Dm/30)):null});}
      return{iv,rd,eh,ec,ah,ahc,fa};
    };
    let NV=nivel(H,cobC);let inv=NV.iv,red=NV.rd;
    // compra estratégica: lo que se compraría con la cobertura completa y que la regla deja fuera por ir bajando la temporada
    if(RG&&cobC<cob){const NF=nivel(H,cob);RG.estrategica=Math.max(0,NF.iv.hasta-NV.iv.hasta);RG.hastaCompleto=NF.iv.hasta;}
    // Desglose por mes de la venta que cubre la compra (de que llega el pedido a que se acaba la cobertura); [mes desde el actual, piezas, piezas que quedan como compra estratégica]
    const cm=[];{const s0=off+H,e0=s0+cobC,eF=s0+cob;for(let j=0;j<12;j++){const a=Math.max(0,Math.min(j+1,e0)-Math.max(j,s0)),b=Math.max(0,Math.min(j+1,eF)-Math.max(j,e0,s0));
      if(a>0||b>0)cm.push([j,Math.round(a*(f[j]||0)*10)/10,Math.round(b*(f[j]||0)*10)/10]);}}
    // Compra nacional e importación (plan_abasto_dual): mismo cálculo con su tiempo de entrega y sus meses objetivo
    let dual=null;
    if(k.dual){const d=k.dual,hx=lt=>clip((lt||0)+P.DIAS_REACCION/30,0.25,P.H_MAX),cv=pm=>P.COBERTURA_MESES>0?P.COBERTURA_MESES:(pm||1);dual={};
      if(d.ltN!=null||d.pmN!=null){const Hn=hx(d.ltN!=null?d.ltN:k.lt),z=nivel(Hn,cv(d.pmN!=null?d.pmN:k.pm));dual.N={H:Hn,punto:z.iv.punto,hasta:z.iv.hasta};}
      if(d.ltI!=null||d.pmI!=null){const Hi=hx(d.ltI!=null?d.ltI:k.lt),z=nivel(Hi,cv(d.pmI!=null?d.pmI:k.pm));dual.I={H:Hi,punto:z.iv.punto,hasta:z.iv.hasta};}
      Object.assign(dual,{ltN:d.ltN,pmN:d.pmN,ltI:d.ltI,pmI:d.pmI,stk:d.stk,stkF:d.stkF,stkP:d.stkP,fI:d.fI});}
    const extra={of:NV.eh>0||NV.ec>0?{h:NV.eh,c:NV.ec,lst:EX.of}:null,ap:NV.ahc>0&&P.APERTURAS_ACTIVA?{h:NV.ah,c:NV.ahc,fa:NV.fa,lst:EX.ap}:null};
    // probabilidad de agotarse antes de que llegue un pedido levantado hoy (según los errores pasados de claves parecidas)
    let pa=null;const base=pozo.length>=20?pozo:null;
    if(base&&esc>0){const lim=(inv.disp-Fh)/esc;let lo=0,hi=base.length;while(lo<hi){const md=(lo+hi)>>1;if(base[md]<=lim)lo=md+1;else hi=md;}pa=1-lo/base.length;}
    const eRel=E.sumA[i]>0?E.err[i*nM+E.sel[i]]/E.sumA[i]:null,pd=D.portal?D.portal(i,T):null;
    const r3=x=>Math.round(x*1000)/1000;
    claves[i]={c:k.c,consulta:k.consulta?1:0,llenado:k.llenado||null,pc:Array.from(PC.subarray(i*14,i*14+14),x=>Math.round(x*1e4)/1e4),tipo:TIPOS[TP[b]],metodo:m,propio:!!E.propio[i],pruebas:E.cnt[i],errRel:eRel,conf:GN[E.gr[i]],servicio:p,H,cob:cobC,cobOrig:cob,Dm,
      f:Array.from(f,r3),idx:Array.from(u.I,r3),crec:u.g,q10:q(0.10)*(Fh>0?esc/Fh:0),q90:q(0.90)*(Fh>0?esc/Fh:0),
      bajo:Math.max(0,Fh+q(0.10)*esc),esperado:Fh,alto:Math.max(0,Fh+q(0.90)*esc),
      punto:inv.punto,hasta:inv.hasta,seguridad:inv.seguridad,disp:inv.disp,propuesta:inv.propuesta,pedir:inv.pedir,dias:inv.dias,pAgotar:pa,
      Dportal:pd,puntoPortal:pd!=null?pd*(k.lt||0)*P.FACT_ALARMA:null,hastaPortal:pd!=null?pd*((k.lt||0)+(k.pm||0)):null,
      val:Array.from(u.v),red,par,te:TE[i],dual,extra,regla:RG,cm,temp:{cls:['BAJA','NORMAL','ALTA'][ZE.cls],est:ZE.est,de:ZE.de,w:ZE.w,n:pozo.length,np:pr.length}};
  }
  av('Listo',1);
  return{version:L.VERSION,param:P,meses:MES,pruebas:pruebas.map(t=>MES[t]),resumen,calibracion,
    porConfiabilidad:{A:cerrar(porG.A),B:cerrar(porG.B),C:cerrar(porG.C)},omision:Object.fromEntries(TIPOS.map((t,j)=>[t,MET[E.omi[j]]])),claves};
};

// ── Método actual del portal, con la misma serie y los mismos meses agotados ──
// PL = objeto P de plan_logica.js. Devuelve función (i, o) → venta mensual; guarda lo ya calculado.
L.portalDe=(PL,D)=>{
  const MES=D.meses,T=MES.length,memo=new Map();
  const obj=D.claves.map(k=>{const o={};k.s.forEach((x,t)=>{if(x)o[MES[t]]=x;});return o;});
  const ags=D.claves.map(k=>{if(!k.ag)return null;const z=new Set();k.ag.forEach((x,t)=>{if(x)z.add(MES[t]);});return z;});
  return(i,o)=>{
    const key=i*64+o;let r=memo.get(key);if(r!==undefined)return r;
    const k=D.claves[i],ref=MES[o]||PL.ym(MES[T-1],1);const s={};for(const m in obj[i])if(m<ref)s[m]=obj[i][m];
    const N=Math.max(1,Math.ceil(k.pm||1)),ag=ags[i]?m=>ags[i].has(m):()=>false;
    const ap=PL.antPron(s,ref,N,ag,PL.ym(ref,-1),MES[0]);
    const Dp=ap.I!=null?ap.I:(ap.A!=null&&ap.P!=null?(ap.A+ap.P)/2:(ap.A!=null?ap.A:(ap.P!=null?ap.P:0)));
    const ly=PL.R.TEMP_MODO==='INDICE'?PL.antPron(s,PL.ym(ref,-12),N,ag,PL.ym(ref,-13),MES[0]):null;
    const br=PL.baseRec({A:ap.A,P:ap.P,N,pm:k.pm,nA:ap.nA,nP:ap.nP,bD:ap.I!=null?'INTERMITENTE 12 MESES':'',D:Dp,Aly:ly?ly.A:undefined,nAly:ly?ly.nA:undefined});
    let c0=br.c;if(br.b!=='INTER'&&ap.W>0&&ap.nW>=6&&(!(c0>0)||c0<ap.W/PL.R.IRREG||c0>ap.W*PL.R.IRREG))c0=ap.W;
    r=c0>PL.R.D_MIN*1.0001?c0:0;memo.set(key,r);return r;
  };
};

// Junta los totales por clave (k.pc) de una lista de claves y devuelve error y alarma como el resumen de la prueba
L.juntarPC=lista=>{const t=new Float64Array(14);lista.forEach(k=>{if(k.pc)for(let j=0;j<14;j++)t[j]+=k.pc[j]||0;});
  return{n:t[0],error:t[3]?t[1]/t[3]:null,sesgo:t[3]?t[2]/t[3]:null,atina30:t[7]?t[4]/t[7]:null,muyCorto:t[7]?t[5]/t[7]:null,sePasa:t[7]?t[6]/t[7]:null,
    nCal:t[8],cubre:t[8]?t[9]/t[8]:null,meses:t[8]?t[10]/t[8]:null,objetivo:t[8]?t[11]/t[8]:null,surtido:t[13]?1-t[12]/t[13]:null};};
// Regla de escenario que le toca a una clave: la más específica (más campos llenos) y, si empatan, la más reciente. x = {conf, g, sg, ssg}
// Clasificación ABC asignada por una regla del laboratorio (por periodo): cambia la rotación con la que se fija el nivel de servicio
L.ABC_ROT={'AAA':'SAGRADOS','A':'ALTA ROTACION','N':'ALTA ROTACION','B':'MEDIA ROTACION','C':'MEDIA ROTACION','X':'LENTA ROTACION','Y':'LENTA ROTACION','NN':'NUEVOS'};
L.rotSrv=(k,P)=>(P&&P.ROT_OVR&&P.ROT_OVR[k.c])||k.rot;
L.reglaDe=(reglas,x,hoy)=>{let best=null,bs=-1,emp=false;
  for(const r of reglas){if(r.activa===false)continue;if(r.desde&&hoy<r.desde)continue;if(r.hasta&&hoy>r.hasta)continue;
    if(r.calif&&r.calif!==x.conf)continue;if(r.grupo&&r.grupo!==x.g)continue;if(r.subgrupo&&r.subgrupo!==x.sg)continue;if(r.subsubgrupo&&r.subsubgrupo!==x.ssg)continue;
    const sc=(r.calif?1:0)+(r.grupo?1:0)+(r.subgrupo?1:0)+(r.subsubgrupo?1:0);
    if(sc>bs||(sc===bs&&String(r.creado_en||'')>String(best.creado_en||''))){emp=sc===bs;bs=sc;best=r;}else if(sc===bs)emp=true;}
  return best?{r:best,empate:emp}:null;};
if(typeof module!=='undefined'&&module.exports)module.exports=L;else root.LAB=L;
})(typeof window!=='undefined'?window:globalThis);
