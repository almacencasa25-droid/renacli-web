"use client"

import {useEffect,useState} from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { Menu, X } from "lucide-react"

const secciones = [
  {label:"Matriculados",detalle:"Registro",href:"/administrador",id:"matriculados"},
  {label:"Pendientes de cierre",detalle:"Altas guiadas",href:"/administrador/pendientes",id:"pendientes"},
  {label:"Pagos",detalle:"Cobros",href:"/administrador/pagos",id:"pagos",economia:true},
  {label:"Contabilidad",detalle:"Caja y socios",href:"/administrador/contabilidad",id:"contabilidad",economia:true},
  {label:"Comprobantes",detalle:"Constancias",href:"/administrador/comprobantes",id:"comprobantes",economia:true},
  {label:"Valores",detalle:"Tarifas",href:"/administrador/valores",id:"valores",economia:true},
  {label:"Empresas",detalle:"Instituciones",href:"/administrador/empresas",id:"empresas"},
  {label:"Trámites",detalle:"Notificaciones",href:"/administrador/comunicaciones",id:"comunicaciones",titulo:"Trámites, notificaciones y calificaciones"},
  {label:"Evaluaciones",detalle:"Exámenes",href:"/administrador/evaluaciones",id:"evaluaciones"},
  {label:"PDF emitidos",detalle:"Verificaciones",href:"/administrador/documentos-pdf",id:"documentos-pdf"},
  {label:"Certificados",detalle:"Solicitudes",href:"/administrador/certificados",id:"certificados"},
  {label:"Garantías",detalle:"Instalaciones",href:"/administrador/garantias",id:"garantias"},
  {label:"Publicidad",detalle:"Novedades",href:"/administrador/novedades",id:"novedades"},
  {label:"Respuestas",detalle:"Automáticas",href:"/administrador/respuestas-automaticas",id:"respuestas-automaticas"},
  {label:"Configuración",detalle:"Ajustes",href:"/administrador?seccion=configuracion",id:"configuracion"},
]

