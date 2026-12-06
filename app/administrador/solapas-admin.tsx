"use client"

import {useEffect,useState} from "react"
import { usePathname, useSearchParams } from "next/navigation"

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
  const [alertas,setAlertas]=useState<{avisos:number;demorados:number}|null>(null)
  const [errorAlertas,setErrorAlertas]=useState(false)
  useEffect(()=>{
    let activo=true,consultando=false
    async function consultar(){
      if(!activo||consultando||document.visibilityState!=="visible")return
      consultando=true
      try{const r=await fetch("/administrador/pagos/alertas",{cache:"no-store"});if(!r.ok)throw Error("No disponible");const d=await r.json();if(d.ok!==true||!Number.isInteger(d.avisos)||!Number.isInteger(d.demorados))throw Error("No disponible");if(activo){setAlertas(d);setErrorAlertas(false)}}catch{if(activo)setErrorAlertas(true)}finally{consultando=false}
    }
    void consultar()
    const timer=window.setInterval(consultar,30000)
    document.addEventListener("visibilitychange",consultar)
    window.addEventListener("focus",consultar)
    return ()=>{activo=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",consultar);window.removeEventListener("focus",consultar)}
  },[])
  const raiz=pathname==="/administrador"||pathname==="/administrador/"
  const config=raiz&&(params.get("seccion")==="configuracion"||["config_guardada","config_error","logo_guardado","logo_error","icono_guardado","icono_error"].some(k=>params.has(k)))
  const segmento=pathname.split("/")[2]
  const activa=raiz?(config?"configuracion":"matriculados"):segmento
  if(!raiz&&!secciones.some(s=>s.id===segmento))return null

  function solapa(s:typeof secciones[number]){
    const selected=activa===s.id
    const estilo=s.id==="pendientes"
      ? selected?"border-violet-800 bg-violet-800 text-white":"border-violet-300 bg-violet-100 text-violet-950 hover:bg-violet-200"
      : s.id==="empresas"
      ? selected?"border-amber-800 bg-amber-700 text-white shadow-[inset_0_3px_0_#fcd34d]":"border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200"
      : s.economia
      ? selected?"border-emerald-800 bg-emerald-800 text-white shadow-[inset_0_3px_0_#6ee7b7]":"border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
      : selected?"border-[#0d5689] bg-white text-[#0d5689] shadow-[inset_0_3px_0_#0d5689]":"border-[#b4c6d4] bg-[#c8d8e4] text-slate-800 hover:bg-[#edf5fa]"
    return <a key={s.id} href={s.href} title={s.titulo||s.label+" · "+s.detalle} aria-current={selected?"page":undefined} className={"flex h-[58px] w-full min-w-0 flex-col items-center justify-center rounded-t-lg border px-0.5 py-1.5 text-center no-underline transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-blue-700 "+estilo}>
      <span className="w-full break-words text-[clamp(10px,1.05vw,13px)] font-bold leading-tight">{s.label}</span>
      <span className="mt-0.5 w-full break-words text-[clamp(9px,0.85vw,11px)] font-medium leading-tight opacity-90">{s.detalle}</span>
    </a>
  }
  return <nav aria-label="Secciones de administración" className="sticky top-0 z-30 border-b-2 border-[#0d5689] bg-[#dce7ef] px-2 pt-2 shadow-sm sm:px-4 print:hidden">
    <div className="mx-auto w-full">
      <p className="px-1 pb-1 text-xs font-bold tracking-wide text-slate-600">RENACLI · ADMINISTRACIÓN</p>
      <div className="grid w-full grid-cols-3 gap-1 pb-0 sm:grid-cols-6 lg:grid-cols-[repeat(14,minmax(0,1fr))]">
        {secciones.map(solapa)}
      </div>
      {alertas&&(alertas.avisos>0||alertas.demorados>0)&&<div role="status" className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950"><span>{alertas.avisos>0&&`${alertas.avisos} transferencia(s) informada(s) para verificar. `}{alertas.demorados>0&&`${alertas.demorados} pago(s) pendiente(s) hace más de 24 horas. `}Revisión administrativa: no se suspenden automáticamente.</span><a href="/administrador/pagos" className="font-bold underline">Revisar pagos</a></div>}
      {errorAlertas&&<p role="status" className="py-1 text-xs text-slate-700">No se pudo actualizar el control de alertas de pagos.</p>}
    </div>
  </nav>
}
