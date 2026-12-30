// Portal de Compras V2 · pantalla «Carga del día» de Admin (usa carga_dia.js). El mismo archivo corre en los dos portales:
// · Prueba (con pruebas_guard.js): lee los reportes, arma el día, calcula sin guardar en producción y compara contra el Excel maestro;
//   publica para las páginas de prueba en lab_carga_archivo.
// · Producción: «Ensayo» hace lo mismo sin guardar; «Guardar el día» escribe en las tablas del portal (lo que antes hacía el Excel maestro).
(function(){
  'use strict';
  var C=window.CDIA;
  var CD=window.CD={D:{},arch:{},guard:{},cfg:C.cfg(null),cfgGuardada:C.cfg(null),tablas:true,res:null,vta:{},vtaUlt:{}};
  var $=function(id){return document.getElementById(id);};
  var F=function(n){return Number(n||0).toLocaleString('es-MX');};
  var E=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var hoy=function(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  var quien=function(){return CD.autorizo||'';};
  // PRODUCCION: portal real (sin pruebas_guard.js). «Guardar el día» escribe en las tablas del portal como lo hacía el Excel maestro.
  var PRODUCCION=!window.PRUEBAS;CD.raw={};
  var DIARIOS=['rp0308','rp0123','rp0116','rp0124','rp0107'],PERIOD=['tiempos','rp0609'];
  // Reportes periódicos que en este ambiente se siguen tomando de lo cargado en producción
  var PROD=[
    {rep:'Plantilla de ventas mensuales (VENTAS_SANVER, VENTAS_MF, VENTAS_MAYOREO, VENTAS_MF_SUCURSALES, BASE DE NEGOCIO, CONVERSIONES)',frec:'al cierre de cada mes',cubre:'Venta de cada mes cerrado por clave: base de la demanda, red de tiendas, familias de temporada y conversiones. El mes en curso se actualiza con las ventas acumuladas diarias',donde:'Abajo: «Ventas mensuales»',q:function(){return sb.from('plan_ventas').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'EXISTENCIAS_AL_… (Mas Ferre)',donde:'Abajo: «Existencias MF»',frec:'cada tercer día',cubre:'Existencia de tiendas por clave y por sucursal',q:function(){return sb.from('plan_inventario_mf').select('fecha_corte').limit(1);},k:'fecha_corte'},
    {rep:'BASE DE NEGOCIO (número base de Mas Ferre)',donde:'Abajo: «Número base de Mas Ferre»',frec:'semanal',cubre:'Número base de cada clave en tiendas',q:function(){return sb.from('plan_mf_base').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'Base producción',donde:'Se arrastra arriba (archivo con la hoja «Base produccion»)',frec:'cuando cambie (cada 1 o 2 meses)',cubre:'Insumos de cada producto que fabrica SANVER',q:function(){return sb.from('plan_config').select('actualizado_en').eq('id','base_produccion').limit(1);},k:'actualizado_en'},
    {rep:'Informacion_de_empaques (INNER / MASTER)',donde:'Abajo: «Empaques INNER / MASTER»',frec:'cuando cambie',cubre:'Empaques para redondear la propuesta',q:function(){return sb.from('plan_empaques').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'Claves sustituidas',donde:'Abajo: «Claves sustituidas»',frec:'cuando cambie la lista',cubre:'Clave vigente que suma la venta de sus claves anteriores',q:function(){return sb.from('plan_sustituciones').select('cargado_en').order('cargado_en',{ascending:false}).limit(1);},k:'cargado_en'},
    {rep:'RP01-07 Compras por ID · histórico (desde 2023)',donde:'Se arrastra arriba una sola vez; después lo mantiene al día el RP01-07 diario',frec:'una vez',cubre:'Qué claves han tenido entrada al CEDI: sin ninguna (solo entregas directas, insumos de implementación, claves nuevas aún sin recibir) no cuentan como faltante, riesgo ni en el bono',q:function(){return sb.from('lab_carga_archivo').select('cargado_en,filas').eq('tipo','entradas_cedi').limit(1);},k:'cargado_en'},
    {rep:'Plantilla de venta diaria SANVER (mayoreo y distribución)',frec:'mensual',cubre:'Picos de venta y ritmo diario del pronóstico del laboratorio (el cálculo diario del portal no la usa)',q:function(){return sb.from('lab_venta_dia_mes').select('cargado_en').order('cargado_en',{ascending:false}).limit(1);},k:'cargado_en',donde:'Arrástrala a la zona de Cargas diarias (una fila por clave y una columna por día)'}
  ];

  // ── Pantalla ──
  var VEMP=[['SANVER','RP02-24 Ventas Netas por Artículo · SANVER','Venta del mes en curso (día 1 a ayer) de SANVER total; la venta de ayer sale por diferencia'],
    ['MAYOREO','RP02-24 Ventas Netas por Artículo · Mayoreo','Lo mismo, filtrado a mayoreo (para la regla de llenado de tiendas)'],
    ['MF','Venta acumulada Mas Ferre (plantilla)','Venta del mes en curso por sucursal y clave de las tiendas']];
  function filaVenta(e){var v=CD.vta[e[0]],u=CD.vtaUlt[e[0]];
    var arch=v?E(v.nombre)+'<br><span class="d">'+F(v.d.n)+' claves · acumulado '+F(Math.round(v.d.total))+'</span>':'<span class="d">falta'+(u?' · último corte guardado: '+E(u):'')+'</span>';
    var corte=v?'<br><span class="d">Corte (último día incluido) </span><input type="date" value="'+E(v.corte||'')+'" onchange="cdCorte(\''+e[0]+'\',this.value)" style="padding:3px 5px;border:1px solid #c9d4f0;border-radius:6px;font-size:12px">'+(e[0]!=='MF'?' <a href="#" onclick="cdCambiarEmp(\''+e[0]+'\');return false" class="d">es de '+(e[0]==='SANVER'?'Mayoreo':'SANVER')+'</a>':''):'';
    return'<tr><td><b>'+E(e[1])+'</b></td><td class="txt">'+E(e[2])+'</td><td class="txt">'+arch+corte+'</td><td>'+(v?'<span class="ok">✓ listo</span>':'<span class="d">opcional</span>')+'</td></tr>';}
  window.cdCorte=function(e,v){if(CD.vta[e])CD.vta[e].corte=v;};
  window.cdCambiarEmp=function(e){var o=e==='SANVER'?'MAYOREO':'SANVER',a=CD.vta[e],b=CD.vta[o];CD.vta[o]=a;if(b)CD.vta[e]=b;else delete CD.vta[e];pintarDiarias();};
  window.cdPlantillaMF=function(){var wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['FECHA CORTE','SUCURSAL','CLAVE','UNIDAD BVENTA','VENTA ACUMULADA'],['2026-12-02','AHUATENO',165,'EMPAQUE',4]]),'VENTA_MF_ACUMULADA');
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Venta acumulada Mas Ferre · se sube todos los días en Admin → Cargas diarias'],[''],['FECHA CORTE: último día incluido (ayer). La venta va del día 1 del mes a ayer, sin el día de hoy.'],['SUCURSAL, CLAVE y UNIDAD BVENTA: igual que la hoja VENTAS_MF_SUCURSALES de la plantilla mensual.'],['VENTA ACUMULADA: venta neta del día 1 del mes a la fecha del corte, en la unidad de venta de la tienda.'],['Una fila por sucursal y clave; solo las que tienen venta. El primer día del mes se sube el acumulado del mes que cerró (FECHA CORTE = último día de ese mes).']]),'INSTRUCCIONES');
    XLSX.writeFile(wb,'Venta_acumulada_MasFerre.xlsx');};
  function pintarDiarias(){
    $('cd-dia').innerHTML=DIARIOS.map(function(id){var t=C.tipo(id),a=CD.arch[id];
      return'<tr><td><b>'+E(t.reporte)+'</b></td><td class="txt">'+E(t.cubre)+'</td><td class="txt">'+(a?E(a.nombre)+'<br><span class="d">'+F(a.n)+' filas'+(a.fecha?' · consulta '+a.fecha:'')+'</span>':'<span class="d">falta</span>')+'</td><td>'+(a?'<span class="ok">✓ listo</span>':id==='rp0107'||id==='rp0124'?'<span class="d">'+(id==='rp0124'&&CD.guard.rp0124?'guardados '+F(CD.guard.rp0124.filas)+' folios':'opcional')+'</span>':'<span class="no">pendiente</span>')+'</td></tr>';}).join('')+VEMP.map(filaVenta).join('');
  }
  function pintarPeriodicas(){
    var h=PERIOD.map(function(id){var t=C.tipo(id),a=CD.arch[id],g=CD.guard[id];
      var est=a?'<span class="ok">✓ cargado ahora</span>'+(g&&g.guardado?' · guardado':''):g?'<span class="ok">✓ guardado</span> <span class="d">'+E(g.nombre||'')+' · '+String(g.cargado_en||'').slice(0,10)+(g.cargado_por?' · '+E(g.cargado_por):'')+' · '+F(g.filas)+' claves</span>':'<span class="no">falta</span>';
      return'<tr><td><b>'+E(t.reporte)+'</b></td><td>'+E(t.frec)+'</td><td class="txt">'+E(t.cubre)+'</td><td class="txt">'+est+'</td></tr>';}).join('');
    h+=PROD.map(function(p,i){return'<tr class="prod"><td><b>'+E(p.rep)+'</b></td><td>'+E(p.frec)+'</td><td class="txt">'+E(p.cubre)+'</td><td class="txt"><span class="d" id="cd-p'+i+'">…</span></td></tr>';}).join('');
    $('cd-per').innerHTML=h;
    PROD.forEach(function(p,i){p.q().then(function(r){var v=r.data&&r.data[0]&&r.data[0][p.k];var w=p.donde?p.donde+' · ':'';if(p.rep==='Base producción'&&CD.guard.base_prod){$('cd-p'+i).textContent=w+'cargada en la prueba el '+String(CD.guard.base_prod.cargado_en||'').slice(0,10)+' ('+F(CD.guard.base_prod.filas)+' renglones)';return;}$('cd-p'+i).textContent=w+(v?'última carga en producción del '+String(v).slice(0,10):'sin fecha de carga');}).catch(function(){$('cd-p'+i).textContent=p.donde||'Se usa la carga de producción';});});
  }
  // Variables
  var V=[
    ['estatus','lista','Estatus de compra que entran al cálculo (RP03-08)','Separados por coma. Hoy el Excel maestro usa L+, LS, PRUEBA e INSUMO PRODUCCION.'],
    ['soloTiempos','si','Solo claves que vienen en el archivo de tiempos','Una clave dada de alta que todavía no tiene tiempo de entrega ni objetivo no entra.'],
    ['exMin1','si','Existencia negativa o menor a 1 = 0',''],
    ['exMinBV','si','Existencia menor a 1 unidad básica de venta = 0 (faltante)','Para claves que se venden por bolsa, paquete, rollo, caja… (RP03-08: piezas por unidad básica de venta mayor que por unidad mínima). Si lo que hay no completa 1 unidad de venta, no se puede vender: cuenta como 0 aunque en mínima haya más de 1.'],
    ['margenBV','num','Tolerancia (%) para claves que se miden','Solo cuando la unidad mínima no es PIEZA (metro, kilo, metro2…). Con 3%, 249.9 m de un rollo de 250 m cuentan como 1 rollo. En piezas no hay tolerancia.'],
    ['exEntero','si','Existencia redondeada al entero','Como el Detalle: los .5 se redondean al número par (120.5 → 120, 121.5 → 122). Sin esta opción se quedan los decimales.'],
    ['sucursales','lista','Sucursales de las OCs que cuentan (RP01-23)','El RP01-23 trae también REFACCIONES SANVER y PROVEEDORA DE OFICINAS.'],
    ['provFueraBO','lista','Proveedores cuyas OCs no cuentan en el BO','Por ejemplo OTROS INGRESOS (sobrantes). Vacío = cuentan todos, como hoy.'],
    ['edEnBO','si','Las OCs de entrega directa cuentan en el BO','Como hoy en el Detalle. El cálculo diario ya descuenta del BO del CEDI lo que va directo a tiendas.'],
    ['sinCompra','si','SIN COMPRA lo calcula el portal','Una clave es SIN COMPRA si no tiene OC, entrada, compra de entrega directa, existencia, BO ni venta SANVER en 12 meses. Sin esta opción se toma la rotación del archivo de tiempos.'],
    ['rotTrasCompra','opc','Rotación de una clave que ya tuvo su primera compra','',[['tiempos','La del archivo de tiempos'],['nuevos','NUEVOS durante los primeros días']]],
    ['diasNuevos','num','Días como NUEVOS después de la primera compra','Solo si arriba eliges NUEVOS.'],
    ['sinEntradaCedi','si','Sin entrada al CEDI = SIN COMPRA (fuera de faltantes, riesgo y bono)','Con el RP01-07 histórico: una clave que nunca ha tenido entrada al CEDI (solo entregas directas, insumos de implementación o claves nuevas que no han llegado) no cuenta hasta su primera entrada.'],
    ['insumosConPropuesta','si','Insumos sin entrada al CEDI llevan propuesta','Las claves sin ninguna entrada ni OC al CEDI (insumos de producción, implementaciones) quedan fuera de faltantes, riesgo y bono, pero sí llevan propuesta de compra. Las de solo entrega directa y las de OC pedida sin recibir no llevan propuesta.'],
    ['ventaReal','si','Demanda con la venta real (mayoreo + Mas Ferre)','Encendida: la demanda de las claves que manejan las tiendas es la venta de mayoreo + la venta de Mas Ferre (en unidad mínima) − entregas directas, y a la propuesta se suma lo que les falta a las tiendas para su número base. Las claves LS, las de producción y las que no tienen tiendas siguen con la venta SANVER. Apagada: como hasta ahora.'],
    ['noCuentanConEntrada','lista','Claves que NO cuentan aunque tengan entrada al CEDI','Quedan fuera de faltantes, riesgo y bono (como insumos) pero sí llevan propuesta de compra. Por ejemplo, componentes YY* de producción.'],
    ['cuentanSinEntrada','lista','Claves que sí cuentan aunque no tengan entrada al CEDI','Por ejemplo, claves que se compraron antes de 2023 y siguen vendiéndose de su existencia.'],
    ['edFuente','opc','De dónde salen las entregas directas del mes','RP01-07: las entradas del día con la observación de su OC (RP01-23). Compras_por_ID: el archivo mensual armado, como antes.',[['rp0107','RP01-07 + observación del RP01-23'],['compras','Compras_por_ID (mensual)']]],
    ['edNoFrases','lista','Frases de la observación que NO son entrega directa','Se quitan de la observación de la OC antes de buscar sucursales o lugares. Ej.: «PINTURAS VINILICAS» (descuento en especie, no la sucursal Pinturas), «ROXANA MARTINEZ» (persona, no la sucursal Martínez).'],
    ['edOcSi','lista','OCs que SÍ son entrega directa','Folios de OC que cuentan como entrega directa aunque en producción estén marcados CEDI o la observación no lo diga.'],
    ['edOcCedi','lista','OCs que son CEDI (no entrega directa)','Folios de OC que no cuentan como entrega directa aunque la observación mencione una sucursal.'],
    ['entradasFuera','lista','Estatus de entrada que no cuentan (RP01-24)','Una entrada con este estatus no cuenta como compra (SIN COMPRA), ni en el OTIF ni en costos. Hoy: CANCELADO.'],
    ['comprador','opc','De dónde sale el comprador','',[['rp0609','RP06-09 (comprador asignado)'],['tiempos','Archivo de tiempos']]]
  ];
  function pintarVars(){
    var c=CD.cfg;
    $('cd-vars').innerHTML=V.map(function(v){var k=v[0],x=c[k],ctl;
      if(v[1]==='si')ctl='<select id="cdv-'+k+'"><option value="1"'+(x?' selected':'')+'>Sí</option><option value="0"'+(!x?' selected':'')+'>No</option></select>';
      else if(v[1]==='lista')ctl='<input type="text" id="cdv-'+k+'" value="'+E((x||[]).join(', '))+'" style="width:100%">';
      else if(v[1]==='num')ctl='<input type="number" id="cdv-'+k+'" value="'+E(x)+'" style="width:90px">';
      else ctl='<select id="cdv-'+k+'">'+v[4].map(function(o){return'<option value="'+o[0]+'"'+(x===o[0]?' selected':'')+'>'+E(o[1])+'</option>';}).join('')+'</select>';
      return'<div class="cdv"><label for="cdv-'+k+'"><b>'+E(v[2])+'</b>'+(v[3]?'<span class="d">'+E(v[3])+'</span>':'')+'</label><div>'+ctl+'</div></div>';}).join('');
    pintarExcl();if($('cd-vquien'))$('cd-vquien').textContent=CD.cfgPor&&CD.cfgPor.por?'Últimas guardadas por '+CD.cfgPor.por+' el '+String(CD.cfgPor.en||'').slice(0,10)+'.':'Todavía no se han guardado: se usan las del Excel maestro.';
  }
  function leerVars(){
    var c=C.cfg(CD.cfg);
    V.forEach(function(v){var el=$('cdv-'+v[0]);if(!el)return;
      if(v[1]==='si')c[v[0]]=el.value==='1';
      else if(v[1]==='lista')c[v[0]]=el.value.split(/[,;\n]/).map(function(s){return s.trim();}).filter(Boolean);
      else if(v[1]==='num')c[v[0]]=Math.max(0,Number(el.value)||0);
      else c[v[0]]=el.value;});
    return c;
  }
  var TIPOS_X={clave:'Clave fuera de la carga',oc:'OC fuera del BO (folio)',indicadores:'Clave fuera de indicadores y bono'};
  // Claves restringidas que hoy se capturan en Inicio → Panel de administración (producción). Duran 30 días desde que se autorizan.
  function pintarRestrProd(){var el=$('cd-restr');if(!el)return;var L=CD.restrProd||[];
    el.innerHTML=L.length?'<p class="d" style="margin-top:10px"><b>Claves restringidas guardadas en producción</b> ('+L.length+'): cuentan igual que «Clave fuera de indicadores y bono» durante 30 días desde que se autorizaron. '+(PRODUCCION?'Las que agregues arriba como «Clave fuera de indicadores y bono» también quedan aquí.':'Al pasar a producción esta lista y la de arriba serán una sola.')+'</p><div class="scroll" style="max-height:220px"><table><thead><tr><th>Clave</th><th>Comprador</th><th>Motivo</th><th>Autorizó</th><th>Desde</th><th>Hasta</th></tr></thead><tbody>'+L.map(function(x){return'<tr><td>'+E(x.clave)+'</td><td class="txt">'+E(x.comprador||'')+'</td><td class="txt">'+E(x.motivo||'')+'</td><td class="txt">'+E(x.autorizo||'')+'</td><td>'+E(x.desde||'—')+'</td><td>'+E(x.hasta||'—')+'</td></tr>';}).join('')+'</tbody></table></div>':'';}
  window.cdPlantillaExcl=function(){var wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['TIPO','CLAVE O FOLIO','MOTIVO','DESDE','HASTA'],['INDICADORES',60017,'Clave de crossdocking','2026-12-08','2027-01-07'],['OC',116103,'OC duplicada, se cancela en el sistema','',''],['CLAVE',61442,'Insumo no resurtible mal clasificado','','']]),'EXCLUSIONES');
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Exclusiones · Admin → Variables y reglas → Exclusiones puntuales → Cargar plantilla'],[''],['TIPO: INDICADORES = clave fuera de indicadores y bono (lo que antes eran las claves restringidas) · OC = folio de OC fuera del BO · CLAVE = clave fuera de la carga'],['CLAVE O FOLIO: solo números.'],['MOTIVO: obligatorio.'],['DESDE y HASTA: opcionales (AAAA-MM-DD). Al vencer HASTA la exclusión deja de aplicar sola.'],['Los renglones de ejemplo se borran. Lo cargado queda «sin guardar» hasta presionar «Guardar variables (PIN)».']]),'INSTRUCCIONES');
    XLSX.writeFile(wb,'Plantilla_exclusiones.xlsx');};
  window.cdCargarExcl=async function(inp){var f=inp.files&&inp.files[0];if(!f)return;
    try{var wb=XLSX.read(new Uint8Array(await f.arrayBuffer()),{type:'array'}),aoa=null,h=null;
      for(var i=0;i<wb.SheetNames.length&&!h;i++){aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]],{header:1,raw:true,defval:''});h=C.encabezado(aoa,['TIPO','CLAVE O FOLIO','MOTIVO']);}
      if(!h)throw new Error('No encontré las columnas TIPO, CLAVE O FOLIO y MOTIVO (usa la plantilla).');
      var iT=h.cols.indexOf('TIPO'),iV=h.cols.indexOf('CLAVE O FOLIO'),iM=h.cols.indexOf('MOTIVO'),iD=h.cols.indexOf('DESDE'),iH=h.cols.indexOf('HASTA'),ok=0,mal=[];
      for(var r=h.fila+1;r<aoa.length;r++){var x=aoa[r]||[],t=P.norm(x[iT]),v=P.clave(x[iV]),m=String(x[iM]||'').trim();if(!t&&v==null)continue;
        var tipo=/INDICADOR|BONO|RESTRING/.test(t)?'indicadores':/^OC|FOLIO|BO$/.test(t)?'oc':/CLAVE|CARGA/.test(t)?'clave':null;
        if(!tipo||v==null||!m){mal.push(r+1);continue;}
        CD.cfg.exclusiones=(CD.cfg.exclusiones||[]).concat([{tipo:tipo,valor:v,motivo:m,desde:iD>=0?P.fecha(x[iD]):null,hasta:iH>=0?P.fecha(x[iH]):null,por:null,en:new Date().toISOString(),nueva:true}]);ok++;}
      pintarExcl();$('cd-vmsg').textContent='✓ '+ok+' exclusiones agregadas de la plantilla'+(mal.length?' · renglones con datos incompletos (no se agregaron): '+mal.slice(0,15).join(', '):'')+'. Falta «Guardar variables (PIN)».';}
    catch(e){alert('No se pudo leer la plantilla: '+(e.message||e));}
    inp.value='';};
  function pintarExcl(){
    pintarRestrProd();
    var L=CD.cfg.exclusiones||[],f=hoy();
    $('cd-excl').innerHTML=L.length?'<table><thead><tr><th>Qué</th><th>Clave / folio</th><th>Motivo</th><th>Desde</th><th>Hasta</th><th>Quién</th><th></th></tr></thead><tbody>'+L.map(function(x,i){
      var vig=(!x.desde||x.desde<=f)&&(!x.hasta||x.hasta>=f);
      return'<tr'+(vig?'':' style="opacity:.5"')+'><td class="txt">'+E(TIPOS_X[x.tipo]||x.tipo)+'</td><td>'+E(x.valor)+'</td><td class="txt">'+E(x.motivo)+'</td><td>'+E(x.desde||'—')+'</td><td>'+E(x.hasta||'—')+(vig?'':' (vencida)')+'</td><td class="txt">'+(x.nueva?'<i>sin guardar</i>':E(x.por||''))+'</td><td><button class="sec" onclick="cdQuitarExcl('+i+')">Quitar</button></td></tr>';}).join('')+'</tbody></table>':'<p class="d">Sin exclusiones.</p>';
  }
  window.cdAgregarExcl=function(){
    var t=$('cdx-tipo').value,v=$('cdx-valor').value.trim(),m=$('cdx-motivo').value.trim();
    if(!v||!/^\d+$/.test(v)){alert('Escribe la clave o el folio (solo números).');return;}
    if(!m){alert('El motivo es obligatorio.');return;}
    CD.cfg.exclusiones=(CD.cfg.exclusiones||[]).concat([{tipo:t,valor:Number(v),motivo:m,desde:$('cdx-desde').value||null,hasta:$('cdx-hasta').value||null,por:null,en:new Date().toISOString(),nueva:true}]);
    $('cdx-valor').value='';$('cdx-motivo').value='';pintarExcl();$('cd-vmsg').textContent='Exclusión agregada. Falta «Guardar variables (PIN)» para que quede guardada y se aplique.';
  };
  window.cdQuitarExcl=function(i){if(!confirm('¿Quitar esta exclusión?'))return;CD.cfg.exclusiones.splice(i,1);pintarExcl();$('cd-vmsg').textContent='Exclusión quitada. Falta «Guardar variables (PIN)» para que quede guardado.';};
  // Guardar variables: solo con el PIN del Jefe de Compras o del Gerente (usuarios del portal de Comparativos)
  window.cdGuardarVars=async function(){
    var us=[];try{var r=await sbc().from('cmp_usuarios').select('id,nombre,rol,puesto,activo').order('nombre');us=(r.data||[]).filter(function(u){return u.activo!==false&&/JEFE|GERENTE/i.test(u.puesto||'')&&!/COSTO/i.test(u.puesto||'');});}catch(e){}
    if(!us.length){$('cd-vmsg').textContent='⚠️ No encontré usuarios Jefe de Compras o Gerente con PIN; no se guardó.';return;}
    $('cd-pin-u').innerHTML='<option value="">— Quién autoriza —</option>'+us.map(function(u){return'<option value="'+u.id+'" data-n="'+E(u.nombre)+'">'+E(u.nombre)+(u.puesto?' · '+E(u.puesto):'')+'</option>';}).join('');
    var c=leerVars(),cambios=V.filter(function(v){return JSON.stringify(c[v[0]])!==JSON.stringify(CD.cfgGuardada[v[0]]);}).map(function(v){return v[2];});
    var nx=(CD.cfg.exclusiones||[]).length-(CD.cfgGuardada.exclusiones||[]).length;
    $('cd-pin-txt').textContent=(cambios.length?'Cambia: '+cambios.join(' · ')+'. ':'')+(JSON.stringify(CD.cfg.exclusiones||[])!==JSON.stringify(CD.cfgGuardada.exclusiones||[])?'Exclusiones: '+(CD.cfg.exclusiones||[]).length+' ('+(nx>=0?'+':'')+nx+'). ':'')+(cambios.length||nx?'':'Sin cambios contra lo guardado. ')+'Solo el Jefe de Compras o el Gerente.';
    $('cd-pin-p').value='';$('cd-pin-err').textContent='';$('cd-pinbg').style.display='flex';$('cd-pin-u').focus();
  };
  window.cdPinCerrar=function(){$('cd-pinbg').style.display='none';};
  window.cdPinOk=async function(){
    var uid=Number($('cd-pin-u').value),pin=$('cd-pin-p').value,o=$('cd-pin-u').selectedOptions[0];
    if(!uid){$('cd-pin-err').textContent='Elige quién autoriza.';return;}if(!pin){$('cd-pin-err').textContent='Escribe el PIN.';return;}
    $('cd-pin-btn').disabled=true;
    try{
      var v=await sbc().rpc('cmp_verificar_pin',{p_usuario_id:uid,p_pin:pin});if(v.error)throw v.error;if(!v.data){$('cd-pin-err').textContent='PIN incorrecto.';return;}
      var nom=o.dataset.n,ahora=new Date().toISOString(),c=leerVars();
      var nuevasInd=(CD.cfg.exclusiones||[]).filter(function(x){return x.nueva&&x.tipo==='indicadores';});
      c.exclusiones=(CD.cfg.exclusiones||[]).map(function(x){var y=Object.assign({},x);if(y.nueva){y.por=nom;y.en=ahora;delete y.nueva;}return y;});
      var r=await sb.from('lab_carga_config').upsert({id:'cargas',valor:c,actualizado_por:nom,actualizado_en:ahora},{onConflict:'id'});
      if(r.error)throw new Error(r.error.message+' (¿ya corriste lab_tablas_07.sql?)');
      try{await sb.from('lab_bitacora').insert({usuario:nom,accion:'CARGA_VARIABLES',detalle:{antes:CD.cfgGuardada,despues:c}});}catch(e){}
      // Producción: «Clave fuera de indicadores y bono» también queda como clave restringida (la usan Mi Resumen, el bono y las alarmas)
      var sinComp=[];if(PRODUCCION&&nuevasInd.length){for(var i=0;i<nuevasInd.length;i++){var x=nuevasInd[i],k=Number(x.valor),e=CD.D.rp0609&&CD.D.rp0609.claves.get(k),t=CD.D.tiempos&&CD.D.tiempos.claves.get(k),comp=(e&&e.comp)||(t&&t.comp)||'';
        if(!comp){sinComp.push(k);continue;}
        var rr=await sb.from('claves_restringidas').upsert({clave:String(k),comprador:comp,motivo:x.motivo,autorizo:nom,activa:true,autorizado_en:x.desde?x.desde+'T12:00:00':ahora},{onConflict:'clave,comprador'});if(rr.error)sinComp.push(k+' ('+rr.error.message+')');}}
      CD.cfg=C.cfg(c);CD.cfgGuardada=C.cfg(c);CD.autorizo=nom;CD.cfgPor={por:nom,en:ahora};
      cdPinCerrar();pintarVars();$('cd-vmsg').textContent='✓ Variables guardadas, autorizó '+nom+'.'+(sinComp.length?' ⚠️ No quedaron como clave restringida (sin comprador en RP06-09 ni tiempos): '+sinComp.join(', ')+'.':'');
    }catch(e){$('cd-pin-err').textContent='No se pudo: '+(e.message||e);}
    finally{$('cd-pin-btn').disabled=false;}
  };
  window.cdVarsDefecto=function(){if(!confirm('¿Regresar las variables a como trabaja hoy el Excel maestro? Las exclusiones se conservan.'))return;var x=CD.cfg.exclusiones;CD.cfg=C.cfg(null);CD.cfg.exclusiones=x;pintarVars();$('cd-vmsg').textContent='Variables como el Excel maestro. Falta «Guardar variables (PIN)».';};

  // ── Leer archivos ──
  async function hojas(file){
    var buf=await file.arrayBuffer(),wb;
    if(/\.csv$/i.test(file.name)){
      var t=new TextDecoder('utf-8').decode(buf);if(/Ã[\x80-\xBF]|�/.test(t.slice(0,20000)))t=new TextDecoder('windows-1252').decode(buf);
      wb=XLSX.read(t.replace(/^﻿/,''),{type:'string',raw:true});
    }else wb=XLSX.read(new Uint8Array(buf),{type:'array'});
    return wb.SheetNames.map(function(n){return{nombre:n,aoa:XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''})};});
  }
  window.cdArchivos=async function(lista){
    var log=L('cd');log.clear();var files=[].slice.call(lista||[]);if(!files.length)return;
    for(var i=0;i<files.length;i++){var f=files[i];log.msg('📖 '+f.name+' ('+(f.size/1048576).toFixed(1)+' MB)…');await pausa();
      try{var hs=await hojas(f),n=0;
        // OTIF por proveedor (plan_otif.js): el RP01-23 y el RP01-24 también alimentan su base (todo el año; cualquier formato del sistema)
        var otifOk=false;try{if(window.OTIF)otifOk=await OTIF.actualizar(sb,hs.map(function(x){return x.aoa;}),log);}catch(e){log.msg('   ⚠️ OTIF por proveedor: no se actualizó ('+(e.message||e)+').','w');}
        for(var j=0;j<hs.length;j++){var r=C.reconocer(hs[j].aoa);if(!r)continue;n++;
          var d=C.leer[r.id](hs[j].aoa,r.h),t=C.tipo(r.id);
          if(r.id==='rp0224'||r.id==='mfacum'){var fc=C.fechaConsulta(hs[j].aoa,r.h.fila),emp;
            if(r.id==='mfacum')emp='MF';else emp=/MAYOR/i.test(f.name)?'MAYOREO':/SANVER/i.test(f.name)?'SANVER':(CD.vta.SANVER&&!CD.vta.MAYOREO?'MAYOREO':'SANVER');
            CD.vta[emp]={nombre:f.name,d:d,consulta:fc,corte:r.id==='mfacum'?d.corte:C.corteDeConsulta(fc)};
            log.msg('   ✓ '+(r.id==='mfacum'?t.reporte:t.reporte+' · '+(emp==='MAYOREO'?'Mayoreo':'SANVER'))+': '+F(d.n)+' claves · acumulado '+F(Math.round(d.total))+(CD.vta[emp].corte?' · corte al '+CD.vta[emp].corte:' · ⚠️ sin fecha de corte: escríbela en la tabla'));
            if(r.id==='rp0224'&&!/MAYOR|SANVER/i.test(f.name))log.msg('   ℹ️ Lo tomé como '+(emp==='MAYOREO'?'Mayoreo':'SANVER')+' (el reporte no dice cuál es). Si es al revés, usa «es de …» en la tabla. Tip: pon MAYOREO o SANVER en el nombre del archivo.','w');
            if(d.variasFechas)log.msg('   ⚠️ El archivo trae varias fechas de corte ('+d.variasFechas.join(', ')+'): se toma la última.','w');
            continue;}
          if(r.id==='rp0107'&&d.desde&&d.hasta&&(new Date(d.hasta)-new Date(d.desde))/864e5>120){
            log.msg('   ✓ RP01-07 histórico: '+F(d.n)+' líneas del '+d.desde+' al '+d.hasta+'. Se usa para saber qué claves han tenido entrada al CEDI (no como reporte del día).');
            await cargarHistEntradas(d,f.name,log);n++;continue;}
          if(r.id==='rp0308'||r.id==='rp0107')CD.raw[r.id]=hs[j].aoa;
          if(r.id!=='rp0124')CD.D[r.id]=d;CD.arch[r.id]={nombre:f.name+(hs.length>1?' · hoja '+hs[j].nombre:''),n:d.n,fecha:C.fechaConsulta(hs[j].aoa,r.h.fila)};
          log.msg('   ✓ '+t.reporte+': '+F(d.n)+(r.id==='rp0116'||r.id==='rp0107'?' líneas':r.id==='rp0123'?' OCs':r.id==='rp0124'?' folios de entrada':' claves')+(CD.arch[r.id].fecha?' · consulta del '+CD.arch[r.id].fecha:''));
          if(r.id==='rp0124'){log.msg('   Periodo del '+(d.desde||'?')+' al '+(d.hasta||'?')+' · '+Object.keys(d.estatus).map(function(e){return e+' '+F(d.estatus[e]);}).join(' · ')+' folios');
            CD.D.rp0124=C.fusionarEntradas(CD.D.rp0124,d);await guardarPeriodico('rp0124',CD.D.rp0124,f.name,d.hasta,log);}
          if(PERIOD.indexOf(r.id)>=0)await guardarPeriodico(r.id,d,f.name,CD.arch[r.id].fecha,log);
          // Claves que no se consideran en ninguna parte del portal (estatus de compra del RP06-09: insumos, regalos, SW, sobrepedido, descontinuadas…)
          if(r.id==='rp0609'&&d.claves){try{var cf=[];d.claves.forEach(function(x){if(P.estFuera(x.estC))cf.push(x.clave);});cf.sort(function(a,b){return a-b;});
            var rc=await sb.from('plan_config').upsert({id:'claves_fuera',valor:{estatus:P.R.EST_FUERA,claves:cf,fuente:'RP06-09',actualizado:new Date().toISOString()},actualizado_en:new Date().toISOString()},{onConflict:'id'});
            P._cf=null;log.msg(rc.error?'   ⚠️ No se guardó la lista de claves que no se consideran: '+rc.error.message:'   🚫 '+F(cf.length)+' claves con estatus que no se consideran (insumos, regalos, SW, sobrepedido, descontinuadas, liquidación, servicio, outlet, kit…) quedan fuera de OTIF, Compromiso OCs y Back Orders',rc.error?'w':undefined);}catch(e){}}}
        var nombres=hs.map(function(x){return P.norm(x.nombre);});
        if(nombres.indexOf('BASE PRODUCCION')>=0){var bp=null;CD.raw.base=hs[nombres.indexOf('BASE PRODUCCION')].aoa;try{var wbx={SheetNames:hs.map(function(x){return x.nombre;}),Sheets:{}};hs.forEach(function(x){wbx.Sheets[x.nombre]=XLSX.utils.aoa_to_sheet(x.aoa);});bp=P.baseProduccion(wbx);}catch(e){}
          if(bp&&bp.length){n++;CD.D.baseProd=bp;var rb=await sb.from('lab_carga_archivo').upsert({tipo:'base_prod',nombre:f.name,filas:bp.length,datos:bp,cargado_en:new Date().toISOString()},{onConflict:'tipo'});
            if(!rb.error)CD.guard.base_prod={filas:bp.length,cargado_en:new Date().toISOString()};
            log.msg('   ✓ Base producción: '+F(new Set(bp.map(function(x){return x[0];})).size)+' productos'+(rb.error?' (no se guardó para los siguientes días: '+rb.error.message+')':' · guardada: se usa hasta que subas otra'));}}
        if(!n&&otifOk)continue;
        if(!n){var vdia=C.leerVentaDiaria(hs);if(vdia){n++;await cargarVentaDiaria(vdia,f.name,log);continue;}}
        if(!n&&f.size>25*1048576&&/RP\s*0?1.?0?7|COMPRAS.?POR.?ID/i.test(f.name)){
          log.msg('   ⚠️ El archivo es muy grande para que el navegador lo lea completo ('+(f.size/1048576).toFixed(0)+' MB comprimido; adentro trae cientos de MB). Usa el archivo reducido (solo las columnas FOLIO, FECHA REC, FOLIO OC, CLAVE, UNIDAD, PZAS X UNIDAD, COMPRADOR y CANT REC) o guárdalo como CSV con esas columnas, y arrástralo otra vez. No se guardó nada.','w');continue;}
        if(!n){var dest=destinoPeriodico(f.name,nombres);
          if(dest){var inp=$(dest[0]);try{var dt=new DataTransfer();dt.items.add(f);inp.files=dt.files;}catch(e){}
            var card=inp.closest('.card');if(card){card.style.outline='3px solid #f5a623';card.style.outlineOffset='2px';setTimeout(function(){card.style.outline='';},15000);}
            log.msg('   ➜ Es «'+dest[1]+'»: lo dejé puesto en su tarjeta de Cargas periódicas (marcada en naranja); presiona su botón para cargarlo.'+(PRODUCCION?'':' En el ambiente de prueba esas tarjetas no guardan en producción, salvo Existencias MF y Ventas mensuales, que aquí guardan el detalle por sucursal (venta, número base y existencia por tienda).'),'w');}
          else log.msg('   ⚠️ No reconocí ninguno de los reportes en este archivo (revisa que sea el reporte tal como sale del sistema).','w');}}
      catch(e){log.msg('   ❌ '+(e.message||e),'e');}}
    var fs=DIARIOS.map(function(id){return CD.arch[id]&&CD.arch[id].fecha;}).filter(Boolean).sort();
    if(fs.length&&!$('cd-fecha').dataset.manual){$('cd-fecha').value=C.corteDeConsulta(fs[0]);log.msg('📅 Fecha del corte: '+C.corteDeConsulta(fs[0])+' (los reportes se consultaron el '+fs[0]+'; el Excel maestro de un día se arma con los reportes del día siguiente). Cámbiala si no es así.');}
    pintarDiarias();pintarPeriodicas();
    var falta=['rp0308','rp0123','rp0116'].filter(function(id){return!CD.arch[id];});
    log.msg(falta.length?'Faltan: '+falta.map(function(id){return C.tipo(id).reporte;}).join(', ')+'.':'✓ Ya están los reportes diarios. Revisa la fecha del corte y presiona «Procesar y comparar».');
  };
  // Plantilla de venta diaria SANVER: busca los días pico por clave y mes y guarda el resumen (lab_venta_dia_mes) que usa el pronóstico
  function cargarScript(src){return new Promise(function(ok,mal){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){mal(new Error('No pude cargar '+src));};document.head.appendChild(s);});}
  async function todoSel(fn){var out=[],i=0;for(;;){var r=await fn().range(i,i+999);if(r.error)throw r.error;out=out.concat(r.data||[]);if(!r.data||r.data.length<1000)return out;i+=1000;}}
  async function cargarVentaDiaria(v,nombre,log){
    log.msg('   ✓ Plantilla de venta diaria SANVER (hoja '+v.hoja+'): '+F(v.dias.size)+' claves con venta · '+F(v.nDias)+' días, del '+v.desde+' al '+v.hasta+(v.mal?' · '+F(v.mal)+' filas sin clave válida':''));
    if(!v.n){log.msg('   ⚠️ No trae ventas.','w');return;}
    try{
      if(PRODUCCION)throw new Error('la venta diaria la usa el Laboratorio de pronóstico, que todavía no pasa al portal; se carga en el portal de prueba');
      if(!window.LAB)await cargarScript('lab_motor.js?v=20261201a');
      log.msg('   Buscando días pico (puede tardar uno o dos minutos)…');await pausa();
      var ed=new Map();try{(await todoSel(function(){return sb.from('plan_compras_ed').select('clave,mes,cantidad').order('clave').order('mes');})).forEach(function(r){var k=Number(r.clave);if(!ed.has(k))ed.set(k,{});ed.get(k)[String(r.mes).slice(0,7)]=Number(r.cantidad)||0;});}catch(e){}
      var fm=new Map();try{(await todoSel(function(){return sb.from('lab_familias').select('clave,subsubgrupo').order('clave');})).forEach(function(r){fm.set(Number(r.clave),r.subsubgrupo);});}catch(e){}
      var res=LAB.diario(v.dias,LAB.params({}),ed.size?ed:null);
      res=LAB.diarioFamilia(res,function(c){return fm.get(c)||null;});
      var reg=[],ahora=new Date().toISOString(),q=quien()||null,edTot=0;
      res.forEach(function(R,c){if(R.edQuitada)edTot+=R.edQuitada;R.forEach(function(r,mes){reg.push({clave:c,mes:mes,venta:Math.round(r.venta*100)/100,pico:Math.round(r.pico*100)/100,dias_venta:r.dv,dias_pico:r.dp,alerta:r.alerta,cargado_por:q,cargado_en:ahora});});});
      for(var i=0;i<reg.length;i+=500){var r=await sb.from('lab_venta_dia_mes').upsert(reg.slice(i,i+500),{onConflict:'clave,mes'});if(r.error)throw new Error(r.error.message);if(i%5000===0)await pausa();}
      var meses=new Set(reg.map(function(x){return x.mes;}));
      log.msg('   💾 Guardada: '+F(reg.length)+' meses de '+F(res.size)+' claves ('+[...meses].sort().join(', ')+') · '+F(reg.filter(function(x){return x.pico>0;}).length)+' con pico'+(edTot>0?' · entrega directa restada: '+F(Math.round(edTot)):'')+'. Cada carga reemplaza solo los meses que trae.');
      try{await sb.from('lab_bitacora').insert({usuario:q,accion:'CARGAR_VENTA_DIARIA',detalle:{archivo:nombre,claves:res.size,meses:[...meses].sort()}});}catch(e){}
      CD.guard.ventadia={cargado_en:ahora};
    }catch(e){log.msg('   ❌ No se guardó la venta diaria: '+(e.message||e),'e');}
  }
  // ── Historial de entradas al CEDI (RP01-07 desde 2023 + el diario) ──
  async function tipoEntradas(log){
    var ln=await todo(function(){return sb.from('plan_oc_lineas').select('folio,clave,entrega_directa').order('folio').order('clave');});
    var L=new Map();ln.forEach(function(x){L.set(Number(x.folio)+'|'+Number(x.clave),!!x.entrega_directa);var f=Number(x.folio);if(!L.has(f))L.set(f,!!x.entrega_directa);else if(x.entrega_directa)L.set(f,true);});
    try{await leerOcTipo(log);}catch(e){}try{await cargarCfgED();}catch(e){}
    var cfg=C.cfg(CD.cfgGuardada);P.R.ED_NO=[...new Set((P.R.ED_NO||[]).concat((cfg.edNoFrases||[]).map(P.norm)))];
    var man=new Map(P.R.OC_TIPO||[]);(cfg.edOcSi||[]).forEach(function(f){if(Number(f))man.set(Number(f),'ED');});(cfg.edOcCedi||[]).forEach(function(f){if(Number(f))man.set(Number(f),'CEDI');});
    var sin=await cargarSinED(),ENC=CD.D.rp0123?CD.D.rp0123.ocs:new Map();
    var edm=new Map();(await todo(function(){return sb.from('plan_compras_ed').select('clave,mes,cantidad').order('clave').order('mes');})).forEach(function(r){var k=Number(r.clave),m=edm.get(k)||edm.set(k,{}).get(k);m[String(r.mes).slice(0,7)]=(m[String(r.mes).slice(0,7)]||0)+Number(r.cantidad||0);});
    var U=CD.D.rp0308?CD.D.rp0308.claves:new Map();
    return{tipo:function(folio,clave,comp){var t=man.get(Number(folio));if(t)return t;var a=L.get(Number(folio)+'|'+Number(clave));if(a==null)a=L.get(Number(folio));if(a!=null)return a?'ED':'CEDI';
        var e=ENC.get(Number(folio));if(e){var c=comp||'';sin.forEach(function(x){if(c.indexOf(x)===0)c=x;});return P.esED(P.destinoED(e.obs),c,sin)?'ED':'CEDI';}return null;},
      edMes:edm,factor:function(k,pz){var u=U.get(k);return u&&u.pzMin>0&&pz>0?pz/u.pzMin:1;}};
  }
  async function guardarEntCedi(m,nombre,meta,log){
    var c={};m.forEach(function(v,k){c[k]=v;});var datos=Object.assign({},meta||{},{c:c,actualizado:new Date().toISOString()});
    var r=await sb.from('lab_carga_archivo').upsert({tipo:'entradas_cedi',nombre:nombre,fecha_reporte:datos.hasta||null,filas:m.size,datos:datos,cargado_por:quien()||null,cargado_en:new Date().toISOString()},{onConflict:'tipo'});
    if(r.error){log.msg('   ⚠️ No se guardó el historial de entradas al CEDI ('+r.error.message+').','w');return false;}
    CD.entCedi=m;CD.entCediMeta=datos;CD.guard.entradas_cedi={tipo:'entradas_cedi',nombre:nombre,filas:m.size,cargado_en:new Date().toISOString()};return true;
  }
  async function cargarHistEntradas(d,nombre,log){
    log.msg('   ⚙️ Clasificando entradas: al CEDI o entrega directa (por la OC, la observación del RP01-23 y la compra ED de cada mes)…');await pausa();
    var o=await tipoEntradas(log);o.fuera=C.foliosFuera(CD.D.rp0124,C.cfg(CD.cfgGuardada));
    var r=C.entradasCedi(d.entradas,o),m=C.mezclarEntradas(CD.entCedi,r.porClave);
    log.msg('   '+F(r.porClave.size)+' claves con entrada al CEDI del '+d.desde+' al '+d.hasta+' · líneas: '+F(r.cedi)+' al CEDI por su OC · '+F(r.ed)+' de entrega directa · '+F(r.sinTipo)+' de OCs viejas comparadas contra la compra ED del mes.');
    if(await guardarEntCedi(m,nombre,{desde:d.desde<((CD.entCediMeta&&CD.entCediMeta.desde)||'9')?d.desde:CD.entCediMeta.desde,hasta:d.hasta},log))
      log.msg('   💾 Guardado: '+F(m.size)+' claves con entrada al CEDI. Desde el próximo cálculo, las claves sin ninguna entrada al CEDI quedan como SIN COMPRA (no cuentan como faltante, riesgo ni en el bono).');
    pintarPeriodicas();
  }
  async function guardarPeriodico(id,d,nombre,fecha,log){
    var rows=C.compactar(id,d);
    var r=await sb.from('lab_carga_archivo').upsert({tipo:id,nombre:nombre,fecha_reporte:fecha,filas:rows.length,datos:rows,cargado_por:quien()||null,cargado_en:new Date().toISOString()},{onConflict:'tipo'});
    if(r.error){log.msg('   ⚠️ No se guardó para los siguientes días ('+r.error.message+'). ¿Ya corriste lab_tablas_07.sql? Por ahora se usa en esta sesión.','w');return;}
    CD.guard[id]={tipo:id,nombre:nombre,fecha_reporte:fecha,filas:rows.length,cargado_por:quien(),cargado_en:new Date().toISOString(),guardado:true};
    log.msg('   💾 Guardado: los siguientes días se usa este archivo hasta que subas uno nuevo.');
  }

  // Archivos periódicos que todavía se cargan con su tarjeta: por el nombre de sus hojas o del archivo
  function destinoPeriodico(nombre,hojas){var N=P.norm(nombre);
    if(hojas.indexOf('VENTAS_SANVER')>=0)return['f-ventas','Ventas mensuales'];
    if(/EXISTENCIAS[ _]AL/.test(N))return['f-mf','Existencias MF'];
    if(/EMPAQUE/.test(N)&&hojas.indexOf('BD')>=0)return['f-emp','Empaques INNER / MASTER'];
    if(/NUMERO.?BASE|BASE.?DE.?NEGOCIO/.test(N)||hojas.indexOf('BASE DE NEGOCIO')>=0)return['f-mfb','Número base de Mas Ferre'];
    if(/SUSTITU|VIGENTES/.test(N))return['f-sust','Claves sustituidas'];
    if(/RESGUARDO/.test(N))return['f-resg','Inventario en resguardo'];
    if(/ORIGEN/.test(N))return['f-ori','Origen de recolección'];
    if(/COMPRAS.?POR.?ID/.test(N))return['f-ed','Compras: entregas directas y costos'];
    return null;}
  // ── Iniciar (al entrar a Admin) ──
  window.cdIniciar=async function(){
    if(!$('cd-dia'))return;
    $('cd-fecha').value=hoy();
    pintarDiarias();
    try{var r=await sb.from('lab_carga_config').select('valor,actualizado_por,actualizado_en').eq('id','cargas').maybeSingle();if(r.error)throw r.error;if(r.data){CD.cfg=C.cfg(r.data.valor);CD.cfgPor={por:r.data.actualizado_por,en:r.data.actualizado_en};}}
    catch(e){CD.tablas=false;$('cd-sql').style.display='block';}
    try{var rr=await sb.from('claves_restringidas').select('clave,comprador,motivo,autorizo,autorizado_en,activa').eq('activa',true).order('autorizado_en',{ascending:false});
      CD.restrProd=(rr.data||[]).map(function(x){var d=x.autorizado_en?String(x.autorizado_en).slice(0,10):null,h=null;if(d){var t=new Date(d+'T12:00:00');t.setDate(t.getDate()+30);h=t.toISOString().slice(0,10);}return{clave:x.clave,comprador:x.comprador,motivo:x.motivo,autorizo:x.autorizo,desde:d,hasta:h};}).filter(function(x){return!x.hasta||x.hasta>=hoy();});}catch(e){CD.restrProd=[];}
    CD.cfgGuardada=C.cfg(CD.cfg);pintarVars();
    try{var g=await sb.from('lab_carga_archivo').select('tipo,nombre,fecha_reporte,filas,datos,cargado_por,cargado_en').in('tipo',['tiempos','rp0609','rp0124','base_prod','entradas_cedi']);if(g.error)throw g.error;
      (g.data||[]).forEach(function(x){if(x.tipo==='base_prod'){CD.guard.base_prod=x;CD.D.baseProd=x.datos;return;}
        if(x.tipo==='entradas_cedi'){CD.guard.entradas_cedi=x;CD.entCedi=new Map(Object.keys((x.datos&&x.datos.c)||{}).map(function(k){return[Number(k),x.datos.c[k]];}));CD.entCediMeta=x.datos;return;}if(/^pub_/.test(x.tipo))return;CD.guard[x.tipo]=x;if(!CD.D[x.tipo])CD.D[x.tipo]=C.expandir(x.tipo,x.datos);});}
    catch(e){CD.tablas=false;$('cd-sql').style.display='block';}
    pintarPeriodicas();
    try{var dd=await sb.from('dias_cargados').select('fecha').order('fecha',{ascending:false}).limit(8);$('cd-fprod').textContent=(dd.data||[]).length?(PRODUCCION?'Últimos días guardados: ':'Días con Excel maestro en producción: ')+dd.data.map(function(x){return String(x.fecha).slice(0,10);}).join(', '):'';}catch(e){}
    ['SANVER','MAYOREO','MF'].forEach(function(e){sb.from('lab_venta_acum').select('corte').eq('empresa',e).order('corte',{ascending:false}).limit(1).then(function(r){if(r.data&&r.data[0]){CD.vtaUlt[e]=String(r.data[0].corte).slice(0,10);pintarDiarias();}});});
    pintarHistorial();
  };
  // Borra los cortes de acumulado anteriores a los últimos n de la empresa. Supabase entrega máximo 1,000 filas por consulta y un corte
  // trae hasta 10 mil, así que las fechas se recorren una por una (la siguiente menor a la anterior) y se borra un corte a la vez.
  async function limpiarCortes(e,n){
    var ant=async function(c){var q=sb.from('lab_venta_acum').select('corte').eq('empresa',e);if(c)q=q.lt('corte',c);
      var r=await q.order('corte',{ascending:false}).limit(1);if(r.error)throw r.error;return r.data&&r.data[0]?String(r.data[0].corte).slice(0,10):null;};
    // El 16-dic-2026 se cargó SANVER como Mayoreo: sus cortes no se tocan hasta corregir la venta diaria (limpieza_supabase_v2.sql, bloque 2A, quita ese corte)
    if(e==='MAYOREO'){var m=await sb.from('lab_venta_acum').select('corte').eq('empresa',e).eq('corte','2026-12-16').limit(1);if(m.error)throw m.error;if(m.data&&m.data.length)throw new Error('falta correr el bloque 2A de la limpieza');}
    var c=null,i;for(i=0;i<n;i++){c=await ant(c);if(!c)return 0;}
    var b=0,x;while(b<60&&(x=await ant(c))){var d=await sb.from('lab_venta_acum').delete().eq('empresa',e).eq('corte',x);if(d.error)throw d.error;b++;c=x;}
    return b;
  }
  // ── Ventas acumuladas del mes: guarda el acumulado, saca la venta del día por diferencia (SANVER y Mayoreo) y actualiza el mes en curso del cálculo.
  // Mas Ferre no guarda venta diaria (30-dic-2026): ningún cálculo la usa y su archivo viene a veces en unidad mínima y a veces en básica de venta ──
  async function ventasDelDia(ctx,log){
    var out={},emps=Object.keys(CD.vta);if(!emps.length)return out;
    for(var i=0;i<emps.length;i++){var e=emps[i],v=CD.vta[e];
      if(!v.corte||!/^\d{4}-\d{2}-\d{2}$/.test(v.corte)){log.msg('⚠️ Ventas '+e+': falta la fecha de corte, no se usan.','w');continue;}
      var mes=v.corte.slice(0,7),acum=v.d.acum,o={corte:v.corte,claves:acum.size,total:v.d.total};
      // mes en curso del cálculo = el acumulado (reemplaza lo que traía la plantilla para ese mes)
      var M=ctx.ventas[e];if(M){M.forEach(function(m){if(m&&m[mes]!=null)delete m[mes];});acum.forEach(function(q,k){var m=M.get(k);if(!m)M.set(k,m={});m[mes]=q;});if(!ctx.ultimo[e]||mes>ctx.ultimo[e])ctx.ultimo[e]=mes;}
      // guardar y diferencia contra el corte anterior
      try{
        var prevC=e==='MF'?{data:[]}:(await sb.from('lab_venta_acum').select('corte').eq('empresa',e).lt('corte',v.corte).order('corte',{ascending:false}).limit(1));if(prevC.error)throw prevC.error;
        var prev=null;if(prevC.data&&prevC.data[0]){var pc=String(prevC.data[0].corte).slice(0,10);var pr=await todo(function(){return sb.from('lab_venta_acum').select('clave,acumulado').eq('empresa',e).eq('corte',pc).order('clave');});prev={corte:pc,acum:new Map(pr.map(function(x){return[Number(x.clave),Number(x.acumulado)];}))};}
        // Guardia: el acumulado del mes no puede bajar ni parecerse más al de la otra empresa (SANVER ↔ Mayoreo)
        if(e!=='MF'){var otra=e==='SANVER'?'MAYOREO':'SANVER',dist=function(A,B){var d=0;A.forEach(function(q,k){d+=Math.abs(q-(B.get(k)||0));});B.forEach(function(q,k){if(!A.has(k))d+=Math.abs(q);});return d;};
          var oc=await sb.from('lab_venta_acum').select('corte').eq('empresa',otra).lte('corte',v.corte).gte('corte',mes+'-01').order('corte',{ascending:false}).limit(1),po=null;
          if(!oc.error&&oc.data&&oc.data[0]){var poc=String(oc.data[0].corte).slice(0,10);po=new Map((await todo(function(){return sb.from('lab_venta_acum').select('clave,acumulado').eq('empresa',otra).eq('corte',poc).order('clave');})).map(function(x){return[Number(x.clave),Number(x.acumulado)];}));}
          var mismoMes=prev&&prev.corte.slice(0,7)===mes,dOwn=mismoMes?dist(acum,prev.acum):null,dOtra=po?dist(acum,po):null;
          var tPrev=mismoMes?[...prev.acum.values()].reduce(function(a,b){return a+b;},0):0;
          if(dOtra!=null&&dOwn!=null&&dOtra<dOwn*0.5)throw new Error('el archivo se parece más a la venta de '+(otra==='MAYOREO'?'Mayoreo':'SANVER')+' que a la de '+(e==='MAYOREO'?'Mayoreo':'SANVER')+'. Revisa con «es de …» en la tabla y vuelve a procesar');
          if(mismoMes&&tPrev>0&&v.d.total<tPrev*0.95)throw new Error('el acumulado del mes ('+F(Math.round(v.d.total))+') es menor que el del corte anterior '+prev.corte+' ('+F(Math.round(tPrev))+'); el acumulado no puede bajar. Revisa que sea el archivo correcto');}
        var dif=e==='MF'?null:C.diferencias(v.corte,acum,prev);if(dif){o.dia=dif.filas.reduce(function(a,x){return a+x.venta;},0);o.dias=dif.dias;o.desde=dif.desde;o.conVenta=dif.filas.filter(function(x){return x.venta>0;}).length;o.negativas=dif.filas.filter(function(x){return x.venta<0;}).length;}
        var ahora=new Date().toISOString(),r;
        r=await sb.from('lab_venta_acum').delete().eq('empresa',e).eq('corte',v.corte);if(r.error)throw r.error;
        await enLotes('lab_venta_acum',[...acum].map(function(x){return{empresa:e,corte:v.corte,clave:x[0],acumulado:x[1],cargado_en:ahora};}),log);
        if(dif){r=await sb.from('lab_venta_diaria').delete().eq('empresa',e).eq('fecha',v.corte);if(r.error)throw r.error;}
        if(dif&&dif.filas.length)await enLotes('lab_venta_diaria',dif.filas.map(function(x){return{empresa:e,fecha:v.corte,clave:x.clave,venta:x.venta,dias:x.dias,cargado_en:ahora};}),log);
        if(e==='MF'&&v.d.suc.length){r=await sb.from('lab_venta_mf_suc').delete().gte('clave',0);if(r.error)throw r.error;
          var g=new Map();v.d.suc.forEach(function(x){var k=x.sucursal+'|'+x.clave,y=g.get(k);if(y)y.acumulado+=x.acumulado;else g.set(k,{sucursal:x.sucursal,clave:x.clave,unidad:x.unidad||null,acumulado:x.acumulado,corte:v.corte});});
          await enLotes('lab_venta_mf_suc',[...g.values()],log);}
        // se guardan solo los 3 últimos cortes de acumulado (en SANVER y Mayoreo la historia queda en la venta diaria)
        try{var nb=await limpiarCortes(e,3);if(nb)log.msg('   🧹 Ventas '+e+': '+nb+' corte(s) viejos de acumulado borrados (se conservan los 3 últimos).');}
        catch(eb){log.msg('⚠️ Ventas '+e+': sí se guardaron, pero no se borraron los cortes viejos ('+String(eb.message||eb)+'). Se reintenta en la próxima carga.','w');}
        CD.vtaUlt[e]=v.corte;o.guardado=true;
      }catch(err){o.guardado=false;var em=String(err.message||err);if(/^el (archivo|acumulado)/.test(em)){log.msg('❌ Ventas '+(e==='MAYOREO'?'Mayoreo':'SANVER')+': no se guardaron: '+em+'.','e');if(M){M.forEach(function(m){if(m&&m[mes]!=null)delete m[mes];});}}else log.msg('⚠️ Ventas '+e+': no se guardaron ('+em+'). ¿Ya corriste lab_tablas_08.sql? En este cálculo sí se usa el acumulado.','w');}
      log.msg('🛒 Ventas '+(e==='MF'?'Mas Ferre':e==='MAYOREO'?'Mayoreo':'SANVER')+' al '+v.corte+': acumulado del mes '+F(Math.round(o.total))+' en '+F(o.claves)+' claves'+(o.dia!=null?' · venta '+(o.dias>1?'de '+o.dias+' días (del '+(o.desde||mes+'-01')+' al '+v.corte+')':'del día')+' '+F(Math.round(o.dia))+' ('+F(o.conVenta)+' claves'+(o.negativas?', '+o.negativas+' con devolución neta':'')+')':''));
      out[e]=o;}
    pintarDiarias();return out;
  }

  // ── Procesar: armar el día, calcular sin guardar en producción y comparar ──
  async function fotoDe(f){
    var r=await sb.storage.from('respaldos').download('plan/dias/'+f+'.json.gz');if(r.error)throw r.error;
    var t=await new Response(r.data.stream().pipeThrough(new DecompressionStream('gzip'))).text();return JSON.parse(t);
  }
  async function historial(ctx,fecha,log){
    var H={oc:new Set(),ent:new Set(),ed:new Set(),venta:new Set(),primera:new Map()};
    var pri=function(k,f){if(!f)return;f=String(f).slice(0,10);var x=H.primera.get(k);if(!x||f<x)H.primera.set(k,f);};
    var oc=await todo(function(){return sb.from('plan_oc_lineas').select('clave,fecha_oc,cancelada').order('folio').order('clave');});
    oc.forEach(function(r){if(r.cancelada)return;var k=Number(r.clave);H.oc.add(k);pri(k,r.fecha_oc);});
    var fuera=C.foliosFuera(CD.D.rp0124,CD.cfgGuardada);H.canc={lineas:0,folios:new Set(),cant:0,folios0107:0};
    try{(await todo(function(){return sb.from('plan_recepciones_real').select('folio_rec,clave,fecha,cantidad').order('folio_rec').order('folio_oc').order('clave');})).forEach(function(r){
      if(fuera.has(Number(r.folio_rec))){H.canc.lineas++;H.canc.folios.add(Number(r.folio_rec));H.canc.cant+=Number(r.cantidad)||0;return;}var k=Number(r.clave);H.ent.add(k);pri(k,r.fecha);});}catch(e){}
    if(fuera.size)log.msg('🚫 Entradas con estatus '+(CD.cfgGuardada.entradasFuera||[]).join(', ')+' (RP01-24): '+F(fuera.size)+' folios. Producción hoy cuenta '+F(H.canc.lineas)+' líneas de '+F(H.canc.folios.size)+' de esos folios ('+F(Math.round(H.canc.cant))+' piezas) en sus entradas reales; aquí no cuentan.'+(CD.D.rp0124?'':' (Sin RP01-24 no se puede saber.)'));
    else if(!CD.D.rp0124)log.msg('ℹ️ Sin RP01-24: no se sabe qué entradas están canceladas; cuentan todas.','w');
    ctx.ed.forEach(function(m,k){if(Object.keys(m||{}).some(function(x){return Number(m[x])>0;}))H.ed.add(k);});
    var ms=[];for(var i=1;i<=12;i++)ms.push(P.ym(fecha.slice(0,7),-i));ms.push(fecha.slice(0,7));
    ctx.ventas.SANVER.forEach(function(m,k){if(ms.some(function(x){return Number(m[x])>0;}))H.venta.add(k);});
    (CD.D.rp0116?CD.D.rp0116.lineas:[]).forEach(function(l){H.oc.add(l.clave);pri(l.clave,l.fecha);});
    (CD.D.rp0107?CD.D.rp0107.entradas:[]).forEach(function(e){if(fuera.has(Number(e.folio_rec))){H.canc.folios0107++;return;}H.ent.add(e.clave);pri(e.clave,e.fecha);});
    log.msg('🧾 Historial para SIN COMPRA: '+F(H.oc.size)+' claves con OC · '+F(H.ent.size)+' con entrada · '+F(H.ed.size)+' con compra ED · '+F(H.venta.size)+' con venta SANVER en 12 meses.');
    // Entradas al CEDI: historial guardado (RP01-07 desde 2023) + las del RP01-07 del día
    if(CD.entCedi&&CD.entCedi.size){
      var m=CD.entCedi;
      if(CD.D.rp0107&&CD.D.rp0107.entradas.length){var o=await tipoEntradas(log);o.fuera=fuera;var r=C.entradasCedi(CD.D.rp0107.entradas,o),nuevas=0;
        r.porClave.forEach(function(v,k){if(!m.has(k))nuevas++;});m=C.mezclarEntradas(m,r.porClave);
        if(nuevas){log.msg('   📥 '+F(nuevas)+' claves tuvieron su primera entrada al CEDI con el RP01-07 de hoy: ya cuentan en faltantes y riesgo.');await guardarEntCedi(m,(CD.guard.entradas_cedi&&CD.guard.entradas_cedi.nombre)||'RP01-07',{desde:CD.entCediMeta&&CD.entCediMeta.desde,hasta:CD.D.rp0107.hasta},log);}}
      H.entCedi=new Set([...m.keys()]);
      log.msg('   🏷️ '+F(H.entCedi.size)+' claves han tenido entrada al CEDI desde '+((CD.entCediMeta&&CD.entCediMeta.desde)||'2023')+'; las demás quedan como SIN COMPRA'+(C.cfg(CD.cfgGuardada).sinEntradaCedi?'.':' (regla apagada en Variables).'));
    }else log.msg('ℹ️ Falta el RP01-07 histórico (desde 2023): SIN COMPRA se calcula con la regla anterior. Arrástralo una vez a la zona de carga.','w');
    return H;
  }
  function filasProd(det){
    var out=[],v=new Set();(det||[]).forEach(function(r){var k=P.clave(r.clave);if(k==null||v.has(k))return;v.add(k);
      out.push({clave:k,nombre:String(r.nombre||'').trim(),unidad:P.norm(r.unidad),grupo:String(r.grupo||'').trim(),marca:String(r.marca||'').trim(),comprador:P.norm(r.comprador),rot:P.norm(r.rotacion),
        lt:P.num(r.t_entrega),pm:P.num(r.obj_meses),ex:P.num(r.existencias)||0,bo:P.num(r.back_order)||0,estX:P.norm(r.estatus),abc:String(r.clasificacion||'').trim()});});
    return out;
  }
  window.cdProcesar=async function(modo){
    if(ocupado.cd)return;
    var GUARDAR=PRODUCCION&&modo==='guardar';
    if(GUARDAR&&!confirm('¿Guardar el día '+($('cd-fecha').value||'')+' en el portal?\n\nSe guarda el Detalle, se calculan estatus, alarmas, OTIF y Target, y se actualizan Planeación, Histórico de Inventarios, Monitor, Back Orders y Mi Resumen.'))return;
    ocupado.cd=true;var btns=document.querySelectorAll('button');btns.forEach(function(b){b.disabled=true;});
    var log=L('cd');log.clear();if(window.PRUEBAS)PRUEBAS.produccion=true;CD.edMes=null;CD.edCmp=null;
    try{
      await sesionOk();
      var falta=['rp0308','rp0123','rp0116'].filter(function(id){return!CD.D[id];});
      if(falta.length)throw new Error('Faltan los reportes diarios: '+falta.map(function(id){return C.tipo(id).reporte;}).join(', ')+'.');
      if(!CD.D.tiempos)throw new Error('Falta el archivo de Tiempos de entrega y niveles de inventario (cargas periódicas).');
      if(!CD.D.rp0609)log.msg('⚠️ Sin RP06-09: el comprador sale del archivo de tiempos.','w');
      var fecha=$('cd-fecha').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))throw new Error('Escribe la fecha del corte.');
      var cfg=C.cfg(CD.cfgGuardada),fx=leerVars();fx.exclusiones=CD.cfg.exclusiones||[];
      if(JSON.stringify(C.cfg(fx))!==JSON.stringify(cfg))log.msg('⚠️ Hay cambios en las variables sin guardar: no se aplican. Se usan las guardadas'+(CD.cfgPor&&CD.cfgPor.por?' por '+CD.cfgPor.por:'')+'.','w');
      var X=C.vigentes(cfg,fecha);if(X.length)log.msg('🚫 Exclusiones vigentes: '+X.length+'.');
      var cx=await contexto(log),ctx=cx.ctx;
      // unidades del RP03-08 de hoy (existencias MF y número base vienen en unidad básica de venta) y regla de venta real
      if(CD.D.rp0308){var MB=C.mapaBV(CD.D.rp0308.claves);ctx.uBV=new Map(Object.keys(MB.c).map(function(k){return[Number(k),MB.c[k]];}));ctx.ls=new Set(MB.ls);try{await P.redTiendas(sb,ctx);}catch(e){log.msg('⚠️ No se leyó el detalle por tienda para convertir unidades: '+(e.message||e)+'. El faltante de tiendas de las claves con factor queda en 0.','w');}var nU=P.unidadesMFctx(ctx);
        log.msg('🔁 Unidades: '+F(ctx.uBV.size)+' claves con unidad de venta de varias piezas · existencia MF convertida a unidad mínima en '+F(nU)+' claves (las demás ya vienen en mínima); número base convertido de básica de venta a mínima · '+F(ctx.ls.size)+' claves LS (solo mayoreo).');}
      ctx.ventaReal=!!cfg.ventaReal;log.msg(ctx.ventaReal?'🛒 Venta real ENCENDIDA: demanda = mayoreo + Mas Ferre + consumo de producción − entregas directas, + lo que les falta a las tiendas para su número base.':'ℹ️ Venta real apagada: la demanda sale de la venta SANVER (como hasta ahora).');
      var vtas=await ventasDelDia(ctx,log);
      var H=await historial(ctx,fecha,log);
      log.msg('🧩 Armando el día '+fecha+' con los reportes…');await pausa();
      var A=C.armar(CD.D,cfg,fecha,H);
      ctx.scSug=new Set(A.insumos||[]);
      log.msg('   '+F(A.filas.length)+' claves · fuera por estatus '+F(A.fuera.estatus)+' · sin archivo de tiempos '+F(A.fuera.tiempos)+(A.fuera.excluida?' · excluidas '+A.fuera.excluida:'')+' · SIN COMPRA '+F(A.sinCompra.length));
      if(A.fuera.tiemposMov&&A.fuera.tiemposMov.length)log.msg('⚠️ '+F(A.fuera.tiemposMov.length)+' claves con estatus de compra, existencia o BO no vienen en el archivo de tiempos y no entran al cálculo: '+A.fuera.tiemposMov.slice(0,30).join(', ')+(A.fuera.tiemposMov.length>30?'…':'')+'. Si son altas nuevas, sube el archivo de tiempos actualizado.','w');
      log.msg('   BO: '+F(A.boInfo.lineas)+' líneas con pendiente'+(A.boInfo.fueraSuc?' · '+F(A.boInfo.fueraSuc)+' de otras sucursales':'')+(A.boInfo.fueraProv?' · '+F(A.boInfo.fueraProv)+' de proveedores fuera':'')+(A.boInfo.fueraED?' · '+F(A.boInfo.fueraED)+' de entrega directa':'')+(A.boInfo.fueraOC?' · '+F(A.boInfo.fueraOC)+' de OCs excluidas':''));
      A.avisos.forEach(function(a){log.msg('⚠️ '+a,'w');});
      if(H.entCedi&&cfg.sinEntradaCedi){var mot={},conEx=0;A.filas.forEach(function(r){if(r.rot!=='SIN COMPRA')return;mot[r.motivoRot]=(mot[r.motivoRot]||0)+1;if(r.ex>0)conEx++;});
        var tot=Object.keys(mot).reduce(function(a,k){return a+mot[k];},0);
        if(tot)log.msg('🏷️ SIN COMPRA (no cuentan en faltantes, riesgo ni bono): '+F(tot)+' claves · '+Object.keys(mot).map(function(k){return k+' '+F(mot[k]);}).join(' · ')+' · '+F(conEx)+' de ellas con existencia. Lista en el Excel de diferencias, hoja «Detalle armado» (columna del motivo). Si alguna sí debe contar, ponla en Variables → «Claves que sí cuentan aunque no tengan entrada al CEDI».');}
        if(A.insumos&&A.insumos.length)log.msg('   🧪 '+F(A.insumos.length)+' de ellas (sin ninguna entrada ni OC al CEDI: insumos, implementaciones) sí llevan propuesta de compra; no cuentan en faltantes, riesgo ni bono.');
      // Producción ese día
      log.msg(PRODUCCION?'📥 Leyendo el Detalle guardado del '+fecha+' (si ya se cargó), para comparar…':'📥 Leyendo lo que producción guardó del Excel maestro del '+fecha+'…');
      var det=await todo(function(){return sb.from('detalle_diario').select('clave,nombre,marca,unidad,clasificacion,existencias,grupo,comprador,rotacion,t_entrega,obj_meses,estatus,back_order').eq('fecha',fecha).order('clave');});
      var cmp=det.length?C.comparar(A.filas,det):null;
      if(!det.length)log.msg('ℹ️ Producción no tiene Excel maestro del '+fecha+': se arma el día pero no hay contra qué comparar.','w');
      // Cálculo del portal sin guardar
      if(!GUARDAR)log.msg('⚙️ Calculando el portal con la carga nueva (no se guarda en producción)…');await pausa();
      var wb=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaDetalle(A)),'Detalle');
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaProductos(CD.D,A)),'Productos Incluidos en');
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaOCs(CD.D,A)),'RP01-23 Ordenes de Compra');
      var filas=[].concat([...(P.detalle(wb).get(fecha)||new Map()).values()]);
      if(GUARDAR){}
      else if(!PRODUCCION&&CD.D.baseProd&&CD.D.baseProd.length){ctx.bom=P.bomInsumos(CD.D.baseProd);var nP=P.aplicarProduccion(ctx);log.msg('🏭 Base de producción de la prueba: consumo sumado a '+F(nP)+' insumos.');}
      else await baseProduccion(null,ctx,log);   // la Base producción nueva se guarda al «Guardar el día»
      await leerOcTipo(log);
      // Entregas directas del mes con el RP01-07 (en lugar del Compras_por_ID armado)
      try{await cargarCfgED();}catch(e){}
      P.R.ED_NO=[...new Set((P.R.ED_NO||[]).concat((cfg.edNoFrases||[]).map(P.norm)))];
      if(cfg.edFuente!=='compras'&&CD.D.rp0107&&CD.D.rp0123){var sinED=await cargarSinED(),ED=C.edDeEntradas(CD.D,{sinED:sinED,fuera:C.foliosFuera(CD.D.rp0124,cfg),tipo:(function(){var m=new Map(P.R.OC_TIPO||[]);(cfg.edOcSi||[]).forEach(function(f){if(Number(f))m.set(Number(f),'ED');});(cfg.edOcCedi||[]).forEach(function(f){if(Number(f))m.set(Number(f),'CEDI');});return m;})()});
        // solo los meses que el RP01-07 trae completos (desde el día 1); un mes a medias se queda como estaba
        var d0=CD.D.rp0107.desde||'',parc=ED.meses.filter(function(ym){return d0>ym+'-01';});
        if(parc.length){ED.meses=ED.meses.filter(function(ym){return parc.indexOf(ym)<0;});log.msg('ℹ️ El RP01-07 empieza el '+d0+': '+parc.join(', ')+' no se toma de ahí (viene incompleto).','w');}
        var ig=0,dis=0,tot=0;ED.meses.forEach(function(ym){ctx.ed.forEach(function(m,k){var a=Number(m[ym])||0,b=((ED.porClave.get(k)||{})[ym])||0;if(a||b){if(Math.abs(a-b)<=Math.max(0.01,a*0.005))ig++;else dis++;}});
          ED.porClave.forEach(function(m,k){if(!ctx.ed.has(k)&&m[ym])dis++;});});
        ED.meses.forEach(function(ym){ctx.ed.forEach(function(m){if(m&&m[ym]!=null)delete m[ym];});});
        ED.porClave.forEach(function(m,k){if(!ED.meses.some(function(ym){return m[ym]!=null;}))return;var x=ctx.ed.get(k)||ctx.ed.set(k,{}).get(k);ED.meses.forEach(function(ym){if(m[ym]!=null){x[ym]=m[ym];tot+=m[ym];}});});
        CD.edCmp={meses:ED.meses,iguales:ig,distintas:dis,claves:ED.porClave.size};CD.edMes=ED;
        log.msg('🚚 Entregas directas con el RP01-07 ('+ED.meses.join(', ')+'): '+F(ED.porClave.size)+' claves, '+F(Math.round(tot))+' en unidad mínima. Contra el Compras_por_ID cargado en producción: '+F(ig)+' claves iguales, '+F(dis)+' distintas.');if(ED.sinEncabezado)log.msg('⚠️ '+F(ED.sinEncabezado)+' entradas son de OCs que no vienen en el RP01-23 y no se pudieron clasificar como entrega directa o CEDI. Sube el RP01-23 completo (con OCs aplicadas, no solo pendientes).','w');}
      else log.msg('ℹ️ Sin RP01-07 y RP01-23: las entregas directas del mes salen del Compras_por_ID de producción.','w');
      if(!GUARDAR)try{ctx.boFrac=P.fracBoCEDI(P.ocLineas(wb),P.ocEncabezados(wb),await cargarSinED());}catch(e){log.msg('⚠️ BO de entregas directas: '+e.message,'w');}
      if(GUARDAR){await guardarProduccion({cx:cx,ctx:ctx,fecha:fecha,A:A,cfg:cfg,wb:wb,vtas:vtas,H:H,cmp:cmp},log);return;}
      var ix=null;try{ix=(await sb.from('plan_publicacion').select('resumen').eq('id','dias').maybeSingle()).data;}catch(e){}
      var dias=Object.keys((ix&&ix.resumen&&ix.resumen.fechas)||{}).sort(),ant=dias.filter(function(d){return d<fecha;}).pop();
      ctx.prevEst=new Map();ctx.prevFecha=null;
      var fa=null;if(ant){try{fa=await fotoDe(ant);ctx.prevEst=new Map((fa.claves||[]).map(function(r){return[Number(r.c),{est:r.est,eA:r.eA,eP:r.eP,eD:r.eD,eDx:!!r.eDx,nv:r.nv,xh:r.xh}];}));ctx.prevFecha=ant;log.msg('   Día anterior: '+ant+' (para el margen de riesgo y las rachas).');}catch(e){log.msg('⚠️ No se leyó la foto del '+ant+': '+(e.message||e),'w');}}
      var pex=ctx.primeraEx?new Map(ctx.primeraEx):null;
      primerasExistencias(ctx,filas,fecha);
      var resN=P.calcularDia(fecha,filas,ctx),foto=null,cc=null,cCtl=null;
      // Comparativo venta real: el mismo día con la regla al revés (encendida ↔ apagada), para ver clave por clave qué cambia
      var vrCmp=null;try{var vr0=ctx.ventaReal;ctx.ventaReal=!vr0;var resV=P.calcularDia(fecha,filas,ctx);ctx.ventaReal=vr0;
        var off=vr0?resV:resN,on=vr0?resN:resV,mOn=new Map(on.map(function(r){return[r.c,r];}));vrCmp=[];var nC=0,sO=0,sN=0;
        off.forEach(function(a){var b=mOn.get(a.c);if(!b)return;var ch=Math.abs((a.D||0)-(b.D||0))>0.01||(a.s||0)!==(b.s||0);sO+=a.s||0;sN+=b.s||0;if(ch)nC++;
          vrCmp.push({c:a.c,n:a.n,m:a.m,comp:a.comp,rot:a.rot,u:a.u,ex:a.ex,bo:a.bo,lt:a.lt,pm:a.pm,Da:a.D,Db:b.D,sa:a.s,sb:b.s,ea:a.est,eb:b.est,fT:b.fT||0,mfI:b.mfI,mfB:b.mfB,vR:b.vR?1:0,ch:ch,nota:b.nt||''});});
        log.msg('🛒 Venta real (comparativo): '+F(nC)+' claves cambian de demanda o propuesta · propuesta total '+F(Math.round(sO))+' (SANVER) → '+F(Math.round(sN))+' (venta real). Viene en el Excel de diferencias, hoja «Venta real».');}
      catch(e){log.msg('⚠️ Comparativo de venta real: '+(e.message||e),'w');}
      if(dias.indexOf(fecha)>=0){try{foto=(await fotoDe(fecha)).claves||[];}catch(e){log.msg('⚠️ No se leyó la foto de producción del '+fecha+': '+(e.message||e),'w');}}
      if(foto){
        cc=C.compararCalculo(resN,foto);
        // Control: el mismo cálculo de prueba con el Detalle que guardó producción. Mide cuánto cambia solo por correrlo hoy.
        if(det.length){ctx.primeraEx=pex;var fp=filasProd(det);primerasExistencias(ctx,fp,fecha);cCtl=C.compararCalculo(P.calcularDia(fecha,fp,ctx),foto);}
      }else log.msg('ℹ️ Producción no tiene cálculo publicado del '+fecha+': se compara solo lo que trae el Detalle.','w');
      CD.res={vrCmp:vrCmp,canc:H.canc?{lineas:H.canc.lineas,folios:H.canc.folios.size,cant:Math.round(H.canc.cant),lineas0107:H.canc.folios0107}:null,fecha:fecha,A:A,cmp:cmp,cc:cc,cCtl:cCtl,resN:resN,cfg:cfg,archivos:JSON.parse(JSON.stringify(CD.arch)),vtas:vtas};
      pintarRes();
      await guardarDia(log);
      if(!PRODUCCION&&$('cd-publicar')&&$('cd-publicar').checked)await publicar(ctx,cx,fecha,resN,wb,fa,log);
      log.msg(PRODUCCION?'🎉 Ensayo terminado. No se guardó nada del día: para guardarlo usa «Guardar el día en el portal».':'🎉 Listo. Nada se guardó en las tablas de producción.');
    }catch(e){log.msg('❌ '+(e.message||e),'e');}
    finally{ocupado.cd=false;if(window.PRUEBAS)PRUEBAS.produccion=false;btns.forEach(function(b){b.disabled=false;});}
  };
  // ══════════ PRODUCCIÓN: «Guardar el día» (lo que antes hacía el Excel maestro) ══════════
  function libroBase(){var wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(CD.raw.base),'Base produccion');return wb;}
  function libroDe(aoa){return{SheetNames:['h'],Sheets:{h:XLSX.utils.aoa_to_sheet(aoa)}};}
  // Ventas del mes en curso → plan_ventas (solo las claves que cambian); la plantilla mensual las reemplaza al cerrar el mes
  async function gVentasMes(vtas,log){
    var emps=['SANVER','MAYOREO','MF'];
    for(var i=0;i<emps.length;i++){var e=emps[i],v=CD.vta[e],o=vtas&&vtas[e];
      if(!v||!o||o.guardado===false||!v.corte){if(v)log.msg('   ⚠️ Ventas '+e+': no se pasan a la venta del mes (revisa el aviso de arriba).','w');continue;}
      var mes=v.corte.slice(0,7),pc=new Map(),acum=v.d.acum;
      // Mas Ferre viene en unidad básica de venta (bolsa, paquete…): se pasa a unidad mínima con el RP03-08, renglón por renglón
      if(e==='MF'&&v.d.suc&&CD.D.rp0308){var U=CD.D.rp0308.claves,nc=0,nd=0;acum=new Map();
        v.d.suc.forEach(function(x){var r=C.factorMin(U.get(x.clave),x.unidad);if(r.f!==1)nc++;if(!r.ok)nd++;acum.set(x.clave,(acum.get(x.clave)||0)+x.acumulado*r.f);});
        log.msg('   🔁 Mas Ferre a unidad mínima: '+F(nc)+' renglones convertidos con el factor del RP03-08'+(nd?' · '+F(nd)+' con unidad que no coincide (se tomó la básica de venta)':'')+'.');}
      acum.forEach(function(q,k){pc.set(k,(function(){var x={};x[mes]=Math.round(q*10000)/10000;return x;})());});
      var ex=await todo(function(){return sb.from('plan_ventas').select('clave,meses').eq('empresa',e).order('clave');});
      var filas=P.mergeVentas(e,ex,{meses:[mes],porClave:pc}),ahora=new Date().toISOString();
      if(filas.length)await enLotes('plan_ventas',filas.map(function(f){return Object.assign({},f,{actualizado_en:ahora});}),log,{onConflict:'empresa,clave'});
      log.msg('   ✓ Venta del mes '+mes+' de '+(e==='MF'?'Mas Ferre':e==='MAYOREO'?'Mayoreo':'SANVER')+' al '+v.corte+': '+F(filas.length)+' claves actualizadas.');}
  }
  // Entregas directas del mes (RP01-07 + RP01-23) → plan_compras_ed; esos meses ya no los cambia la carga del Compras_por_ID
  async function gED(ED,log){
    if(!ED||!ED.meses||!ED.meses.length)return;
    for(var i=0;i<ED.meses.length;i++){var ym=ED.meses[i],r=await sb.from('plan_compras_ed').delete().eq('mes',ym+'-01');if(r.error)throw new Error('plan_compras_ed: '+r.error.message);
      var rows=[];ED.porClave.forEach(function(m,k){if(m[ym]>0)rows.push({clave:k,mes:ym+'-01',cantidad:Math.round(m[ym]*10000)/10000});});
      if(rows.length)await enLotes('plan_compras_ed',rows,log);
      log.msg('   ✓ Entregas directas de '+ym+' (RP01-07): '+F(rows.length)+' claves.');}
    var c=await sb.from('plan_config').select('valor').eq('id','ed_rp0107').maybeSingle();var ms=new Set(((c.data&&c.data.valor&&c.data.valor.meses)||[]).concat(ED.meses));
    await sb.from('plan_config').upsert({id:'ed_rp0107',valor:{meses:[...ms].sort(),actualizado:new Date().toISOString()},actualizado_en:new Date().toISOString()},{onConflict:'id'});
  }
  // Folios de entrada cancelados (RP01-24) → plan_config 'entradas_fuera' (los lee P.entradasFuera en OTIF y entradas reales)
  async function gEntradasFuera(cfg,log){
    if(!CD.D.rp0124)return;var f=[...C.foliosFuera(CD.D.rp0124,cfg)];
    var r=await sb.from('plan_config').upsert({id:'entradas_fuera',valor:{folios:f,estatus:cfg.entradasFuera||[],actualizado:new Date().toISOString()},actualizado_en:new Date().toISOString()},{onConflict:'id'});
    if(r.error)log.msg('   ⚠️ Entradas canceladas: '+r.error.message,'w');else{P._entFuera=f.length?new Set(f):null;log.msg('   ✓ Entradas canceladas (RP01-24): '+F(f.length)+' folios no cuentan en entradas reales ni OTIF.');}
  }
  // Unidades de venta (RP03-08) y claves LS para el Cálculo diario cuando se corre aparte → plan_config 'unidades_bv'
  async function gUnidadesBV(log){
    if(!CD.D.rp0308)return;var M=C.mapaBV(CD.D.rp0308.claves);
    var r=await sb.from('plan_config').upsert({id:'unidades_bv',valor:{c:M.c,ls:M.ls,actualizado:new Date().toISOString()},actualizado_en:new Date().toISOString()},{onConflict:'id'});
    log.msg(r.error?'   ⚠️ Unidades de venta: '+r.error.message:'   ✓ Unidades de venta: '+F(Object.keys(M.c).length)+' claves con unidad de venta de varias piezas · '+F(M.ls.length)+' claves LS.',r.error?'w':'');
  }
  // Insumos SIN COMPRA que sí llevan propuesta → plan_config 'sc_con_propuesta' (lo lee el Cálculo diario cuando se corre aparte)
  async function gInsumos(A,log){
    var k=A.insumos||[];
    var r=await sb.from('plan_config').upsert({id:'sc_con_propuesta',valor:{claves:k,actualizado:new Date().toISOString()},actualizado_en:new Date().toISOString()},{onConflict:'id'});
    if(r.error)log.msg('   ⚠️ Insumos con propuesta: '+r.error.message,'w');else log.msg('   ✓ Insumos sin entrada al CEDI con propuesta: '+F(k.length)+' claves.');
  }
  // Entradas reales (RP01-07) → plan_recepciones_real, igual que la tarjeta «Entradas reales»
  async function gRecReales(log){
    var r=P.recepReales(libroDe(CD.raw.rp0107));if(!r.rows.length)return;
    var ocs=new Set((await todo(function(){return sb.from('plan_oc_lineas').select('folio').order('folio').order('clave');})).map(function(x){return Number(x.folio);}));
    var rows=r.rows.filter(function(x){return ocs.has(x.folio_oc);});
    var d=await sb.from('plan_recepciones_real').delete().gte('fecha',r.desde).lte('fecha',r.hasta);if(d.error)throw new Error('plan_recepciones_real: '+d.error.message);
    var ahora=new Date().toISOString();if(rows.length)await enLotes('plan_recepciones_real',rows.map(function(x){return Object.assign({},x,{cargado_en:ahora});}),log,{onConflict:'folio_rec,folio_oc,clave'});
    log.msg('   ✓ Entradas reales (RP01-07) del '+r.desde+' al '+r.hasta+': '+F(rows.length)+' de OCs que sigue el portal.');
  }
  // Unidades de compra (RP03-08) → plan_unidades, igual que la tarjeta «Unidades de medida»
  async function gUnidades(log){
    var r=P.unidadesRP(CD.raw.rp0308);if(r.total<1000||!r.rows.length){log.msg('   ⚠️ Unidades RP03-08: el archivo parece incompleto; no se cambiaron.','w');return;}
    var ahora=new Date().toISOString();
    await enLotes('plan_unidades',r.rows.map(function(x){return{clave:x.clave,uni_compra:x.uni_compra,uni_min:x.uni_min,f_compra:x.factor,actualizado_en:ahora};}),log,{onConflict:'clave'});
    var d=await sb.from('plan_unidades').delete().lt('actualizado_en',ahora);if(d.error)log.msg('   ⚠️ plan_unidades: '+d.error.message,'w');
    log.msg('   ✓ Unidades de compra (RP03-08): '+F(r.rows.length)+' claves con unidad de compra distinta a la mínima.');
  }
  // Tableros (Histórico de Inventarios, Monitor, Back Orders, alarmas de Mi Resumen): los arma la página principal con el libro del día
  async function tableros(wb2,fecha,log){
    var W=window.parent;if(!W||W===window||typeof W.procesarExcel!=='function'){log.msg('⚠️ Abre esta pantalla desde el portal (Admin → Carga de información) para actualizar Histórico de Inventarios, Monitor, Back Orders y Mi Resumen.','w');return false;}
    log.msg('📊 Actualizando Histórico de Inventarios, Monitor, Estatus Back Orders y alarmas de Mi Resumen…');
    var pg=W.document.getElementById('prog'),visto=0,espejo=function(){if(!pg)return;var ls=pg.textContent.split('\n').filter(Boolean);for(;visto<ls.length;visto++)log.msg('   '+ls[visto]);};
    var iv=setInterval(espejo,800),ok=false;
    try{ok=await W.procesarExcel({name:'Carga del día '+fecha,size:0},{sintetico:true,wb:wb2,fecha:fecha});}finally{clearInterval(iv);espejo();}
    return ok;
  }
  async function guardarProduccion(o,log){
    var fecha=o.fecha,A=o.A,cfg=o.cfg,ctx=o.ctx;
    log.msg('💾 Guardando el día '+fecha+' en el portal…');
    await gVentasMes(o.vtas,log);
    if(cfg.edFuente!=='compras'&&CD.edMes)await gED(CD.edMes,log);
    await gEntradasFuera(cfg,log);
    await gInsumos(A,log);
    try{await gUnidadesBV(log);}catch(e){log.msg('   ⚠️ Unidades de venta: '+(e.message||e),'w');}
    if(CD.raw.rp0107)try{await gRecReales(log);}catch(e){log.msg('   ⚠️ Entradas reales: '+(e.message||e),'w');}
    if(CD.raw.rp0308)try{await gUnidades(log);}catch(e){log.msg('   ⚠️ Unidades: '+(e.message||e),'w');}
    var wb=o.wb;if(CD.raw.base)XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(CD.raw.base),'Base produccion');
    // claves fuera de indicadores y bono (exclusiones) + claves restringidas
    var restr=new Set(o.cx.restr||[]),compDe=new Map(A.filas.map(function(r){return[Number(r.clave),r.comprador];}));
    C.vigentes(cfg,fecha).filter(function(x){return x.tipo==='indicadores';}).forEach(function(x){var k=Number(x.valor);if(compDe.has(k))restr.add(k+'|'+P.norm(compDe.get(k)));});
    log.msg('🧮 Cálculo diario del '+fecha+'…');
    await cargaCalc(log,{wb:wb,cx:{ctx:ctx,restr:restr}});
    if(!ULTIMO_CALC||ULTIMO_CALC.fecha!==fecha)throw new Error('el Cálculo diario no terminó para el '+fecha+'; no se actualizaron los tableros.');
    // Detalle del día con el estatus y meses de inventario del portal (lo leen Histórico de Inventarios, Telegram y la consulta histórica)
    var R=new Map(ULTIMO_CALC.res.map(function(r){return[Number(r.c),r];})),det=C.aoaDetalle(A);
    for(var i=1;i<det.length;i++){var q=R.get(Number(det[i][1]));if(!q)continue;det[i][12]=q.mi==null?'':q.mi;det[i][13]=q.est||'';}
    var wb2=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb2,XLSX.utils.aoa_to_sheet(det),'Detalle');
    XLSX.utils.book_append_sheet(wb2,wb.Sheets['RP01-23 Ordenes de Compra'],'RP01-23 Ordenes de Compra');
    XLSX.utils.book_append_sheet(wb2,wb.Sheets['Productos Incluidos en'],'Productos Incluidos en');
    var ok=await tableros(wb2,fecha,log);
    CD.res={canc:o.H&&o.H.canc?{lineas:o.H.canc.lineas,folios:o.H.canc.folios.size,cant:Math.round(o.H.canc.cant),lineas0107:o.H.canc.folios0107}:null,fecha:fecha,A:A,cmp:o.cmp,cc:null,cCtl:null,resN:ULTIMO_CALC.res,cfg:cfg,archivos:JSON.parse(JSON.stringify(CD.arch)),vtas:o.vtas,guardado:true};
    pintarRes();await guardarDia(log);
    log.msg(ok?'🎉 Listo. El día '+fecha+' quedó guardado y publicado en todo el portal.':'⚠️ El cálculo del '+fecha+' quedó guardado y publicado en Planeación, pero los tableros no terminaron: revisa el mensaje de arriba.',ok?'':'w');
  }
  // ── Publicar el cálculo de la carga nueva para que las páginas de prueba lo muestren (lab_carga_archivo; pruebas_guard.js lo sirve) ──
  async function gz64(obj){var b=await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    var u=new Uint8Array(b),s='';for(var i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);}
  async function publicar(ctx,cx,fecha,res,wb,fa,log){
    try{
      log.msg('📣 Publicando el cálculo del '+fecha+' para las páginas de prueba…');
      var ocx=null;try{ocx=await procesarOCs(wb,fecha,log,res,null,true);}catch(e){log.msg('⚠️ OCs, Target y OTIF: '+(e.message||e),'w');}
      var hoyC=new Set(res.map(function(r){return Number(r.c);}));
      var sal=fa&&fa.claves?fa.claves.filter(function(r){return r.est==='FALTANTE'&&!hoyC.has(Number(r.c));}).map(function(r){return{c:r.c,n:r.n,comp:r.comp,rot:r.rot};}):[];
      var prevSet=new Set();(ctx.prevEst||new Map()).forEach(function(v,k){if(EN_RIESGO.indexOf(v.est)>=0)prevSet.add(Number(k));});
      var restr=new Set(cx.restr||[]),compDe=new Map(res.map(function(r){return[Number(r.c),r.comp];}));
      C.vigentes(CD.cfgGuardada,fecha).filter(function(x){return x.tipo==='indicadores';}).forEach(function(x){var k=Number(x.valor);if(compDe.has(k))restr.add(k+'|'+P.norm(compDe.get(k)));});
      var al={nuevas:[],cierres:[]};try{if(prevSet.size)al=P.alarmas(prevSet,null,res,fecha,restr);}catch(e){}
      var cuenta=function(k){return res.reduce(function(o,r){o[r[k]]=(o[r[k]]||0)+1;return o;},{});};
      var ahora=new Date().toISOString(),ver=Date.now();
      var payload={fecha:fecha,fecha_ant:ctx.prevFecha||null,sal:sal,generado:ahora,reglas:P.R,ventas_hasta:ctx.ultimo,ventas_desde:ctx.primero,claves:res,ocs:ocx?ocx.abiertas:{},fuente:'carga_dia'};
      var resumen={target_mes:ocx?ocx.tGen:null,otif_mes:ocx?ocx.oGen:null,claves:res.length,estatus_portal:cuenta('est'),alarmas_nuevas:al.nuevas.length,salieron:al.cierres.length,bandera_mf:res.filter(function(r){return r.mfF;}).length,ventas_hasta:ctx.ultimo,fuente:'carga_dia'};
      var enR=res.filter(function(r){return EN_RIESGO.indexOf(r.est)>=0;}).map(function(r){return r.c;});
      var L=await sb.from('lab_carga_archivo').select('tipo,datos').in('tipo',['pub_estado','pub_dias']);if(L.error)throw L.error;
      var cur={};(L.data||[]).forEach(function(x){cur[x.tipo]=x.datos;});
      var up=async function(tipo,datos,n){var r=await sb.from('lab_carga_archivo').upsert({tipo:tipo,nombre:'Cálculo de la Carga del día',fecha_reporte:fecha,filas:n||null,datos:datos,cargado_por:quien()||null,cargado_en:ahora},{onConflict:'tipo'});if(r.error)throw r.error;};
      await up('pub_foto_'+fecha,{fecha:fecha,gz:await gz64({fecha:fecha,generado:ahora,claves:P.foto(res)})},res.length);
      var fs=Object.assign({},(cur.pub_dias&&cur.pub_dias.fechas)||{}),c=function(e){return res.filter(function(r){return r.est===e;}).length;};
      fs[fecha]={v:ver,n:res.length,F:c('FALTANTE'),R:c('RIESGO'),O:c('OPTIMO'),S:c('SOBRE INVENTARIO')};
      await up('pub_dias',{fechas:fs},Object.keys(fs).length);
      if(cur.pub_estado&&cur.pub_estado.fecha>fecha)log.msg('ℹ️ Había publicado un día más reciente ('+cur.pub_estado.fecha+'); ahora las páginas muestran el '+fecha+', el último que procesaste.','w');
      {await up('pub_estado',{fecha:fecha,version:ver,generado:ahora,resumen:resumen,en_riesgo:enR,gz:await gz64(payload)},res.length);
        log.msg('✓ Publicado: las páginas del ambiente de prueba ya muestran el cálculo del '+fecha+' con la carga nueva (OTIF '+(resumen.otif_mes&&resumen.otif_mes.otif!=null?(resumen.otif_mes.otif*100).toFixed(1)+'%':'—')+', '+F(al.nuevas.length)+' alarmas nuevas).');}
      pintarPublicados();
    }catch(e){log.msg('⚠️ No se publicó para las páginas de prueba: '+(e.message||e),'w');}
  }
  function pct(a,b){if(!b)return'—';var x=Math.round(a/b*1000)/10;if(x===100&&a<b)x=99.9;return x+'%';}
  function resumen(R){
    var o={fecha:R.fecha,claves:R.A.filas.length,sinCompra:R.A.sinCompra.length,archivos:{},campos:{},calculo:null,control:null};
    Object.keys(R.archivos).forEach(function(k){o.archivos[k]={nombre:R.archivos[k].nombre,fecha:R.archivos[k].fecha,n:R.archivos[k].n};});
    if(R.cmp){o.prod=R.cmp.prod;o.ambos=R.cmp.ambos;o.soloNueva=R.cmp.soloNueva.length;o.soloProd=R.cmp.soloProd.length;Object.keys(R.cmp.campos).forEach(function(k){o.campos[k]=R.cmp.campos[k].distintas;});}
    if(R.cc)o.calculo={ambos:R.cc.ambos,estatus:R.cc.est,sugerencia:R.cc.sug,demanda:R.cc.dem};
    o.ventas=R.vtas||{};o.entregasDirectas=CD.edCmp||null;o.bajoBV=R.A.filas.filter(function(r){return r.bajoBV;}).length;o.entradasCanceladas=R.canc;
    if(R.cCtl)o.control={ambos:R.cCtl.ambos,estatus:R.cCtl.est,sugerencia:R.cCtl.sug,demanda:R.cCtl.dem};
    return o;
  }
  async function guardarDia(log){
    var r=await sb.from('lab_carga_dia').upsert({fecha:CD.res.fecha,resumen:resumen(CD.res),creado_por:quien()||null,creado_en:new Date().toISOString()},{onConflict:'fecha'});
    if(r.error)log.msg('⚠️ No se guardó el resultado en el historial ('+r.error.message+'). ¿Ya corriste lab_tablas_07.sql?','w');else pintarHistorial();
  }
  function pintarRes(){
    var R=CD.res,h='';$('cd-res-card').style.display='block';
    h+='<div class="kpis"><div class="kpi"><b>'+F(R.A.filas.length)+'</b><span>claves armadas con los reportes</span></div>';
    if(R.cmp)h+='<div class="kpi"><b>'+F(R.cmp.prod)+'</b><span>claves en el Excel maestro de producción</span></div><div class="kpi"><b>'+F(R.cmp.soloNueva.length)+' / '+F(R.cmp.soloProd.length)+'</b><span>solo en la carga nueva / solo en producción</span></div>';
    h+='<div class="kpi"><b>'+F(R.A.sinCompra.length)+'</b><span>claves SIN COMPRA</span></div>'+(R.A.filas.some(function(r){return r.bajoBV;})?'<div class="kpi"><b>'+F(R.A.filas.filter(function(r){return r.bajoBV;}).length)+'</b><span>claves que no completan 1 unidad de venta: faltante (cambian su estatus contra producción)</span></div>':'')+(R.canc&&R.canc.folios?'<div class="kpi"><b>'+F(R.canc.lineas)+'</b><span>líneas de entradas canceladas que hoy cuenta producción ('+F(R.canc.folios)+' folios)</span></div>':'')+'</div>';
    var VV=Object.keys(R.vtas||{});if(VV.length){h+='<h3>Ventas del mes en curso (acumulado diario)</h3><div class="scroll"><table><thead><tr><th>Empresa</th><th>Corte</th><th>Acumulado del mes</th><th>Venta del día</th><th>Días</th><th>Claves con venta</th><th>Guardado</th></tr></thead><tbody>'+VV.map(function(e){var o=R.vtas[e];return'<tr><td>'+(e==='MF'?'Mas Ferre':e==='MAYOREO'?'Mayoreo':'SANVER')+'</td><td>'+E(o.corte)+'</td><td>'+F(Math.round(o.total))+'</td><td>'+(o.dia!=null?F(Math.round(o.dia)):'—')+'</td><td>'+(o.dias||'—')+'</td><td>'+(o.conVenta!=null?F(o.conVenta):'—')+'</td><td>'+(o.guardado?'Sí':'No')+'</td></tr>';}).join('')+'</tbody></table></div><p class="d">El cálculo de prueba usó este acumulado como venta del mes en curso, en lugar de lo que traía la plantilla mensual. Si la venta es de varios días es porque no se cargó algún día intermedio.</p>';}
    if(R.cmp){
      h+='<h3>Lo que trae el Detalle: carga nueva contra Excel maestro del '+R.fecha+'</h3><div class="scroll"><table><thead><tr><th>Dato</th><th>Iguales</th><th>Distintas</th><th>% igual</th><th>Ejemplos</th></tr></thead><tbody>';
      Object.keys(R.cmp.campos).forEach(function(k){var x=R.cmp.campos[k];h+='<tr><td>'+E(x.nombre)+(k==='bo'&&x.distintas?'<br><span class="d">Diferencias esperadas: el Excel maestro toma el BACK ORDER del sistema, que duplica cantidades o no trae la OC. El correcto es el de las OCs.</span>':'')+'</td><td>'+F(x.iguales)+'</td><td'+(x.distintas?' class="ag"':'')+'>'+F(x.distintas)+'</td><td>'+pct(x.iguales,R.cmp.ambos)+'</td><td class="txt">'+x.det.slice(0,4).map(function(d){return E(d.clave)+': '+E(d.nueva)+' vs '+E(d.prod);}).join(' · ')+'</td></tr>';});
      h+='</tbody></table></div>';
      if(R.cmp.soloNueva.length||R.cmp.soloProd.length)h+='<p class="d">Solo en la carga nueva: '+E(R.cmp.soloNueva.slice(0,15).join(', '))+(R.cmp.soloNueva.length>15?'…':'')+' · Solo en producción: '+E(R.cmp.soloProd.slice(0,15).join(', '))+(R.cmp.soloProd.length>15?'…':'')+'</p>';
    }
    if(R.cc){
      var fila=function(t,o){return'<tr><td>'+t+'</td><td>'+F(o.ambos)+'</td><td>'+pct(o.est,o.ambos)+'</td><td>'+pct(o.dem,o.ambos)+'</td><td>'+pct(o.sug,o.ambos)+'</td></tr>';};
      h+='<h3>Cálculo del portal contra lo que publicó producción el '+R.fecha+'</h3><div class="scroll"><table><thead><tr><th>Cálculo de prueba con…</th><th>Claves</th><th>Mismo estatus</th><th>Misma demanda</th><th>Misma propuesta</th></tr></thead><tbody>'+
        fila('Los reportes nuevos',R.cc)+(R.cCtl?fila('El Detalle de producción (control)',R.cCtl):'')+'</tbody></table></div>';
      h+='<p class="d">El control corre el mismo cálculo de prueba con el Detalle que guardó producción. Lo que no coincide en el control viene de correrlo hoy (ventas, OCs o reglas que cambiaron después), no de los reportes. La diferencia entre los dos renglones es lo que cambia por usar los reportes.</p>';
      var M=Object.keys(R.cc.matriz).filter(function(k){var p=k.split(' → ');return p[0]!==p[1];}).sort(function(a,b){return R.cc.matriz[b]-R.cc.matriz[a];});
      if(M.length)h+='<p class="d"><b>Cambios de estatus</b> (producción → carga nueva): '+M.slice(0,10).map(function(k){return E(k)+' '+F(R.cc.matriz[k]);}).join(' · ')+'</p>';
    }
    h+='<div class="row" style="margin-top:10px"><button onclick="cdExcel()">⬇ Descargar diferencias (Excel)</button></div>';
    $('cd-res').innerHTML=h;
  }
  async function pintarPublicados(){
    var el=$('cd-pub');if(!el||PRODUCCION)return;
    try{var r=await sb.from('lab_carga_archivo').select('tipo,datos').in('tipo',['pub_dias','pub_estado']);if(r.error)throw r.error;
      var o={};(r.data||[]).forEach(function(x){o[x.tipo]=x.datos;});var fs=Object.keys((o.pub_dias&&o.pub_dias.fechas)||{}).sort().reverse(),act=o.pub_estado&&o.pub_estado.fecha;
      el.innerHTML=fs.length?'<p class="d"><b>Días publicados para las páginas de prueba:</b> '+fs.map(function(f){var x=o.pub_dias.fechas[f];return E(f)+(f===act?' <b>(el que se muestra)</b>':'')+' · '+F(x.n)+' claves <a href="#" onclick="cdQuitarPub(\''+f+'\');return false">quitar</a>';}).join(' &nbsp;|&nbsp; ')+'</p>':'<p class="d">Todavía no hay días publicados para las páginas de prueba.</p>';}
    catch(e){el.innerHTML='';}
  }
  window.cdQuitarPub=async function(f){
    if(!confirm('¿Quitar el cálculo publicado del '+f+'? Las páginas de prueba dejarán de mostrar ese día (si era el que se mostraba, vuelven a mostrar el del Excel maestro hasta que publiques otro).'))return;
    try{var r=await sb.from('lab_carga_archivo').select('tipo,datos').in('tipo',['pub_dias','pub_estado']);if(r.error)throw r.error;
      var o={};(r.data||[]).forEach(function(x){o[x.tipo]=x.datos;});
      var fs=Object.assign({},(o.pub_dias&&o.pub_dias.fechas)||{});delete fs[f];
      await sb.from('lab_carga_archivo').delete().eq('tipo','pub_foto_'+f);
      await sb.from('lab_carga_archivo').upsert({tipo:'pub_dias',nombre:'Cálculo de la Carga del día',filas:Object.keys(fs).length,datos:{fechas:fs},cargado_en:new Date().toISOString()},{onConflict:'tipo'});
      if(o.pub_estado&&o.pub_estado.fecha===f)await sb.from('lab_carga_archivo').delete().eq('tipo','pub_estado');
      pintarPublicados();
    }catch(e){alert('No se pudo quitar: '+(e.message||e));}
  };
  async function pintarHistorial(){
    pintarPublicados();
    try{var r=await sb.from('lab_carga_dia').select('fecha,resumen,creado_por').order('fecha',{ascending:false}).limit(30);if(r.error)throw r.error;
      var L=r.data||[];if(!L.length){$('cd-hist').innerHTML='<p class="d">Todavía no hay días comparados.</p>';return;}
      var c=function(o,k){if(k==='ex'&&o&&o.campos&&o.campos.exSis!=null)k='exSis';return o&&o.campos&&o.campos[k]!=null?F(o.campos[k]):'—';};
      $('cd-hist').innerHTML='<div class="scroll"><table><thead><tr><th>Fecha</th><th>Claves</th><th>Solo nueva / solo prod.</th><th>Existencia</th><th>BO</th><th>Comprador</th><th>Rotación</th><th>T. entrega</th><th>Objetivo</th><th>ABC</th><th>Mismo estatus</th><th>Misma propuesta</th><th>Control estatus / propuesta</th><th>Quién</th></tr></thead><tbody>'+
        L.map(function(x){var o=x.resumen||{};return'<tr><td>'+E(x.fecha)+'</td><td>'+F(o.claves)+'</td><td>'+(o.soloNueva!=null?F(o.soloNueva)+' / '+F(o.soloProd):'—')+'</td><td>'+c(o,'ex')+'</td><td>'+c(o,'bo')+'</td><td>'+c(o,'comprador')+'</td><td>'+c(o,'rot')+'</td><td>'+c(o,'te')+'</td><td>'+c(o,'obj')+'</td><td>'+c(o,'abc')+'</td><td>'+(o.calculo?pct(o.calculo.estatus,o.calculo.ambos):'—')+'</td><td>'+(o.calculo?pct(o.calculo.sugerencia,o.calculo.ambos):'—')+'</td><td>'+(o.control?pct(o.control.estatus,o.control.ambos)+' / '+pct(o.control.sugerencia,o.control.ambos):'—')+'</td><td class="txt">'+E(x.creado_por||'')+'</td></tr>';}).join('')+'</tbody></table></div><p class="d">Las columnas de Existencia a ABC son claves <b>distintas</b> contra el Excel maestro de ese día. En BO las diferencias son esperadas: el correcto es el de las OCs.</p>';}
    catch(e){$('cd-hist').innerHTML='<p class="d">El historial se guarda cuando corras lab_tablas_07.sql.</p>';}
  }
  window.cdExcel=function(){
    var R=CD.res;if(!R)return;var wb=XLSX.utils.book_new();
    var add=function(n,a){XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(a),n.slice(0,31));};
    var res=[['Dato','Iguales','Distintas']];if(R.cmp)Object.keys(R.cmp.campos).forEach(function(k){var x=R.cmp.campos[k];res.push([x.nombre,x.iguales,x.distintas]);});
    res.push([]);res.push(['Fecha del corte',R.fecha]);res.push(['Claves armadas',R.A.filas.length]);if(R.cmp){res.push(['Claves en producción',R.cmp.prod]);res.push(['Solo en la carga nueva',R.cmp.soloNueva.join(', ')]);res.push(['Solo en producción',R.cmp.soloProd.join(', ')]);}
    if(R.cc){res.push([]);res.push(['Cálculo','Claves','Mismo estatus','Misma demanda','Misma propuesta']);res.push(['Reportes nuevos',R.cc.ambos,R.cc.est,R.cc.dem,R.cc.sug]);if(R.cCtl)res.push(['Control (Detalle de producción)',R.cCtl.ambos,R.cCtl.est,R.cCtl.dem,R.cCtl.sug]);}
    res.push([]);res.push(['Variables']);Object.keys(R.cfg).forEach(function(k){if(k!=='exclusiones')res.push([k,Array.isArray(R.cfg[k])?R.cfg[k].join(', '):String(R.cfg[k])]);});
    res.push(['Exclusiones vigentes',C.vigentes(R.cfg,R.fecha).map(function(x){return x.tipo+' '+x.valor+' ('+x.motivo+')';}).join(' · ')]);
    add('Resumen',res);
    if(R.cmp)Object.keys(R.cmp.campos).forEach(function(k){var x=R.cmp.campos[k];if(!x.distintas)return;
      add(x.nombre,[['Clave','Descripción','Comprador','Carga nueva','Excel maestro']].concat(x.det.map(function(d){return[d.clave,d.nombre,d.comprador,d.nueva,d.prod];})));});
    if(R.cc&&R.cc.det.length)add('Cálculo distinto',[['Clave','Comprador','Estatus producción','Estatus carga nueva','Propuesta producción','Propuesta carga nueva','Demanda producción','Demanda carga nueva','Existencia producción','Existencia carga nueva','BO producción','BO carga nueva']].concat(R.cc.det.map(function(d){return[d.clave,d.comprador,d.estProd,d.estNueva,d.sugProd,d.sugNueva,d.demProd,d.demNueva,d.exProd,d.exNueva,d.boProd,d.boNueva];})));
    var sc=new Set(R.A.sinCompra);
    add('Detalle armado',[['Clave','Descripción','Marca','Unidad','ABC','Existencia (cálculo)','Existencia (sistema)','Unidad básica de venta','Piezas por unidad de venta','No completa 1 unidad de venta','Grupo','Subgrupo','Sub-sub-grupo','Comprador','Rotación','Por qué esa rotación','T. entrega','Objetivo','BO','Estatus compra','Estatus venta','Fuera de indicadores']].concat(R.A.filas.map(function(r){return[r.clave,r.nombre,r.marca,r.unidad,r.abc,r.ex,r.exSis,r.ubv||'',r.fBV,r.bajoBV?'Sí':'',r.grupo,r.subgrupo,r.subsub,r.comprador,r.rot,r.motivoRot||'',r.te,r.obj,r.bo,r.estC,r.estV,r.sinInd?'Sí':''];})));
    if(R.vrCmp&&R.vrCmp.length){var r1=function(x){return x==null?'':Math.round(x*100)/100;};
      add('Venta real',[['Clave','Descripción','Marca','Comprador','Rotación','Unidad','Existencia CEDI','BO CEDI','T. entrega','Objetivo','Demanda SANVER','Demanda venta real','Cambio %','Propuesta SANVER','Propuesta venta real','Diferencia','Estatus SANVER','Estatus venta real','Falta a tiendas para su base (pzs)','Existencia MF (pzs)','Número base MF (pzs)','Aplica venta real','Detalle']]
        .concat(R.vrCmp.filter(function(x){return x.ch;}).sort(function(a,b){return Math.abs((b.sb||0)-(b.sa||0))-Math.abs((a.sb||0)-(a.sa||0));}).map(function(x){return[x.c,x.n,x.m,x.comp,x.rot,x.u,x.ex,r1(x.bo),x.lt,x.pm,r1(x.Da),r1(x.Db),x.Da>0?Math.round((x.Db/x.Da-1)*1000)/10:'',x.sa,x.sb,(x.sb||0)-(x.sa||0),x.ea,x.eb,x.fT,r1(x.mfI),r1(x.mfB),x.vR?'sí':'no',x.nota];})));}
    XLSX.writeFile(wb,'Carga_del_dia_vs_produccion_'+R.fecha+'.xlsx');
  };
})();
if(document.getElementById('app')&&document.getElementById('app').style.display==='block')window.cdIniciar();