export default function SolapasAdmin(){
  const pathname=usePathname()
  const params=useSearchParams()
  const [alertas,setAlertas]=useState<{avisos:number;demorados:number;pendientes:Record<string,number>}|null>(null)
  const [errorAlertas,setErrorAlertas]=useState(false)
  const [menuAbierto,setMenuAbierto]=useState(false)
  useEffect(()=>{
    let activo=true,consultando=false
    async function consultar(){
      if(!activo||consultando||document.visibilityState!=="visible")return
      consultando=true
      try{const r=await fetch("/administrador/pagos/alertas",{cache:"no-store"});if(!r.ok)throw Error("No disponible");const d=await r.json();if(d.ok!==true||!Number.isInteger(d.avisos)||!Number.isInteger(d.demorados)||!d.pendientes||typeof d.pendientes!=="object"||!Object.values(d.pendientes).every(v=>typeof v==="number"&&Number.isInteger(v)&&v>=0))throw Error("No disponible");if(activo){setAlertas(d);setErrorAlertas(false)}}catch{if(activo)setErrorAlertas(true)}finally{consultando=false}
    }
    void consultar()
    const timer=window.setInterval(consultar,15000)
    document.addEventListener("visibilitychange",consultar)
    window.addEventListener("focus",consultar)
    return ()=>{activo=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",consultar);window.removeEventListener("focus",consultar)}
  },[])
  const raiz=pathname==="/administrador"||pathname==="/administrador/"
  const config=raiz&&(params.get("seccion")==="configuracion"||["config_guardada","config_error","logo_guardado","logo_error","icono_guardado","icono_error"].some(k=>params.has(k)))
  const segmento=pathname.split("/")[2]
  const activa=raiz?(config?"configuracion":"matriculados"):segmento
  if(!raiz&&!secciones.some(s=>s.id===segmento))return null
  const seccionActual=secciones.find(s=>s.id===activa)
  const hayPendientes=Boolean(alertas&&(alertas.avisos>0||alertas.demorados>0||Object.values(alertas.pendientes).some(n=>n>0)))

  function solapa(s:typeof secciones[number]){
    const selected=activa===s.id
    const familia=s.economia?"economia":s.id==="empresas"?"empresas":["matriculados","pendientes","comunicaciones"].includes(s.id)?"gestion":s.id==="evaluaciones"?"evaluacion":["documentos-pdf","certificados","garantias"].includes(s.id)?"documentos":"configuracion"
    const colores={
      economia:["#d1fae5","#065f46","#6ee7b7","#047857"],
      empresas:["#fef3c7","#92400e","#fcd34d","#b45309"],
      gestion:["#dbeafe","#1e3a8a","#93c5fd","#1d4ed8"],
      evaluacion:["#ede9fe","#5b21b6","#c4b5fd","#6d28d9"],
      documentos:["#ccfbf1","#115e59","#5eead4","#0f766e"],
      configuracion:["#e2e8f0","#334155","#cbd5e1","#475569"]
    } as const
    const [fondo,tinta,borde]=colores[familia]
    const cantidad=alertas?.pendientes[s.id]??0
    return <a key={s.id} href={s.href} onClick={()=>setMenuAbierto(false)} title={(s.titulo||s.label+" · "+s.detalle)+(cantidad>0?" · "+cantidad+" pendiente(s)":"")} aria-current={selected?"page":undefined} style={{backgroundColor:selected?"#000000":fondo,color:selected?"#ffffff":tinta,borderColor:selected?"#000000":borde,boxShadow:selected?"inset 0 3px 0 #ffffff55, 0 2px 7px #0f172a30":undefined}} className="group relative flex h-[64px] w-full min-w-0 flex-col items-center justify-center rounded-t-xl border px-1 py-2 text-center no-underline transition-all duration-200 ease-out motion-safe:hover:-translate-y-1 motion-safe:active:translate-y-0 hover:brightness-95 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 motion-reduce:transition-none">
      {cantidad>0&&<span aria-label={cantidad+" pendientes"} className="absolute -right-1 -top-2 z-10 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-white bg-red-600 px-1 text-[11px] font-extrabold leading-none text-white shadow-md tabular-nums">{cantidad>99?"99+":cantidad}</span>}
      <span className="w-full break-words text-xs lg:text-[clamp(10px,1.05vw,13px)] font-bold leading-tight">{s.label}</span>
      <span className="mt-0.5 w-full break-words text-[10px] lg:text-[clamp(9px,0.85vw,11px)] font-medium leading-tight opacity-90">{s.detalle}</span>
    </a>
  }
  return <nav aria-label="Secciones de administración" className="sticky top-0 z-30 border-b-2 border-[#0d5689] bg-[#dce7ef] px-2 pt-1 shadow-sm sm:px-4 lg:pt-2 print:hidden">
    <div className="mx-auto w-full">
      <div className="flex min-h-[48px] items-center justify-between gap-2 px-1 pb-1 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-600">RENACLI · ADMINISTRACIÓN</p>
          <p className="truncate text-sm font-extrabold text-[#1b3a6b]">{seccionActual?.label||"Panel"}</p>
        </div>
        <button type="button" aria-expanded={menuAbierto} aria-controls="admin-menu-secciones" onClick={()=>setMenuAbierto(v=>!v)} className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#1b3a6b] px-3 text-sm font-bold text-white shadow-sm hover:bg-[#254b85]">
          {menuAbierto?<X size={19} aria-hidden="true"/>:<Menu size={19} aria-hidden="true"/>}
          {menuAbierto?"Cerrar":"Menú"}
          {hayPendientes&&!menuAbierto&&<span className="size-2.5 rounded-full bg-red-500 ring-1 ring-white" aria-label="Hay pendientes en el menú"/>}
        </button>
      </div>
      <div id="admin-menu-secciones" className={(menuAbierto?"block":"hidden")+" max-h-[60dvh] overflow-y-auto overscroll-contain pb-2 lg:block lg:max-h-none lg:overflow-visible lg:pb-0"}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1"><p className="hidden text-xs font-bold tracking-wide text-slate-600 lg:block">RENACLI · ADMINISTRACIÓN</p><div className="flex w-full flex-wrap items-center gap-2 sm:w-auto" aria-label="Laboratorios de pruebas"><a href="https://test.renacli.com.ar/laboratorio/" target="_blank" rel="noopener noreferrer" className="flex-1 whitespace-nowrap rounded-lg border border-orange-700 bg-orange-600 px-4 py-3 text-center text-sm font-extrabold text-white shadow-sm hover:bg-orange-700 sm:flex-none">Laboratorio página</a><a href="https://test.renacli.com.ar/" target="_blank" rel="noopener noreferrer" className="flex-1 whitespace-nowrap rounded-lg border border-violet-700 bg-violet-700 px-4 py-3 text-center text-sm font-extrabold text-white shadow-sm hover:bg-violet-800 sm:flex-none">Laboratorio credencial</a></div></div>
      <div className="grid w-full grid-cols-2 gap-x-2 gap-y-3 px-1 pt-3 pb-2 sm:grid-cols-3 lg:grid-cols-5 lg:px-0 lg:pb-0 xl:grid-cols-[repeat(15,minmax(0,1fr))]">
        {secciones.map(solapa)}
      </div>
      {alertas&&(alertas.avisos>0||alertas.demorados>0)&&<div role="status" className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950"><span>{alertas.avisos>0&&`${alertas.avisos} transferencia(s) informada(s) para verificar. `}{alertas.demorados>0&&`${alertas.demorados} pago(s) pendiente(s) con plazo vencido. `}Revisá los avisos y acreditaciones. Las nuevas altas provisorias sin registro de pago se desvinculan al vencer el plazo.</span><a href="/administrador/pagos" className="font-bold underline">Revisar pagos</a></div>}
      {errorAlertas&&<p role="status" className="py-1 text-xs text-slate-700">No se pudieron actualizar los pendientes. Los últimos valores visibles pueden estar desactualizados.</p>}
      </div>
    </div>
  </nav>
}
