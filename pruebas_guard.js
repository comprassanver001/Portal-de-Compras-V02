// AMBIENTE DE PRUEBAS · protección de los datos de producción
// Este repositorio es una copia del Portal de Compras V2 conectada a las mismas bases de datos.
// Este archivo va primero en cada página y hace que la copia sea de SOLO LECTURA:
//   · se permite leer todo, iniciar sesión y verificar PIN
//   · se permite escribir solo en tablas del laboratorio (prefijo lab_)
//   · se bloquea cualquier otra escritura (tablas, funciones, archivos) y el envío a Telegram
//   · las páginas muestran el cálculo de la Carga del día (reportes del sistema) si está publicado; la franja deja ver el del Excel maestro
(function(){
  'use strict';
  var RPC_LECTURA=['cmp_verificar_pin','cmp_usuarios_con_pin'];
  var G=window.PRUEBAS={activo:true,bloqueados:[]};
  // Texto de la franja con el cálculo en uso (lo llama lab_aplicar.js)
  G.modo=function(t){G._modo=t;var s=document.getElementById('pruebas-modo');if(s)s.textContent='· '+t;};
  // ¿Se permite esta petición? Devuelve '' si sí, o el motivo si no.
  G.revisar=function(url,metodo){
    var m=String(metodo||'GET').toUpperCase(),u;
    try{u=new URL(url,location.href);}catch(e){return'';}
    if(/(^|\.)telegram\.org$/.test(u.hostname))return'envío a Telegram';
    if(!/\.supabase\.co$/.test(u.hostname))return'';
    if(m==='GET'||m==='HEAD'||m==='OPTIONS')return'';
    var p=u.pathname;
    if(p.indexOf('/auth/v1/')===0)return'';
    if(p.indexOf('/rest/v1/rpc/')===0){var f=p.slice(13).split('/')[0];return RPC_LECTURA.indexOf(f)>=0||f.indexOf('lab_')===0?'':'función '+f;}
    if(p.indexOf('/rest/v1/')===0){var t=p.slice(9).split('/')[0];return t.indexOf('lab_')===0?'':'escritura en la tabla '+t;}
    if(p.indexOf('/storage/v1/object/sign/')===0||p.indexOf('/storage/v1/object/list/')===0)return'';
    if(p.indexOf('/storage/v1/')===0)return'cambio de archivos guardados';
    return'escritura en la base de datos';
  };
  var aviso=function(motivo){
    G.bloqueados.push({cuando:new Date().toISOString(),motivo:motivo});
    try{
      var d=document.getElementById('pruebas-aviso');
      if(!d){d=document.createElement('div');d.id='pruebas-aviso';d.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483647;max-width:360px;background:#7a1f1f;color:#fff;font:13px/1.35 Arial,sans-serif;padding:10px 14px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.35)';(document.body||document.documentElement).appendChild(d);}
      d.textContent='Ambiente de pruebas: no se guardó ('+motivo+'). Los datos reales no cambian.';d.style.display='block';
      clearTimeout(G._t);G._t=setTimeout(function(){d.style.display='none';},6000);
    }catch(e){}
  };
  var f0=window.fetch;
  // ── Fuente de los datos que muestran las páginas de prueba ──
  // 'carga' (por defecto): el cálculo publicado con la Carga del día (reportes del sistema), guardado en lab_carga_archivo.
  // 'maestro': lo que publicó producción con el Excel maestro. Se cambia desde la franja.
  var LS=function(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch(e){return null;}};
  G.fuente=function(){return LS('pruebas_fuente')==='maestro'?'maestro':'carga';};
  G.produccion=false;   // la Carga del día lo prende mientras compara contra producción
  var hdrs=function(opc,entrada){var h={},src=(opc&&opc.headers)||(entrada&&typeof entrada!=='string'&&entrada.headers)||{};
    try{if(src instanceof Headers)src.forEach(function(v,k){h[k]=v;});else Object.keys(src).forEach(function(k){h[k]=src[k];});}catch(e){}
    var o={};Object.keys(h).forEach(function(k){if(/^(apikey|authorization)$/i.test(k))o[k]=h[k];});return o;};
  var labCache={};
  var labLeer=function(u,h,tipos){var key=tipos.join(',');if(labCache[key]&&Date.now()-labCache[key].t<60000)return labCache[key].p;
    var p=f0(u.origin+'/rest/v1/lab_carga_archivo?select=tipo,datos&tipo=in.('+tipos.map(encodeURIComponent).join(',')+')',{headers:h})
      .then(function(r){return r.ok?r.json():[];}).then(function(a){var o={};(a||[]).forEach(function(x){o[x.tipo]=x.datos;});return o;}).catch(function(){return{};});
    labCache[key]={t:Date.now(),p:p};return p;};
  var b64=function(t){var bin=atob(t),a=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a;};
  var resp=function(obj,unico){return new Response(JSON.stringify(unico?obj:[obj]),{status:200,headers:{'Content-Type':'application/json'}});};
  var marcar=function(f){G._fuenteFecha=f;var s=document.getElementById('pruebas-fuente');if(s)pintarFuente();};
  function interceptar(url,opc,entrada){
    if(G.fuente()!=='carga'||G.produccion)return null;
    var u;try{u=new URL(url,location.href);}catch(e){return null;}
    if(!/\.supabase\.co$/.test(u.hostname))return null;
    var h=hdrs(opc,entrada),acc=String((h&&opc&&opc.headers&&(opc.headers.Accept||opc.headers.accept))||'');
    try{var hh=(opc&&opc.headers instanceof Headers)?opc.headers.get('accept'):null;if(hh)acc=hh;}catch(e){}
    var unico=/vnd\.pgrst\.object/.test(acc);
    if(u.pathname==='/rest/v1/plan_publicacion'){
      var id=u.searchParams.get('id');
      if(id==='eq.estado')return labLeer(u,h,['pub_estado']).then(function(L){var e=L.pub_estado;if(!e)return f0(url,opc);marcar(e.fecha);
        return resp({id:'estado',fecha:e.fecha,ruta:'lab/estado.json.gz',version:String(e.version),resumen:e.resumen,en_riesgo:e.en_riesgo||[],actualizado_en:e.generado},unico);});
      if(id==='eq.dias')return Promise.all([labLeer(u,h,['pub_dias']),f0(url,opc).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;})]).then(function(x){
        var L=x[0],pr=x[1],fila=Array.isArray(pr)?pr[0]:pr;fila=fila||{id:'dias',ruta:'plan/dias/',resumen:{fechas:{}}};
        var fs=Object.assign({},(fila.resumen&&fila.resumen.fechas)||{},(L.pub_dias&&L.pub_dias.fechas)||{});
        var out=Object.assign({},fila,{resumen:{fechas:fs},fecha:Object.keys(fs).sort().pop()||fila.fecha});return resp(out,unico);});
      return null;}
    var m=u.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/|public\/)?respaldos\/(.+)$/);
    if(m){var ruta=decodeURIComponent(m[1]);
      if(ruta==='lab/estado.json.gz')return labLeer(u,h,['pub_estado']).then(function(L){var e=L.pub_estado;if(!e||!e.gz)return new Response('no existe',{status:404});return new Response(b64(e.gz),{status:200,headers:{'Content-Type':'application/octet-stream'}});});
      var d=ruta.match(/^plan\/dias\/(\d{4}-\d{2}-\d{2})\.json\.gz$/);
      if(d)return labLeer(u,h,['pub_dias']).then(function(L){if(!(L.pub_dias&&L.pub_dias.fechas&&L.pub_dias.fechas[d[1]]))return f0(url,opc);
        return labLeer(u,h,['pub_foto_'+d[1]]).then(function(F){var x=F['pub_foto_'+d[1]];if(!x||!x.gz)return f0(url,opc);return new Response(b64(x.gz),{status:200,headers:{'Content-Type':'application/octet-stream'}});});});
    }
    return null;
  }
  // Folios de entrada que no cuentan (RP01-24 guardado por la Carga del día + variable «Estatus de entrada que no cuentan»)
  G.entFuera=function(sb){if(G._entFuera)return G._entFuera;
    G._entFuera=Promise.all([sb.from('lab_carga_archivo').select('datos').eq('tipo','rp0124').maybeSingle(),sb.from('lab_carga_config').select('valor').eq('id','cargas').maybeSingle()]).then(function(x){
      var rows=(x[0].data&&x[0].data.datos)||[],cfg=(x[1].data&&x[1].data.valor)||{},est=(cfg.entradasFuera||['CANCELADO']).map(function(e){return String(e).trim().toUpperCase();}),s=new Set();
      rows.forEach(function(r){if(est.indexOf(String(r[1]||'').toUpperCase())>=0)s.add(Number(r[0]));});return s;}).catch(function(){return new Set();});
    return G._entFuera;};
  window.fetch=function(entrada,opc){
    var url=typeof entrada==='string'?entrada:(entrada&&entrada.url)||String(entrada);
    var met=(opc&&opc.method)||(entrada&&typeof entrada!=='string'&&entrada.method)||'GET';
    var motivo=G.revisar(url,met);
    if(motivo){aviso(motivo);
      return Promise.resolve(new Response(JSON.stringify({message:'Ambiente de pruebas: solo lectura ('+motivo+')',code:'PRUEBAS',details:null,hint:null}),{status:403,statusText:'Ambiente de pruebas',headers:{'Content-Type':'application/json'}}));}
    if(String(met).toUpperCase()==='GET'){var r=interceptar(url,opc,entrada);if(r)return r;}
    return f0.apply(this,arguments);
  };
  // Por si alguna página usa otra vía para enviar datos
  var x0=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(met,url){var motivo=G.revisar(url,met);if(motivo){aviso(motivo);throw new Error('Ambiente de pruebas: solo lectura ('+motivo+')');}return x0.apply(this,arguments);};
  if(navigator.sendBeacon){var b0=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(url){var motivo=G.revisar(url,'POST');if(motivo){aviso(motivo);return false;}return b0.apply(null,arguments);};}
  // Franja visible (solo en la página principal, no en cada pestaña interna)
  var franja=function(){
    if(window.top!==window.self||document.getElementById('pruebas-franja'))return;
    var d=document.createElement('div');d.id='pruebas-franja';
    d.style.cssText='position:sticky;top:0;z-index:2147483646;background:#b45309;color:#fff;font:bold 13px Arial,sans-serif;text-align:center;padding:5px 8px;letter-spacing:.3px';
    d.textContent='AMBIENTE DE PRUEBAS · datos reales en solo lectura · aquí nada se guarda en el portal de producción';
    var st=document.createElement('span');st.id='pruebas-modo';st.style.cssText='margin-left:10px;font-weight:normal;font-size:12px';d.appendChild(st);
    var sf=document.createElement('span');sf.id='pruebas-fuente';sf.style.cssText='margin-left:10px;font-weight:normal;font-size:12px';d.appendChild(sf);
    if(!/lab\.html$/.test(location.pathname)){var a=document.createElement('a');a.href='lab.html';a.target='_blank';a.textContent='Abrir el Laboratorio de pronóstico →';a.style.cssText='color:#fff;margin-left:14px;text-decoration:underline';d.appendChild(a);}
    document.body.insertBefore(d,document.body.firstChild);if(G._modo)G.modo(G._modo);pintarFuente();
  };
  function pintarFuente(){var s=document.getElementById('pruebas-fuente');if(!s)return;
    var c=G.fuente()==='carga';
    s.innerHTML='· Datos: '+(c?'<b>carga nueva con los reportes</b>'+(G._fuenteFecha?' del '+G._fuenteFecha:''):'<b>Excel maestro (producción)</b>')+' <a href="#" style="color:#fff;text-decoration:underline;margin-left:4px">ver '+(c?'con el Excel maestro':'con la carga nueva')+'</a>';
    s.querySelector('a').onclick=function(e){e.preventDefault();LS('pruebas_fuente',c?'maestro':'carga');location.reload();};}
  if(document.body)franja();else document.addEventListener('DOMContentLoaded',franja);
})();
