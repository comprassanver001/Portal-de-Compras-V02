// Portal de Compras V2 · AMBIENTE DE PRUEBAS · Carga del día con los reportes del sistema (dic-2026)
// Arma lo que hoy trae la hoja Detalle del Excel maestro con los reportes tal como salen del sistema:
//   RP03-08 (existencia, estatus, grupo, unidades) · RP01-23 y RP01-16 (OCs y BO) · RP01-07 (entradas)
//   Tiempos de entrega y niveles de inventario (tiempo de entrega, objetivo, rotación y ABC) · RP06-09 (comprador)
// y lo compara contra lo que el portal de producción guardó del Excel maestro ese mismo día.
// BO: el correcto es el de las OCs abiertas (RP01-16); revisado por Fernando el 8-dic-2026: el BACK ORDER del sistema duplica cantidades y a veces no trae el detalle de la OC.
// Funciones puras: reciben tablas (arreglo de filas) y no tocan la base. Necesitan P (plan_logica.js).
(function(raiz){
  'use strict';
  var P=raiz.P;
  var C=raiz.CDIA={};
  var N=function(s){return P.norm(s);};

  // ── Reportes que reconoce, por sus columnas (el nombre del archivo no importa) ──
  C.TIPOS=[
    {id:'rp0308',frec:'diario',reporte:'RP03-08 Existencias con Todas las Unidades',cubre:'Existencia del CEDI, estatus de compra y de venta, grupo, unidades y factores, claves nuevas',
      req:['IDARTICULO','ESTATUS_COMPRA','EXIUNIMIN','PZASXUNIDAD_MINIMA']},
    {id:'rp0123',frec:'diario',reporte:'RP01-23 Órdenes de Compra',cubre:'OCs: estatus, sucursal, proveedor y observaciones (entregas directas)',
      req:['FOLIO','SUCURSAL','PROVEEDOR','ESTATUS','BACK ORDER']},
    {id:'rp0116',frec:'diario',reporte:'RP01-16 Productos Incluidos en una OC Aplicada',cubre:'Lo pendiente de cada OC por clave (el BO)',
      req:['FOLIO OC','CLAVE','PZASXUNI','CANTIDAD PED','CANTIDAD PEND']},
    {id:'rp0124',frec:'diario',reporte:'RP01-24 Historial de Recibo de Mercancía (detallado)',cubre:'Estatus de cada folio de entrada (aplicado, costeado, liquidado, cancelado) para no contar entradas canceladas',
      req:['FOLIO DE ENTRADA','ESTATUS','CANTIDAD RECIBIDA','FOLIO ORD COM']},
    {id:'rp0107',frec:'diario',reporte:'RP01-07 Compras por ID',cubre:'Entradas al CEDI (fecha y cantidad recibida por OC)',
      req:['FOLIO','FECHA REC','FOLIO OC','CLAVE','CANT REC']},
    {id:'tiempos',frec:'cuando cambie',reporte:'Tiempos de entrega y niveles de inventario',cubre:'Tiempo de entrega, meses objetivo, rotación y ABC de cada clave',
      req:['ID','TIEMPO DE ENTREGA NUEVO','PEDIDO MAXIMO NUEVO (MESES DE INVENTARIO)','CLASIFICACION NUEVA','CLASIFICACION ABC NUEVA']},
    {id:'rp0224',frec:'diario',reporte:'RP02-24 Ventas Netas por Artículo',cubre:'Venta acumulada del mes (del día 1 a ayer) por clave; se sube una vez filtrado a SANVER y otra a Mayoreo',
      req:['CLAVE','VENTAUNI','DEV UNI','VN UNI']},
    {id:'mfacum',frec:'diario',reporte:'Venta acumulada Mas Ferre (plantilla)',cubre:'Venta acumulada del mes (del día 1 a ayer) por sucursal y clave de las tiendas Mas Ferre',
      req:['FECHA CORTE','SUCURSAL','CLAVE','VENTA ACUMULADA']},
    {id:'rp0609',frec:'semanal',reporte:'RP06-09 Productos por Estructura Comercial',cubre:'Comprador asignado, grupo, subgrupo y sub-sub-grupo, estatus',
      req:['CLAVE','GRUPO','SUB SUBGRUPO','ESTATUS COMPRA','COMPRADOR']}
  ];
  C.tipo=function(id){return C.TIPOS.filter(function(t){return t.id===id;})[0]||null;};

  // Variables de la carga (las mismas que hoy reproduce el Excel maestro; se cambian en Admin)
  C.CFG_DEF={
    estatus:['L+','LS','PRUEBA','INSUMO PRODUCCION'],  // estatus de compra (RP03-08) que entran al cálculo
    soloTiempos:true,       // solo claves que vienen en el archivo de tiempos
    exMin1:true,            // existencia negativa o menor a 1 = 0
    exMinBV:true,           // si no alcanza para 1 unidad básica de venta (bolsa, paquete, rollo…) la existencia cuenta como 0 = faltante
    margenBV:3,             // % de tolerancia para claves que se miden (metro, kilo, m2…): 249.9 m de un rollo de 250 sí cuenta
    exEntero:true,          // existencia redondeada al entero como el Detalle (los .5 al número par)
    sucursales:['SANVER'],  // sucursal de las OCs del RP01-23
    provFueraBO:[],         // proveedores cuyas OCs no cuentan en el BO (p. ej. OTROS INGRESOS)
    edEnBO:true,            // las OCs de entrega directa cuentan en el BO (como el Detalle; el cálculo ya las separa)
    sinCompra:true,         // SIN COMPRA lo calcula el portal con su historial (OCs, entradas, compras ED, existencia, BO y venta)
    sinEntradaCedi:true,    // con el historial de entradas (RP01-07 desde 2023): sin ninguna entrada al CEDI = SIN COMPRA (fuera de faltantes, riesgo y bono) hasta su primera entrada
    cuentanSinEntrada:[],   // claves que sí cuentan aunque no tengan entrada al CEDI
    noCuentanConEntrada:[], // claves que NO cuentan en faltantes, riesgo ni bono aunque tengan entrada al CEDI (p. ej. YY*); sí llevan propuesta
    ventaReal:false,         // dic-2026: demanda = mayoreo + Mas Ferre − ED (+ faltante de tiendas a su número base); apagada = venta SANVER
    insumosConPropuesta:true,// las SIN COMPRA sin ninguna entrada ni OC al CEDI (insumos de producción, implementaciones) sí llevan propuesta; las de entrega directa y las de OC pedida no
    rotTrasCompra:'tiempos',// rotación de una clave que ya tuvo compra: 'tiempos' = la del archivo · 'nuevos' = NUEVOS los primeros días
    diasNuevos:90,
    comprador:'rp0609',     // de dónde sale el comprador: 'rp0609' o 'tiempos'
    edFuente:'rp0107',    // de dónde salen las entregas directas del mes: rp0107 (entradas + observación del RP01-23) o compras (Compras_por_ID)
    edNoFrases:['PINTURAS VINILICAS','ROXANA MARTINEZ'],
    edOcSi:['114616'], // OCs que sí son entrega directa (ganan sobre el tipo definido a mano en producción)
    edOcCedi:['114615'],             // OCs que son CEDI aunque la observación diga otra cosa // frases de la observación que NO son entrega directa
    entradasFuera:['CANCELADO'], // estatus de folio de entrada (RP01-24) que no cuentan como entrada
    exclusiones:[]          // [{tipo:'clave'|'oc'|'indicadores', valor, motivo, desde, hasta, por, en}]
  };
  C.cfg=function(v){var o=JSON.parse(JSON.stringify(C.CFG_DEF));if(v&&typeof v==='object')Object.keys(o).forEach(function(k){if(v[k]!==undefined)o[k]=v[k];});return o;};

  // ── Encabezados: busca la fila con todas las columnas requeridas (los reportes traen 10-15 filas de título) ──
  C.encabezado=function(aoa,req){
    var rq=req.map(N);
    for(var i=0;i<Math.min(40,aoa.length);i++){
      var f=(aoa[i]||[]).map(N);
      if(rq.every(function(r){return f.indexOf(r)>=0;})){var idx={};rq.forEach(function(r,j){idx[req[j]]=f.indexOf(r);});return{fila:i,idx:idx,cols:f};}
    }
    return null;
  };
  // Fecha de consulta que imprime el reporte en el título (si la trae)
  C.fechaConsulta=function(aoa,hasta){
    for(var i=0;i<Math.min(hasta||15,aoa.length);i++){var r=aoa[i]||[];
      for(var j=0;j<r.length;j++){if(/FECHA DE CONSULTA/.test(N(r[j]))){for(var k=j+1;k<r.length;k++){var f=P.fecha(r[k]);if(f)return f;}var g=aoa[i+1]&&P.fecha((aoa[i+1]||[]).filter(function(x){return x!==''&&x!=null;})[0]);if(g)return g;}}}
    return null;
  };
  // Reconoce qué reporte es una hoja. Devuelve {id, h} o null
  C.reconocer=function(aoa){
    for(var t=0;t<C.TIPOS.length;t++){var h=C.encabezado(aoa,C.TIPOS[t].req);if(h)return{id:C.TIPOS[t].id,h:h};}
    return null;
  };

  var txt=function(v){return v==null?'':String(v).trim();};
  // Redondeo al entero como el Excel maestro: los .5 van al número par (120.5 → 120, 121.5 → 122)
  C.redondeo=function(x){var f=Math.floor(x),d=x-f;if(Math.abs(d-0.5)<1e-9)return f%2===0?f:f+1;return Math.round(x);};
  var col=function(h,n){return h.cols.indexOf(N(n));};

  // ── Lectura de cada reporte ──
  C.leer={};
  C.leer.rp0308=function(aoa,h){
    var c=function(n){return col(h,n);},iK=c('IDARTICULO'),iD=c('DESCRIPCION'),iM=c('MARCA'),iG=c('GRUPO'),iS=c('SUBGRUPO'),iSS=c('SUB_SUBGRUPO'),iA=c('FECHA_ALTA'),
      iEC=c('ESTATUS_COMPRA'),iEV=c('ESTATUS_VTA'),iUC=c('UNIDAD_COMPRA'),iPC=c('PZASXUNI_COMPRA'),iUM=c('UNIDAD_MINIMA'),iPM=c('PZASXUNIDAD_MINIMA'),iUB=c('UNIDAD_BV'),iPB=c('PZASXUNIDAD_BV'),iX=c('EXIUNIMIN'),iCo=c('COSTOUC_BM');
    var m=new Map();
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var k=P.clave(r[iK]);if(k==null)continue;
      m.set(k,{clave:k,desc:txt(r[iD]),marca:txt(r[iM]),grupo:txt(r[iG]),subgrupo:txt(r[iS]),subsub:txt(r[iSS]),alta:iA>=0?P.fecha(r[iA]):null,
        estC:N(r[iEC]),estV:iEV>=0?N(r[iEV]):'',ucomp:iUC>=0?N(r[iUC]):'',pzComp:iPC>=0?P.num(r[iPC]):null,umin:iUM>=0?N(r[iUM]):'',pzMin:P.num(r[iPM]),ubv:iUB>=0?N(r[iUB]):'',pzBV:iPB>=0?P.num(r[iPB]):null,
        ex:P.num(r[iX]),costo:iCo>=0?P.num(r[iCo]):null});}
    return{claves:m,n:m.size};
  };
  // Factor a unidad mínima de una cantidad que viene en la unidad «unidad» (dic-2026): mínima = 1; básica de venta = PZASXUNIDAD_BV ÷ PZASXUNIDAD_MINIMA;
  // compra = PZASXUNI_COMPRA ÷ PZASXUNIDAD_MINIMA. Sin dato de la clave o unidad desconocida: se toma como básica de venta (así vienen los reportes de MF).
  C.factorMin=function(u,unidad){if(!u||!(u.pzMin>0))return{f:1,ok:false};var n=N(unidad||'');
    var z=function(x){return String(x||'').replace(/\s*\d+$/,'');};if(n&&n===u.umin)return{f:1,ok:true};var bv=u.pzBV>0?u.pzBV/u.pzMin:1;
    if(n&&n===u.ubv)return{f:bv,ok:true};if(n&&n===u.ucomp&&u.pzComp>0)return{f:u.pzComp/u.pzMin,ok:true};if(n&&z(n)===z(u.umin))return{f:1,ok:true};return{f:bv,ok:!n};};
  // Para el cálculo: {c:{clave:[mínima, básica de venta, factor]}} de las claves cuya unidad de venta no es 1 pieza; ls: claves LS (venta solo mayoreo)
  C.mapaBV=function(claves){var c={},ls=[];claves.forEach(function(u,k){if(u.estC==='LS')ls.push(k);if(!(u.pzMin>0)||!(u.pzBV>0))return;var f=u.pzBV/u.pzMin;if(Math.abs(f-1)>1e-9)c[k]=[u.umin,u.ubv,Math.round(f*1e6)/1e6];});return{c:c,ls:ls};};
  C.leer.rp0123=function(aoa,h){
    var c=function(n){return col(h,n);},iF=c('FOLIO'),iS=c('SUCURSAL'),iD=c('FECHA'),iP=c('PROVEEDOR'),iO=c('OBSERVACIONES'),iE=c('ESTATUS'),iB=c('BACK ORDER'),iC=c('COMPRADOR CAPTURO'),iE2=c('ESTADO OC'),iC2=c('COMPRADOR'),iFE=c('FECHA ENTREGA'),iPl=c('PLAZO PAGO'),iSu=c('SUBTOTAL'),iIv=c('IMPORTE IVA'),iIm=c('IMPORTE'),iFl=c('FLETE X COBRAR'),iTr=c('TRANSPORTISTA'),iAp=c('ACEPTA PARCIALES'),iRL=c('REFERENCIA LISTA');
    var m=new Map();
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var f=P.clave(r[iF]);if(f==null)continue;
      m.set(f,{folio:f,suc:N(r[iS]),fecha:iD>=0?P.fecha(r[iD]):null,prov:txt(r[iP]),obs:iO>=0?txt(r[iO]):'',estatus:N(r[iE]),bo:N(r[iB]),
        capturo:iC>=0?txt(r[iC]):'',comprador:iC2>=0?N(r[iC2]):'',estado:iE2>=0?N(r[iE2]):'',entrega:iFE>=0?P.fecha(r[iFE]):null,
        plazo:iPl>=0?r[iPl]:'',subtotal:iSu>=0?r[iSu]:'',iva:iIv>=0?r[iIv]:'',importe:iIm>=0?r[iIm]:'',flete:iFl>=0?r[iFl]:'',transp:iTr>=0?txt(r[iTr]):'',parciales:iAp>=0?r[iAp]:'',ref:iRL>=0?txt(r[iRL]):''});}
    return{ocs:m,n:m.size};
  };
  C.leer.rp0116=function(aoa,h){
    var c=function(n){return col(h,n);},iF=c('FOLIO OC'),iD=c('FECHA OC'),iP=c('PROVEEDOR'),iK=c('CLAVE'),iDe=c('DESCRIPCION'),iM=c('MARCA'),iU=c('UNIDAD'),iCo=c('CONTENIDO'),
      iZ=c('PZASXUNI'),iPe=c('CANTIDAD PED'),iPn=c('CANTIDAD PEND'),iB=c('BACKORDER'),iFE=c('FECHA ENTREGA');
    var L=[];
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var f=P.clave(r[iF]),k=P.clave(r[iK]);if(f==null||k==null)continue;
      L.push({folio:f,fecha:iD>=0?P.fecha(r[iD]):null,prov:iP>=0?txt(r[iP]):'',clave:k,desc:iDe>=0?txt(r[iDe]):'',marca:iM>=0?txt(r[iM]):'',unidad:iU>=0?N(r[iU]):'',contenido:iCo>=0?txt(r[iCo]):'',
        pz:P.num(r[iZ]),ped:P.num(r[iPe])||0,pend:P.num(r[iPn])||0,backorder:iB>=0?P.num(r[iB]):null,entrega:iFE>=0?P.fecha(r[iFE]):null});}
    return{lineas:L,n:L.length};
  };
  C.leer.rp0107=function(aoa,h){
    var c=function(n){return col(h,n);},iR=c('FOLIO'),iD=c('FECHA REC'),iO=c('FOLIO OC'),iK=c('CLAVE'),iQ=c('CANT REC'),iP=c('PZAS X UNIDAD'),iC=c('COMPRADOR'),iU=c('UNIDAD');
    var L=[],desde=null,hasta=null;
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var oc=P.clave(r[iO]),k=P.clave(r[iK]),f=P.fecha(r[iD]),q=P.num(r[iQ]);if(oc==null||k==null||!f||q==null)continue;
      L.push({folio_rec:P.clave(r[iR])||0,folio_oc:oc,clave:k,fecha:f,cantidad:q,pz:iP>=0?P.num(r[iP]):null,unidad:iU>=0?N(r[iU]):'',comprador:iC>=0?N(r[iC]):''});if(!desde||f<desde)desde=f;if(!hasta||f>hasta)hasta=f;}
    return{entradas:L,n:L.length,desde:desde,hasta:hasta};
  };
  C.leer.rp0124=function(aoa,h){
    var c=function(n){return col(h,n);},iF=c('FOLIO DE ENTRADA'),iE=c('ESTATUS'),iO=c('FOLIO ORD COM'),iD=c('FECHA RECIBO');
    var m=new Map(),n=0,est={};
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var f=P.clave(r[iF]);if(f==null)continue;n++;var e=N(r[iE]);
      if(!m.has(f)){m.set(f,{folio:f,estatus:e,oc:P.clave(r[iO]),fecha:iD>=0?P.fecha(r[iD]):null});est[e]=(est[e]||0)+1;}}
    // Periodo que imprime el título: «Periodo: <desde> Al <hasta>»
    var desde=null,hasta=null;for(var i2=0;i2<h.fila;i2++){var rr=aoa[i2]||[];if(rr.some(function(x){return/PERIODO/.test(N(x));})){var fs=rr.map(function(x){return P.fecha(x);}).filter(Boolean);desde=fs[0]||null;hasta=fs[1]||null;}}
    return{folios:m,n:m.size,lineas:n,estatus:est,desde:desde,hasta:hasta};
  };
  C.leer.tiempos=function(aoa,h){
    var c=function(n){return col(h,n);},iK=c('ID'),iTE=c('TIEMPO DE ENTREGA NUEVO'),iOB=c('PEDIDO MAXIMO NUEVO (MESES DE INVENTARIO)'),iR=c('CLASIFICACION NUEVA'),iA=c('CLASIFICACION ABC NUEVA'),iC=c('COMPRADOR'),iD=c('DESCRIPCION');
    var m=new Map(),dup=[];
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var k=P.clave(r[iK]);if(k==null)continue;if(m.has(k))dup.push(k);
      m.set(k,{clave:k,te:P.num(r[iTE]),obj:P.num(r[iOB]),rot:txt(r[iR]),abc:txt(r[iA]),comp:iC>=0?N(r[iC]):'',desc:iD>=0?txt(r[iD]):''});}
    return{claves:m,n:m.size,duplicadas:dup};
  };
  C.leer.rp0609=function(aoa,h){
    var c=function(n){return col(h,n);},iK=c('CLAVE'),iG=c('GRUPO'),iS=c('SUBGRUPO'),iSS=c('SUB SUBGRUPO'),iEV=c('ESTATUS VTA'),iEC=c('ESTATUS COMPRA'),iC=c('COMPRADOR');
    var m=new Map();
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var k=P.clave(r[iK]);if(k==null)continue;
      m.set(k,{clave:k,grupo:txt(r[iG]),subgrupo:iS>=0?txt(r[iS]):'',subsub:txt(r[iSS]),estV:iEV>=0?N(r[iEV]):'',estC:N(r[iEC]),comp:N(r[iC])});}
    return{claves:m,n:m.size};
  };

  C.leer.rp0224=function(aoa,h){
    var c=function(n){return col(h,n);},iK=c('CLAVE'),iV=c('VN UNI'),iU=c('UNIDAD MIN');
    var m=new Map();
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var k=P.clave(r[iK]);if(k==null)continue;var v=P.num(r[iV])||0;m.set(k,(m.get(k)||0)+v);}
    return{acum:m,n:m.size,total:[...m.values()].reduce(function(a,b){return a+b;},0)};
  };
  C.leer.mfacum=function(aoa,h){
    var c=function(n){return col(h,n);},iF=c('FECHA CORTE'),iS=c('SUCURSAL'),iK=c('CLAVE'),iU=c('UNIDAD BVENTA'),iV=c('VENTA ACUMULADA');
    var m=new Map(),suc=[],fechas={};
    for(var i=h.fila+1;i<aoa.length;i++){var r=aoa[i]||[];var k=P.clave(r[iK]);if(k==null)continue;var v=P.num(r[iV])||0,f=P.fecha(r[iF]),s=N(r[iS]);
      if(f)fechas[f]=(fechas[f]||0)+1;m.set(k,(m.get(k)||0)+v);suc.push({sucursal:s,clave:k,unidad:iU>=0?N(r[iU]):'',acumulado:v});}
    var fs=Object.keys(fechas).sort();
    return{acum:m,suc:suc,n:m.size,total:[...m.values()].reduce(function(a,b){return a+b;},0),corte:fs.length?fs[fs.length-1]:null,variasFechas:fs.length>1?fs:null};
  };
  // Día del corte de un acumulado «del día 1 a ayer»: el día anterior a la consulta
  C.corteDeConsulta=function(f){if(!f)return null;var d=new Date(f+'T12:00:00');d.setDate(d.getDate()-1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  // Venta del día por diferencia de acumulados del mismo mes. prev = {corte, acum:Map} o null.
  // Si el corte anterior es de otro mes (o no hay), el acumulado de hoy cuenta desde el día 1: dias = días del mes hasta el corte.
  C.diferencias=function(corte,acum,prev){
    var mismoMes=prev&&prev.corte&&prev.corte.slice(0,7)===corte.slice(0,7)&&prev.corte<corte;
    var dias=mismoMes?Math.round((new Date(corte+'T12:00:00')-new Date(prev.corte+'T12:00:00'))/864e5):Number(corte.slice(8,10));
    var out=[],ks=new Set([...acum.keys()].concat(mismoMes?[...prev.acum.keys()]:[]));
    ks.forEach(function(k){var v=(acum.get(k)||0)-(mismoMes?(prev.acum.get(k)||0):0);v=Math.round(v*10000)/10000;if(Math.abs(v)>1e-9)out.push({clave:k,venta:v,dias:dias});});
    return{filas:out,dias:dias,desde:mismoMes?prev.corte:null};
  };

  // Para guardar en la base los reportes periódicos (solo lo que usa el cálculo) y volverlos a leer
  C.compactar=function(id,d){
    if(id==='tiempos')return[...d.claves.values()].map(function(x){return[x.clave,x.te,x.obj,x.rot,x.abc,x.comp];});
    if(id==='rp0124')return[...d.folios.values()].map(function(x){return[x.folio,x.estatus,x.oc,x.fecha];});
    if(id==='rp0609')return[...d.claves.values()].filter(function(x){return x.estC!=='BAJA';}).map(function(x){return[x.clave,x.comp,x.grupo,x.subgrupo,x.subsub,x.estC,x.estV];});
    return null;
  };
  C.expandir=function(id,rows){
    var m=new Map();
    if(id==='tiempos')(rows||[]).forEach(function(r){m.set(Number(r[0]),{clave:Number(r[0]),te:r[1],obj:r[2],rot:r[3]||'',abc:r[4]||'',comp:r[5]||''});});
    if(id==='rp0124'){(rows||[]).forEach(function(r){m.set(Number(r[0]),{folio:Number(r[0]),estatus:r[1]||'',oc:r[2],fecha:r[3]||null});});return{folios:m,n:m.size};}
    if(id==='rp0609')(rows||[]).forEach(function(r){m.set(Number(r[0]),{clave:Number(r[0]),comp:r[1]||'',grupo:r[2]||'',subgrupo:r[3]||'',subsub:r[4]||'',estC:r[5]||'',estV:r[6]||''});});
    return{claves:m,n:m.size};
  };

  C.fusionarEntradas=function(viejo,nuevo){var m=new Map(viejo?viejo.folios:[]);(nuevo?nuevo.folios:new Map()).forEach(function(v,k){m.set(k,v);});return{folios:m,n:m.size};};
  C.foliosFuera=function(d,cfg){var fx=new Set((C.cfg(cfg).entradasFuera||[]).map(N)),s=new Set();if(d)d.folios.forEach(function(v,k){if(fx.has(v.estatus))s.add(k);});return s;};
  // Compras de entrega directa por clave y mes, con las entradas del RP01-07 y la observación de su OC en el RP01-23
  // (reemplaza el Compras_por_ID armado). o = {sinED:Set, fuera:Set folios de entrada cancelados, tipo:Map folio OC→'ED'|'CEDI'}
  // Cantidad en unidad mínima: CANT REC × PZAS X UNIDAD de la entrada ÷ PZASXUNIDAD_MINIMA del RP03-08.
  C.edDeEntradas=function(D,o){
    o=o||{};var R=D.rp0308?D.rp0308.claves:new Map(),ENC=D.rp0123?D.rp0123.ocs:new Map(),E=D.rp0609?D.rp0609.claves:new Map(),sin=o.sinED||new Set(),out=new Map(),meses={},n=0,sinEnc=0;
    (D.rp0107?D.rp0107.entradas:[]).forEach(function(x){
      if(o.fuera&&o.fuera.has(Number(x.folio_rec)))return;var ym=x.fecha.slice(0,7);meses[ym]=1;
      var t=o.tipo&&o.tipo.get(Number(x.folio_oc)),ed;
      if(t)ed=t==='ED';else{var e=ENC.get(x.folio_oc);if(!e){sinEnc++;return;}
        var comp=x.comprador||((E.get(x.clave)||{}).comp)||'';sin.forEach(function(s){if(comp.indexOf(s)===0)comp=s;});
        ed=P.esED(P.destinoED(e.obs),comp,sin);}
      if(!ed)return;var u=R.get(x.clave),f=u&&x.unidad&&u.umin&&x.unidad===u.umin?1:u&&u.pzMin>0&&x.pz>0?x.pz/u.pzMin:(u&&u.pzComp>0&&u.pzMin>0?u.pzComp/u.pzMin:1);
      var m=out.get(x.clave)||out.set(x.clave,{}).get(x.clave);m[ym]=Math.round(((m[ym]||0)+x.cantidad*f)*10000)/10000;n++;});
    return{porClave:out,meses:Object.keys(meses).sort(),lineas:n,sinEncabezado:sinEnc};
  };
  // ── Plantilla de venta diaria SANVER: una fila por clave y una columna por día (o el formato anterior FECHA, CLAVE, CANTIDAD) ──
  // hs = [{nombre, aoa}] · regresa null si el archivo no es esta plantilla
  C.fechaSerial=function(x){if(x instanceof Date)return new Date(x.getTime()-x.getTimezoneOffset()*6e4).toISOString().slice(0,10);
    if(typeof x==='number'&&x>40000&&x<60000)return new Date(Math.round((x-25569)*864e5)).toISOString().slice(0,10);return null;};
  C.leerVentaDiaria=function(hs){
    var NN=function(v){return P.norm(String(v==null?'':v)).replace(/[_ ]/g,'');};
    for(var t=0;t<hs.length;t++){var a=hs[t].aoa;
      for(var i=0;i<Math.min(10,a.length);i++){var r=a[i]||[],ic=-1;for(var j=0;j<r.length;j++)if(/^(CLAVE|IDARTICULO)$/.test(NN(r[j]))){ic=j;break;}if(ic<0)continue;
        var cols=[];for(var j2=ic+1;j2<r.length;j2++){var d=C.fechaSerial(r[j2]);if(d)cols.push([j2,d]);}
        if(cols.length<2)continue;
        var dias=new Map(),n=0,mal=0;
        for(var k=i+1;k<a.length;k++){var x=a[k];if(!x)continue;var c=P.clave(x[ic]);if(!c){if(x[ic]!==''&&x[ic]!=null)mal++;continue;}
          for(var q=0;q<cols.length;q++){var v=P.num(x[cols[q][0]]);if(!v||v<=0)continue;var m=dias.get(c);if(!m)dias.set(c,m=new Map());m.set(cols[q][1],(m.get(cols[q][1])||0)+v);n++;}}
        return{dias:dias,n:n,mal:mal,hoja:hs[t].nombre,desde:cols[0][1],hasta:cols[cols.length-1][1],nDias:cols.length};}}
    return null;
  };
  // ── Exclusiones vigentes en una fecha ──
  C.vigentes=function(cfg,fecha){
    return(cfg.exclusiones||[]).filter(function(x){return x&&x.valor!=null&&String(x.valor).trim()!==''&&(!x.desde||x.desde<=fecha)&&(!x.hasta||x.hasta>=fecha);});
  };

  // Estado de la OC (como la columna «Estado OC» del Excel maestro): con el Estatus del RP01-23 y lo pendiente contra lo pedido del RP01-16
  C.estadoOC=function(enc,lineas){
    if(enc&&enc.estatus&&enc.estatus!=='APLICADO')return'PENDIENTE APLICAR';
    if(!lineas||!lineas.length)return'RECIBIDO TOTALMENTE';
    var ped=0,pend=0;lineas.forEach(function(l){ped+=l.ped;pend+=l.pend;});
    return Math.abs(ped-pend)<1e-6?'PENDIENTE RECIBIR':'RECIBIDO PARCIALMENTE';
  };

  // ── Primera y última entrada AL CEDI por clave (sin entregas directas ni folios cancelados) ──
  // o.tipo(folio,clave,comprador) → 'ED' | 'CEDI' | null (no se sabe: OC vieja sin observación).
  // Las líneas sin tipo se comparan por clave y mes contra la compra de entrega directa de ese mes (o.edMes: clave → {AAAA-MM: cantidad}):
  // lo que pasa de la entrega directa es entrada al CEDI. o.factor(clave,pz) pasa la cantidad a unidad mínima.
  C.entradasCedi=function(entradas,o){
    o=o||{};var out=new Map(),dud=new Map(),ed=0,ced=0,sinT=0;
    var pon=function(k,f){var x=out.get(k);if(!x)out.set(k,[f,f]);else{if(f<x[0])x[0]=f;if(f>x[1])x[1]=f;}};
    (entradas||[]).forEach(function(x){
      if(o.fuera&&o.fuera.has(Number(x.folio_rec)))return;if(!(x.cantidad>0)||!x.fecha)return;
      var t=o.tipo?o.tipo(x.folio_oc,x.clave,x.comprador):null;
      if(t==='ED'){ed++;return;}if(t==='CEDI'){ced++;pon(x.clave,x.fecha);return;}
      sinT++;var q=x.cantidad*(o.factor?o.factor(x.clave,x.pz):1),key=x.clave+'|'+x.fecha.slice(0,7),g=dud.get(key);
      if(!g)dud.set(key,g={k:x.clave,ym:x.fecha.slice(0,7),q:0,f:x.fecha});g.q+=q;if(x.fecha<g.f)g.f=x.fecha;});
    var porDif=0;dud.forEach(function(g){var e=((o.edMes&&o.edMes.get(g.k))||{})[g.ym]||0;if(g.q-e>Math.max(0.5,g.q*0.02)){pon(g.k,g.f);porDif++;}});
    return{porClave:out,ed:ed,cedi:ced,sinTipo:sinT,mesesCedi:porDif};
  };
  C.mezclarEntradas=function(a,b){var m=new Map();[a,b].forEach(function(x){if(!x)return;x.forEach(function(v,k){var y=m.get(k);if(!y)m.set(k,[v[0],v[1]]);else{if(v[0]<y[0])y[0]=v[0];if(v[1]>y[1])y[1]=v[1];}});});return m;};
  // ── Arma el día: D = {rp0308, rp0123, rp0116, rp0107, tiempos, rp0609} ya leídos · H = historial de compras (para SIN COMPRA)
  // H = {oc:Set, ent:Set, ed:Set, venta:Set, primera:Map clave→fecha} (lo trae la página de la base)
  C.armar=function(D,cfg,fecha,H){
    cfg=C.cfg(cfg);H=H||{};
    var av=[],X=C.vigentes(cfg,fecha);
    var exClave=new Set(X.filter(function(x){return x.tipo==='clave';}).map(function(x){return Number(x.valor);}));
    var exOC=new Set(X.filter(function(x){return x.tipo==='oc';}).map(function(x){return Number(x.valor);}));
    var exInd=new Set(X.filter(function(x){return x.tipo==='indicadores';}).map(function(x){return Number(x.valor);}));
    // listas de claves: acepta comas, espacios, punto y coma o saltos de línea
    var lc=function(l){var o=[];(l||[]).forEach(function(v){String(v).split(/[\s,;]+/).forEach(function(x){var n=Number(x);if(n>0)o.push(n);});});return o;};
    var forz=lc(cfg.cuentanSinEntrada),noC=lc(cfg.noCuentanConEntrada);
    var R=D.rp0308.claves,T=D.tiempos?D.tiempos.claves:new Map(),E=D.rp0609?D.rp0609.claves:new Map(),ENC=D.rp0123?D.rp0123.ocs:new Map();
    var est=new Set((cfg.estatus||[]).map(N)),suc=new Set((cfg.sucursales||[]).map(N)),provX=(cfg.provFueraBO||[]).map(N).filter(Boolean);
    // BO por clave: Σ pendiente × (piezas por unidad de compra ÷ piezas por unidad mínima) del RP03-08
    var bo=new Map(),boInfo={lineas:0,fueraSuc:0,fueraCanc:0,fueraProv:0,fueraED:0,fueraOC:0,sinEnc:0},porFolio=new Map();
    (D.rp0116?D.rp0116.lineas:[]).forEach(function(l){(porFolio.get(l.folio)||porFolio.set(l.folio,[]).get(l.folio)).push(l);});
    (D.rp0116?D.rp0116.lineas:[]).forEach(function(l){
      if(!(l.pend>0))return;var e=ENC.get(l.folio);
      if(e){if(suc.size&&!suc.has(e.suc)){boInfo.fueraSuc++;return;}if(e.estatus==='CANCELADO'){boInfo.fueraCanc++;return;}}else boInfo.sinEnc++;
      var prov=N(l.prov||(e&&e.prov));if(provX.some(function(p){return prov===p;})){boInfo.fueraProv++;return;}
      if(exOC.has(l.folio)){boInfo.fueraOC++;return;}
      if(!cfg.edEnBO&&e&&P.destinoED&&P.destinoED(e.obs)){boInfo.fueraED++;return;}
      var u=R.get(l.clave),f=u&&u.pzComp>0&&u.pzMin>0?u.pzComp/u.pzMin:1;
      bo.set(l.clave,(bo.get(l.clave)||0)+l.pend*f);boInfo.lineas++;
    });
    var filas=[],sc=[],ins=[],fuera={estatus:0,tiempos:0,excluida:0,tiemposMov:[]};
    R.forEach(function(u,k){
      if(est.size&&!est.has(u.estC)){fuera.estatus++;return;}
      var t=T.get(k);if(cfg.soloTiempos&&!t){fuera.tiempos++;if((Number(u.ex)||0)>=1||bo.get(k)>0)fuera.tiemposMov.push(k);return;}
      if(exClave.has(k)){fuera.excluida++;return;}
      var e=E.get(k);
      var ex=u.ex==null?0:u.ex;if(cfg.exMin1&&ex<1)ex=0;if(cfg.exEntero)ex=C.redondeo(ex);
      // Unidad básica de venta: piezas de la mínima que forman 1 unidad de venta (p. ej. bolsa de 20 piezas → 20)
      var fBV=u.pzBV>0&&u.pzMin>0?Math.round(u.pzBV/u.pzMin*10000)/10000:1,exSis=ex,bajoBV=false;
      var tol=u.umin&&u.umin!=='PIEZA'?(Number(cfg.margenBV)||0)/100:0;  // la tolerancia solo aplica a lo que se mide; en piezas no
      if(cfg.exMinBV&&fBV>1&&ex>0&&ex<fBV*(1-tol)-1e-9){ex=0;bajoBV=true;}
      var b=Math.round((bo.get(k)||0)*1000)/1000;
      var rot=t?t.rot:'',motivo='';
      if(cfg.sinCompra){
        var fueraSC=false;
        if(noC.indexOf(k)>=0){fueraSC=true;motivo='en la lista «No cuentan aunque tengan entrada» (lleva propuesta)';ins.push(k);}
        else if(cfg.sinEntradaCedi&&H.entCedi){
          // Regla de Fernando (22-dic): una clave solo cuenta como faltante o riesgo de SANVER si alguna vez tuvo entrada al CEDI
          // (OC que no es entrega directa). Solo entregas directas, insumos de implementación o claves nuevas aún sin recibir = SIN COMPRA.
          if(!H.entCedi.has(k)&&forz.indexOf(k)<0){fueraSC=true;motivo=(H.ent&&H.ent.has(k))||(H.ed&&H.ed.has(k))?'solo entregas directas (sin entrada al CEDI)':(b>0?'OC al CEDI pedida, sin entrada todavía':'sin entrada al CEDI');
            if(cfg.insumosConPropuesta&&motivo==='sin entrada al CEDI'){motivo='sin entrada al CEDI (insumo o implementación: lleva propuesta)';ins.push(k);}}
        }else{
          var compro=(H.oc&&H.oc.has(k))||(H.ent&&H.ent.has(k))||(H.ed&&H.ed.has(k))||ex>0||b>0||(H.venta&&H.venta.has(k));
          if(!compro){fueraSC=true;motivo='sin OC, entrada, compra ED, existencia, BO ni venta';}}
        if(fueraSC){rot='SIN COMPRA';sc.push(k);}
        else if(cfg.rotTrasCompra==='nuevos'&&H.primera&&H.primera.get(k)){var d=(new Date(fecha+'T12:00:00')-new Date(H.primera.get(k)+'T12:00:00'))/864e5;if(d>=0&&d<(cfg.diasNuevos||90)){rot='NUEVOS';motivo='primera compra hace '+Math.round(d)+' días';}}
      }
      var comp=cfg.comprador==='tiempos'?((t&&t.comp)||(e&&e.comp)||''):((e&&e.comp)||(t&&t.comp)||'');
      filas.push({fecha:fecha,clave:k,nombre:u.desc,marca:u.marca,unidad:u.umin,abc:t?t.abc:'',ex:ex,grupo:u.grupo||(e&&e.grupo)||'',subgrupo:u.subgrupo||(e&&e.subgrupo)||'',subsub:u.subsub||(e&&e.subsub)||'',
        comprador:comp,rot:rot,exSis:exSis,fBV:fBV,ubv:u.ubv,bajoBV:bajoBV,te:t?t.te:null,obj:t?t.obj:null,bo:b,estC:u.estC,estV:u.estV,motivoRot:motivo,sinInd:exInd.has(k)});
    });
    filas.sort(function(a,b){return a.clave-b.clave;});
    if(D.tiempos&&D.tiempos.duplicadas&&D.tiempos.duplicadas.length)av.push('El archivo de tiempos trae claves repetidas: '+D.tiempos.duplicadas.slice(0,10).join(', '));
    var nBV=filas.filter(function(r){return r.bajoBV;}).length;if(nBV)av.push(nBV+' claves con existencia que no completa 1 unidad básica de venta: cuentan como 0 (faltante). Están en el Excel de diferencias, hoja «Detalle armado».');
    var sinComp=filas.filter(function(r){return!r.comprador;}).length;if(sinComp)av.push(sinComp+' claves sin comprador (no vienen en el RP06-09 ni en tiempos)');
    return{filas:filas,bo:bo,boInfo:boInfo,fuera:fuera,sinCompra:sc,insumos:ins,porFolio:porFolio,avisos:av,cfg:cfg};
  };

  // Hojas virtuales con el formato del Excel maestro, para que el cálculo diario las lea igual (P.detalle, P.ocLineas, P.ocEncabezados)
  C.HDET=['Fecha','Clave','Nombre','Marca','Unidad','Clasificación','Existencias','GRUPO','COMPRADOR','Clasificación por movimiento','Tiempo de entrega','Objetivo_Meses de inventario','Meses de inventario','Clasificacion_estatus de inventario','Clasificacion_Punto de reorden','Back Order'];
  C.aoaDetalle=function(A){return[C.HDET].concat(A.filas.map(function(r){return[r.fecha,r.clave,r.nombre,r.marca,r.unidad,r.abc,r.ex,r.grupo,r.comprador,r.rot,r.te,r.obj,'','','',r.bo];}));};
  C.aoaProductos=function(D,A){
    var E=D.rp0609?D.rp0609.claves:new Map(),R=D.rp0308.claves,ENC=D.rp0123?D.rp0123.ocs:new Map();
    var h=['FOLIO OC','FECHA OC','PROVEEDOR','CLAVE','DESCRIPCION','MARCA','UNIDAD','CONTENIDO','PZASXUNI','CANTIDAD PED','CANTIDAD PEND','BACKORDER','FECHA ENTREGA','ESTATUS COMPRA','COMPRADOR','Estado OC'];
    var suc=new Set((A.cfg.sucursales||[]).map(N));
    var out=[h];(D.rp0116?D.rp0116.lineas:[]).forEach(function(l){var e=ENC.get(l.folio);if(e&&suc.size&&!suc.has(e.suc))return;var u=R.get(l.clave),x=E.get(l.clave);
      out.push([l.folio,l.fecha,l.prov,l.clave,l.desc,l.marca,l.unidad,l.contenido,l.pz,l.ped,l.pend,l.backorder,l.entrega,u?u.estC:'',x?x.comp:'',C.estadoOC(e,A.porFolio.get(l.folio))]);});
    return out;
  };
  C.aoaOCs=function(D,A){
    // mismas columnas que la hoja RP01-23 del Excel maestro (las usan Estatus Back Orders y las alarmas de Mi Resumen)
    var h=['Folio','Sucursal','Fecha','Proveedor','Plazo Pago','Subtotal','Importe IVA','Importe','Flete x Cobrar','Transportista','Fecha Entrega','Acepta Parciales','Observaciones','Estatus','Back Order','Referencia Lista','Comprador Capturo','COMPRADOR','Estado OC'];
    var suc=new Set((A.cfg.sucursales||[]).map(N)),out=[h];
    (D.rp0123?[...D.rp0123.ocs.values()]:[]).forEach(function(e){if(suc.size&&!suc.has(e.suc))return;
      var L=A.porFolio.get(e.folio)||[],comp=e.comprador||'';
      if(!comp&&L.length&&D.rp0609){var x=D.rp0609.claves.get(L[0].clave);comp=x?x.comp:'';}
      out.push([e.folio,e.suc,e.fecha,e.prov,e.plazo,e.subtotal,e.iva,e.importe,e.flete,e.transp,e.entrega,e.parciales,e.obs,e.estatus,e.bo,e.ref,e.capturo,comp,C.estadoOC(e,L)]);});
    return out;
  };

  // ── Comparación contra lo que guardó producción ese día (tabla detalle_diario) ──
  C.CAMPOS=[
    ['exSis','Existencia (sistema)','existencias','n'],['bo','BO (de las OCs)','back_order','n'],['comprador','Comprador','comprador','t'],['grupo','Grupo','grupo','t'],
    ['rot','Rotación','rotacion','t'],['te','Tiempo de entrega','t_entrega','n'],['obj','Meses objetivo','obj_meses','n'],['abc','ABC','clasificacion','t'],['unidad','Unidad','unidad','t']];
  C.comparar=function(filas,prod){
    var A=new Map(filas.map(function(r){return[r.clave,r];})),B=new Map();
    (prod||[]).forEach(function(r){var k=P.clave(r.clave);if(k!=null&&!B.has(k))B.set(k,r);});
    var soloNueva=[],soloProd=[],ambos=0,dif={},det={};
    C.CAMPOS.forEach(function(c){dif[c[0]]=0;det[c[0]]=[];});
    A.forEach(function(a,k){var b=B.get(k);if(!b){soloNueva.push(k);return;}ambos++;
      C.CAMPOS.forEach(function(c){var x=a[c[0]],y=b[c[2]],ig;
        if(c[3]==='n'){var nx=Number(x)||0,ny=P.num(y)||0;ig=Math.abs(nx-ny)<0.01;}else ig=N(x)===N(y);
        if(!ig){dif[c[0]]++;det[c[0]].push({clave:k,nueva:x,prod:y,nombre:a.nombre,comprador:a.comprador});}});});
    B.forEach(function(b,k){if(!A.has(k))soloProd.push(k);});
    var res={nueva:A.size,prod:B.size,ambos:ambos,soloNueva:soloNueva,soloProd:soloProd,campos:{}};
    C.CAMPOS.forEach(function(c){res.campos[c[0]]={nombre:c[1],iguales:ambos-dif[c[0]],distintas:dif[c[0]],det:det[c[0]]};});
    return res;
  };
  // Cálculo del portal con la carga nueva contra la foto de producción del mismo día (estatus y sugerencia)
  C.compararCalculo=function(res,foto){
    var F=new Map((foto||[]).map(function(r){return[Number(r.c),r];})),o={ambos:0,est:0,sug:0,dem:0,matriz:{},det:[]};
    (res||[]).forEach(function(r){var f=F.get(Number(r.c));if(!f)return;o.ambos++;
      var e1=r.est||'',e2=f.est||'';if(e1===e2)o.est++;var key=e2+' → '+e1;o.matriz[key]=(o.matriz[key]||0)+1;
      var s1=Number(r.s)||0,s2=Number(f.s)||0;if(Math.abs(s1-s2)<0.5)o.sug++;
      var d1=Number(r.D)||0,d2=Number(f.D)||0;if(Math.abs(d1-d2)<0.01)o.dem++;
      if(e1!==e2||Math.abs(s1-s2)>=0.5)o.det.push({clave:r.c,comprador:r.comp,estProd:e2,estNueva:e1,sugProd:s2,sugNueva:s1,demProd:d2,demNueva:d1,exProd:f.ex,exNueva:r.ex,boProd:f.bo,boNueva:r.bo});});
    return o;
  };
})(typeof window!=='undefined'?window:globalThis);
