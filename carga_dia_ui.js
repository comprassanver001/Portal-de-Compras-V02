// Portal de Compras V2 · AMBIENTE DE PRUEBAS · pantalla «Carga del día» de Admin (usa carga_dia.js)
// Lee los reportes, arma el día, corre el cálculo del portal sin guardar nada en producción y lo compara
// contra lo que producción calculó ese día con el Excel maestro. Solo escribe en tablas lab_carga_*.
(function(){
  'use strict';
  var C=window.CDIA;
  var CD=window.CD={D:{},arch:{},guard:{},cfg:C.cfg(null),cfgGuardada:C.cfg(null),tablas:true,res:null};
  var $=function(id){return document.getElementById(id);};
  var F=function(n){return Number(n||0).toLocaleString('es-MX');};
  var E=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var hoy=function(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  var quien=function(){return CD.autorizo||'';};
  var DIARIOS=['rp0308','rp0123','rp0116','rp0107'],PERIOD=['tiempos','rp0609'];
  // Reportes periódicos que en este ambiente se siguen tomando de lo cargado en producción
  var PROD=[
    {rep:'Plantilla de ventas mensuales (VENTAS_SANVER, VENTAS_MF, VENTAS_MAYOREO, VENTAS_MF_SUCURSALES, BASE DE NEGOCIO, CONVERSIONES)',frec:'mensual',cubre:'Venta acumulada por mes de cada clave: base de la demanda, red de tiendas, familias de temporada y conversiones',donde:'Se carga abajo en «1 · Ventas mensuales»',q:function(){return sb.from('plan_ventas').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'EXISTENCIAS_AL_… (Mas Ferre)',frec:'cada tercer día',cubre:'Existencia de tiendas por clave y por sucursal',q:function(){return sb.from('plan_inventario_mf').select('fecha_corte').limit(1);},k:'fecha_corte'},
    {rep:'BASE DE NEGOCIO (número base de Mas Ferre)',frec:'semanal',cubre:'Número base de cada clave en tiendas',q:function(){return sb.from('plan_mf_base').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'Base producción',frec:'cuando cambie (cada 1 o 2 meses)',cubre:'Insumos de cada producto que fabrica SANVER',q:function(){return sb.from('plan_config').select('actualizado_en').eq('id','base_produccion').limit(1);},k:'actualizado_en'},
    {rep:'Informacion_de_empaques (INNER / MASTER)',frec:'cuando cambie',cubre:'Empaques para redondear la propuesta',q:function(){return sb.from('plan_empaques').select('actualizado_en').order('actualizado_en',{ascending:false}).limit(1);},k:'actualizado_en'},
    {rep:'Claves sustituidas',frec:'cuando cambie la lista',cubre:'Clave vigente que suma la venta de sus claves anteriores',q:function(){return sb.from('plan_sustituciones').select('cargado_en').order('cargado_en',{ascending:false}).limit(1);},k:'cargado_en'},
    {rep:'Plantilla de venta diaria SANVER (mayoreo y distribución)',frec:'mensual',cubre:'Picos de venta y ritmo diario del pronóstico del laboratorio (el cálculo diario del portal no la usa)',q:function(){return sb.from('lab_venta_dia_mes').select('cargado_en').order('cargado_en',{ascending:false}).limit(1);},k:'cargado_en',donde:'Se carga en el Laboratorio → «Venta diaria»'}
  ];

  // ── Pantalla ──
  function pintarDiarias(){
    $('cd-dia').innerHTML=DIARIOS.map(function(id){var t=C.tipo(id),a=CD.arch[id];
      return'<tr><td><b>'+E(t.reporte)+'</b></td><td class="txt">'+E(t.cubre)+'</td><td class="txt">'+(a?E(a.nombre)+'<br><span class="d">'+F(a.n)+' filas'+(a.fecha?' · consulta '+a.fecha:'')+'</span>':'<span class="d">falta</span>')+'</td><td>'+(a?'<span class="ok">✓ listo</span>':id==='rp0107'?'<span class="d">opcional</span>':'<span class="no">pendiente</span>')+'</td></tr>';}).join('');
  }
  function pintarPeriodicas(){
    var h=PERIOD.map(function(id){var t=C.tipo(id),a=CD.arch[id],g=CD.guard[id];
      var est=a?'<span class="ok">✓ cargado ahora</span>'+(g&&g.guardado?' · guardado':''):g?'<span class="ok">✓ guardado</span> <span class="d">'+E(g.nombre||'')+' · '+String(g.cargado_en||'').slice(0,10)+(g.cargado_por?' · '+E(g.cargado_por):'')+' · '+F(g.filas)+' claves</span>':'<span class="no">falta</span>';
      return'<tr><td><b>'+E(t.reporte)+'</b></td><td>'+E(t.frec)+'</td><td class="txt">'+E(t.cubre)+'</td><td class="txt">'+est+'</td></tr>';}).join('');
    h+=PROD.map(function(p,i){return'<tr class="prod"><td><b>'+E(p.rep)+'</b></td><td>'+E(p.frec)+'</td><td class="txt">'+E(p.cubre)+'</td><td class="txt"><span class="d" id="cd-p'+i+'">…</span></td></tr>';}).join('');
    $('cd-per').innerHTML=h;
    PROD.forEach(function(p,i){p.q().then(function(r){var v=r.data&&r.data[0]&&r.data[0][p.k];var w=p.donde?p.donde+' · ':'';$('cd-p'+i).textContent=w+(v?'última carga del '+String(v).slice(0,10):'sin fecha de carga');}).catch(function(){$('cd-p'+i).textContent=p.donde||'Se usa la carga de producción';});});
  }
  // Variables
  var V=[
    ['estatus','lista','Estatus de compra que entran al cálculo (RP03-08)','Separados por coma. Hoy el Excel maestro usa L+, LS, PRUEBA e INSUMO PRODUCCION.'],
    ['soloTiempos','si','Solo claves que vienen en el archivo de tiempos','Una clave dada de alta que todavía no tiene tiempo de entrega ni objetivo no entra.'],
    ['exMin1','si','Existencia negativa o menor a 1 = 0',''],
    ['exEntero','si','Existencia redondeada al entero','Como el Detalle: los .5 se redondean al número par (120.5 → 120, 121.5 → 122). Sin esta opción se quedan los decimales.'],
    ['sucursales','lista','Sucursales de las OCs que cuentan (RP01-23)','El RP01-23 trae también REFACCIONES SANVER y PROVEEDORA DE OFICINAS.'],
    ['provFueraBO','lista','Proveedores cuyas OCs no cuentan en el BO','Por ejemplo OTROS INGRESOS (sobrantes). Vacío = cuentan todos, como hoy.'],
    ['edEnBO','si','Las OCs de entrega directa cuentan en el BO','Como hoy en el Detalle. El cálculo diario ya descuenta del BO del CEDI lo que va directo a tiendas.'],
    ['sinCompra','si','SIN COMPRA lo calcula el portal','Una clave es SIN COMPRA si no tiene OC, entrada, compra de entrega directa, existencia, BO ni venta SANVER en 12 meses. Sin esta opción se toma la rotación del archivo de tiempos.'],
    ['rotTrasCompra','opc','Rotación de una clave que ya tuvo su primera compra','',[['tiempos','La del archivo de tiempos'],['nuevos','NUEVOS durante los primeros días']]],
    ['diasNuevos','num','Días como NUEVOS después de la primera compra','Solo si arriba eliges NUEVOS.'],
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
  function pintarExcl(){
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
      c.exclusiones=(CD.cfg.exclusiones||[]).map(function(x){var y=Object.assign({},x);if(y.nueva){y.por=nom;y.en=ahora;delete y.nueva;}return y;});
      var r=await sb.from('lab_carga_config').upsert({id:'cargas',valor:c,actualizado_por:nom,actualizado_en:ahora},{onConflict:'id'});
      if(r.error)throw new Error(r.error.message+' (¿ya corriste lab_tablas_07.sql?)');
      try{await sb.from('lab_bitacora').insert({usuario:nom,accion:'CARGA_VARIABLES',detalle:{antes:CD.cfgGuardada,despues:c}});}catch(e){}
      CD.cfg=C.cfg(c);CD.cfgGuardada=C.cfg(c);CD.autorizo=nom;CD.cfgPor={por:nom,en:ahora};
      cdPinCerrar();pintarVars();$('cd-vmsg').textContent='✓ Variables guardadas, autorizó '+nom+'.';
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
        for(var j=0;j<hs.length;j++){var r=C.reconocer(hs[j].aoa);if(!r)continue;n++;
          var d=C.leer[r.id](hs[j].aoa,r.h),t=C.tipo(r.id);
          CD.D[r.id]=d;CD.arch[r.id]={nombre:f.name+(hs.length>1?' · hoja '+hs[j].nombre:''),n:d.n,fecha:C.fechaConsulta(hs[j].aoa,r.h.fila)};
          log.msg('   ✓ '+t.reporte+': '+F(d.n)+(r.id==='rp0116'||r.id==='rp0107'?' líneas':r.id==='rp0123'?' OCs':' claves')+(CD.arch[r.id].fecha?' · consulta del '+CD.arch[r.id].fecha:''));
          if(PERIOD.indexOf(r.id)>=0)await guardarPeriodico(r.id,d,f.name,CD.arch[r.id].fecha,log);}
        if(!n)log.msg('   ⚠️ No reconocí ninguno de los reportes en este archivo (revisa que sea el reporte tal como sale del sistema).','w');}
      catch(e){log.msg('   ❌ '+(e.message||e),'e');}}
    var fs=DIARIOS.map(function(id){return CD.arch[id]&&CD.arch[id].fecha;}).filter(Boolean).sort();
    if(fs.length&&!$('cd-fecha').dataset.manual)$('cd-fecha').value=fs[0];
    pintarDiarias();pintarPeriodicas();
    var falta=['rp0308','rp0123','rp0116'].filter(function(id){return!CD.arch[id];});
    log.msg(falta.length?'Faltan: '+falta.map(function(id){return C.tipo(id).reporte;}).join(', ')+'.':'✓ Ya están los reportes diarios. Revisa la fecha del corte y presiona «Procesar y comparar».');
  };
  async function guardarPeriodico(id,d,nombre,fecha,log){
    var rows=C.compactar(id,d);
    var r=await sb.from('lab_carga_archivo').upsert({tipo:id,nombre:nombre,fecha_reporte:fecha,filas:rows.length,datos:rows,cargado_por:quien()||null,cargado_en:new Date().toISOString()},{onConflict:'tipo'});
    if(r.error){log.msg('   ⚠️ No se guardó para los siguientes días ('+r.error.message+'). ¿Ya corriste lab_tablas_07.sql? Por ahora se usa en esta sesión.','w');return;}
    CD.guard[id]={tipo:id,nombre:nombre,fecha_reporte:fecha,filas:rows.length,cargado_por:quien(),cargado_en:new Date().toISOString(),guardado:true};
    log.msg('   💾 Guardado: los siguientes días se usa este archivo hasta que subas uno nuevo.');
  }

  // ── Iniciar (al entrar a Admin) ──
  window.cdIniciar=async function(){
    if(!$('cd-dia'))return;
    $('cd-fecha').value=hoy();
    pintarDiarias();
    try{var r=await sb.from('lab_carga_config').select('valor,actualizado_por,actualizado_en').eq('id','cargas').maybeSingle();if(r.error)throw r.error;if(r.data){CD.cfg=C.cfg(r.data.valor);CD.cfgPor={por:r.data.actualizado_por,en:r.data.actualizado_en};}}
    catch(e){CD.tablas=false;$('cd-sql').style.display='block';}
    CD.cfgGuardada=C.cfg(CD.cfg);pintarVars();
    try{var g=await sb.from('lab_carga_archivo').select('tipo,nombre,fecha_reporte,filas,datos,cargado_por,cargado_en');if(g.error)throw g.error;
      (g.data||[]).forEach(function(x){CD.guard[x.tipo]=x;if(!CD.D[x.tipo])CD.D[x.tipo]=C.expandir(x.tipo,x.datos);});}
    catch(e){CD.tablas=false;$('cd-sql').style.display='block';}
    pintarPeriodicas();
    try{var dd=await sb.from('dias_cargados').select('fecha').order('fecha',{ascending:false}).limit(8);$('cd-fprod').textContent=(dd.data||[]).length?'Días con Excel maestro en producción: '+dd.data.map(function(x){return String(x.fecha).slice(0,10);}).join(', '):'';}catch(e){}
    pintarHistorial();
  };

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
    try{(await todo(function(){return sb.from('plan_recepciones_real').select('clave,fecha').order('folio_rec').order('folio_oc').order('clave');})).forEach(function(r){var k=Number(r.clave);H.ent.add(k);pri(k,r.fecha);});}catch(e){}
    ctx.ed.forEach(function(m,k){if(Object.keys(m||{}).some(function(x){return Number(m[x])>0;}))H.ed.add(k);});
    var ms=[];for(var i=1;i<=12;i++)ms.push(P.ym(fecha.slice(0,7),-i));ms.push(fecha.slice(0,7));
    ctx.ventas.SANVER.forEach(function(m,k){if(ms.some(function(x){return Number(m[x])>0;}))H.venta.add(k);});
    (CD.D.rp0116?CD.D.rp0116.lineas:[]).forEach(function(l){H.oc.add(l.clave);pri(l.clave,l.fecha);});
    (CD.D.rp0107?CD.D.rp0107.entradas:[]).forEach(function(e){H.ent.add(e.clave);pri(e.clave,e.fecha);});
    log.msg('🧾 Historial para SIN COMPRA: '+F(H.oc.size)+' claves con OC · '+F(H.ent.size)+' con entrada · '+F(H.ed.size)+' con compra ED · '+F(H.venta.size)+' con venta SANVER en 12 meses.');
    return H;
  }
  function filasProd(det){
    var out=[],v=new Set();(det||[]).forEach(function(r){var k=P.clave(r.clave);if(k==null||v.has(k))return;v.add(k);
      out.push({clave:k,nombre:String(r.nombre||'').trim(),unidad:P.norm(r.unidad),grupo:String(r.grupo||'').trim(),marca:String(r.marca||'').trim(),comprador:P.norm(r.comprador),rot:P.norm(r.rotacion),
        lt:P.num(r.t_entrega),pm:P.num(r.obj_meses),ex:P.num(r.existencias)||0,bo:P.num(r.back_order)||0,estX:P.norm(r.estatus),abc:String(r.clasificacion||'').trim()});});
    return out;
  }
  window.cdProcesar=async function(){
    if(ocupado.cd)return;ocupado.cd=true;var btns=document.querySelectorAll('button');btns.forEach(function(b){b.disabled=true;});
    var log=L('cd');log.clear();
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
      var H=await historial(ctx,fecha,log);
      log.msg('🧩 Armando el día '+fecha+' con los reportes…');await pausa();
      var A=C.armar(CD.D,cfg,fecha,H);
      log.msg('   '+F(A.filas.length)+' claves · fuera por estatus '+F(A.fuera.estatus)+' · sin archivo de tiempos '+F(A.fuera.tiempos)+(A.fuera.excluida?' · excluidas '+A.fuera.excluida:'')+' · SIN COMPRA '+F(A.sinCompra.length));
      log.msg('   BO: '+F(A.boInfo.lineas)+' líneas con pendiente'+(A.boInfo.fueraSuc?' · '+F(A.boInfo.fueraSuc)+' de otras sucursales':'')+(A.boInfo.fueraProv?' · '+F(A.boInfo.fueraProv)+' de proveedores fuera':'')+(A.boInfo.fueraED?' · '+F(A.boInfo.fueraED)+' de entrega directa':'')+(A.boInfo.fueraOC?' · '+F(A.boInfo.fueraOC)+' de OCs excluidas':''));
      A.avisos.forEach(function(a){log.msg('⚠️ '+a,'w');});
      // Producción ese día
      log.msg('📥 Leyendo lo que producción guardó del Excel maestro del '+fecha+'…');
      var det=await todo(function(){return sb.from('detalle_diario').select('clave,nombre,marca,unidad,clasificacion,existencias,grupo,comprador,rotacion,t_entrega,obj_meses,estatus,back_order').eq('fecha',fecha).order('clave');});
      var cmp=det.length?C.comparar(A.filas,det):null;
      if(!det.length)log.msg('ℹ️ Producción no tiene Excel maestro del '+fecha+': se arma el día pero no hay contra qué comparar.','w');
      // Cálculo del portal sin guardar
      log.msg('⚙️ Calculando el portal con la carga nueva (no se guarda en producción)…');await pausa();
      var wb=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaDetalle(A)),'Detalle');
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaProductos(CD.D,A)),'Productos Incluidos en');
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(C.aoaOCs(CD.D,A)),'RP01-23 Ordenes de Compra');
      var filas=[].concat([...(P.detalle(wb).get(fecha)||new Map()).values()]);
      await baseProduccion(null,ctx,log);await leerOcTipo(log);
      try{ctx.boFrac=P.fracBoCEDI(P.ocLineas(wb),P.ocEncabezados(wb),await cargarSinED());}catch(e){log.msg('⚠️ BO de entregas directas: '+e.message,'w');}
      var ix=null;try{ix=(await sb.from('plan_publicacion').select('resumen').eq('id','dias').maybeSingle()).data;}catch(e){}
      var dias=Object.keys((ix&&ix.resumen&&ix.resumen.fechas)||{}).sort(),ant=dias.filter(function(d){return d<fecha;}).pop();
      ctx.prevEst=new Map();ctx.prevFecha=null;
      if(ant){try{var fa=await fotoDe(ant);ctx.prevEst=new Map((fa.claves||[]).map(function(r){return[Number(r.c),{est:r.est,eA:r.eA,eP:r.eP,eD:r.eD,eDx:!!r.eDx,nv:r.nv,xh:r.xh}];}));ctx.prevFecha=ant;log.msg('   Día anterior: '+ant+' (para el margen de riesgo y las rachas).');}catch(e){log.msg('⚠️ No se leyó la foto del '+ant+': '+(e.message||e),'w');}}
      var pex=ctx.primeraEx?new Map(ctx.primeraEx):null;
      primerasExistencias(ctx,filas,fecha);
      var resN=P.calcularDia(fecha,filas,ctx),foto=null,cc=null,cCtl=null;
      if(dias.indexOf(fecha)>=0){try{foto=(await fotoDe(fecha)).claves||[];}catch(e){log.msg('⚠️ No se leyó la foto de producción del '+fecha+': '+(e.message||e),'w');}}
      if(foto){
        cc=C.compararCalculo(resN,foto);
        // Control: el mismo cálculo de prueba con el Detalle que guardó producción. Mide cuánto cambia solo por correrlo hoy.
        if(det.length){ctx.primeraEx=pex;var fp=filasProd(det);primerasExistencias(ctx,fp,fecha);cCtl=C.compararCalculo(P.calcularDia(fecha,fp,ctx),foto);}
      }else log.msg('ℹ️ Producción no tiene cálculo publicado del '+fecha+': se compara solo lo que trae el Detalle.','w');
      CD.res={fecha:fecha,A:A,cmp:cmp,cc:cc,cCtl:cCtl,resN:resN,cfg:cfg,archivos:JSON.parse(JSON.stringify(CD.arch))};
      pintarRes();
      await guardarDia(log);
      log.msg('🎉 Listo. Nada se guardó en las tablas de producción.');
    }catch(e){log.msg('❌ '+(e.message||e),'e');}
    finally{ocupado.cd=false;btns.forEach(function(b){b.disabled=false;});}
  };
  function pct(a,b){if(!b)return'—';var x=Math.round(a/b*1000)/10;if(x===100&&a<b)x=99.9;return x+'%';}
  function resumen(R){
    var o={fecha:R.fecha,claves:R.A.filas.length,sinCompra:R.A.sinCompra.length,archivos:{},campos:{},calculo:null,control:null};
    Object.keys(R.archivos).forEach(function(k){o.archivos[k]={nombre:R.archivos[k].nombre,fecha:R.archivos[k].fecha,n:R.archivos[k].n};});
    if(R.cmp){o.prod=R.cmp.prod;o.ambos=R.cmp.ambos;o.soloNueva=R.cmp.soloNueva.length;o.soloProd=R.cmp.soloProd.length;Object.keys(R.cmp.campos).forEach(function(k){o.campos[k]=R.cmp.campos[k].distintas;});}
    if(R.cc)o.calculo={ambos:R.cc.ambos,estatus:R.cc.est,sugerencia:R.cc.sug,demanda:R.cc.dem};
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
    h+='<div class="kpi"><b>'+F(R.A.sinCompra.length)+'</b><span>claves SIN COMPRA</span></div></div>';
    if(R.cmp){
      h+='<h3>Lo que trae el Detalle: carga nueva contra Excel maestro del '+R.fecha+'</h3><div class="scroll"><table><thead><tr><th>Dato</th><th>Iguales</th><th>Distintas</th><th>% igual</th><th>Ejemplos</th></tr></thead><tbody>';
      Object.keys(R.cmp.campos).forEach(function(k){var x=R.cmp.campos[k];h+='<tr><td>'+E(x.nombre)+'</td><td>'+F(x.iguales)+'</td><td'+(x.distintas?' class="ag"':'')+'>'+F(x.distintas)+'</td><td>'+pct(x.iguales,R.cmp.ambos)+'</td><td class="txt">'+x.det.slice(0,4).map(function(d){return E(d.clave)+': '+E(d.nueva)+' vs '+E(d.prod);}).join(' · ')+'</td></tr>';});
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
  async function pintarHistorial(){
    try{var r=await sb.from('lab_carga_dia').select('fecha,resumen,creado_por').order('fecha',{ascending:false}).limit(30);if(r.error)throw r.error;
      var L=r.data||[];if(!L.length){$('cd-hist').innerHTML='<p class="d">Todavía no hay días comparados.</p>';return;}
      var c=function(o,k){return o&&o.campos&&o.campos[k]!=null?F(o.campos[k]):'—';};
      $('cd-hist').innerHTML='<div class="scroll"><table><thead><tr><th>Fecha</th><th>Claves</th><th>Solo nueva / solo prod.</th><th>Existencia</th><th>BO</th><th>Comprador</th><th>Rotación</th><th>T. entrega</th><th>Objetivo</th><th>ABC</th><th>Mismo estatus</th><th>Misma propuesta</th><th>Control estatus / propuesta</th><th>Quién</th></tr></thead><tbody>'+
        L.map(function(x){var o=x.resumen||{};return'<tr><td>'+E(x.fecha)+'</td><td>'+F(o.claves)+'</td><td>'+(o.soloNueva!=null?F(o.soloNueva)+' / '+F(o.soloProd):'—')+'</td><td>'+c(o,'ex')+'</td><td>'+c(o,'bo')+'</td><td>'+c(o,'comprador')+'</td><td>'+c(o,'rot')+'</td><td>'+c(o,'te')+'</td><td>'+c(o,'obj')+'</td><td>'+c(o,'abc')+'</td><td>'+(o.calculo?pct(o.calculo.estatus,o.calculo.ambos):'—')+'</td><td>'+(o.calculo?pct(o.calculo.sugerencia,o.calculo.ambos):'—')+'</td><td>'+(o.control?pct(o.control.estatus,o.control.ambos)+' / '+pct(o.control.sugerencia,o.control.ambos):'—')+'</td><td class="txt">'+E(x.creado_por||'')+'</td></tr>';}).join('')+'</tbody></table></div><p class="d">Las columnas de Existencia a ABC son claves <b>distintas</b> contra el Excel maestro de ese día.</p>';}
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
    add('Detalle armado',[['Clave','Descripción','Marca','Unidad','ABC','Existencia','Grupo','Subgrupo','Sub-sub-grupo','Comprador','Rotación','Por qué esa rotación','T. entrega','Objetivo','BO','Estatus compra','Estatus venta','Fuera de indicadores']].concat(R.A.filas.map(function(r){return[r.clave,r.nombre,r.marca,r.unidad,r.abc,r.ex,r.grupo,r.subgrupo,r.subsub,r.comprador,r.rot,r.motivoRot||'',r.te,r.obj,r.bo,r.estC,r.estV,r.sinInd?'Sí':''];})));
    XLSX.writeFile(wb,'Carga_del_dia_vs_produccion_'+R.fecha+'.xlsx');
  };
})();
if(document.getElementById('app')&&document.getElementById('app').style.display==='block')window.cdIniciar();
