
(function(){
  var box=document.querySelector(".compartir"); if(!box) return;
  var base=box.getAttribute("data-url"), texto=box.getAttribute("data-texto");
  var fecha=box.querySelector("input[type=date]"), wa=box.querySelector(".wa"), copiar=box.querySelector(".copiar"), aviso=document.querySelector(".entrega");
  function bonita(v){ var p=v.split("-"); var d=new Date(+p[0],+p[1]-1,+p[2]); return isNaN(d)?"":d.toLocaleDateString("es-DO",{weekday:"long",day:"numeric",month:"long"}); }
  var q=new URLSearchParams(location.search).get("entrega");
  if(q && /^\d{4}-\d{2}-\d{2}$/.test(q)){ if(fecha) fecha.value=q; if(aviso) aviso.textContent="📅 Entregar el "+bonita(q); }
  function enlace(){ return base+(fecha&&fecha.value?(base.indexOf("?")<0?"?":"&")+"entrega="+fecha.value:""); }
  function actualizar(){ var cuando=fecha&&fecha.value?" Entrega: "+bonita(fecha.value)+".":"";
    wa.href="https://wa.me/?text="+encodeURIComponent(texto+cuando+" "+enlace()); }
  if(fecha) fecha.addEventListener("change",actualizar);
  actualizar();
  copiar.addEventListener("click",function(){
    var l=enlace(); function ok(){ copiar.textContent="✓ Enlace copiado"; }
    if(navigator.clipboard){ navigator.clipboard.writeText(l).then(ok,function(){ prompt("Copia el enlace:",l); }); } else { prompt("Copia el enlace:",l); }
  });
})();
