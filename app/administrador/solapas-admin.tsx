"use client"

import { usePathname, useSearchParams } from "next/navigation"

const secciones = [
  {label:"Matriculados",href:"/administrador",id:"matriculados"},
  {label:"Pagos",href:"/administrador/pagos",id:"pagos"},
  {label:"Comprobantes",href:"/administrador/comprobantes",id:"comprobantes"},
  {label:"Contabilidad",href:"/administrador/contabilidad",id:"contabilidad"},
  {label:"Valores",href:"/administrador/valores",id:"valores"},
  {label:"Trámites y calificaciones",href:"/administrador/comunicaciones",id:"comunicaciones"},
  {label:"Evaluaciones",href:"/administrador/evaluaciones",id:"evaluaciones"},
  {label:"Garantías",href:"/administrador/garantias",id:"garantias"},
  {label:"Publicidad y novedades",href:"/administrador/novedades",id:"novedades"},
  {label:"Respuestas automáticas",href:"/administrador/respuestas-automaticas",id:"respuestas-automaticas"},
  {label:"Configuración",href:"/administrador?seccion=configuracion",id:"configuracion"},
]

export default function SolapasAdmin(){
  const pathname=usePathname()
  const params=useSearchParams()
  const raiz=pathname==="/administrador"||pathname==="/administrador/"
  const config=raiz&&(params.get("seccion")==="configuracion"||["config_guardada","config_error","logo_guardado","logo_error","icono_guardado","icono_error"].some(k=>params.has(k)))
  const segmento=pathname.split("/")[2]
  const activa=raiz?(config?"configuracion":"matriculados"):segmento
  if(!raiz&&!secciones.some(s=>s.id===segmento))return null
  return <nav aria-label="Secciones de administración" className="sticky top-0 z-30 border-b-2 border-[#0d5689] bg-[#dce7ef] px-2 pt-2 shadow-sm sm:px-5 print:hidden">
    <div className="mx-auto max-w-[1500px]">
      <p className="px-1 pb-1 text-xs font-bold tracking-wide text-slate-600">RENACLI · ADMINISTRACIÓN</p>
      <div className="flex gap-1 overflow-x-auto pb-0" style={{scrollbarWidth:"thin"}}>
        {secciones.map(s=><a key={s.id} href={s.href} aria-current={activa===s.id?"page":undefined} className={"shrink-0 whitespace-nowrap rounded-t-lg border border-b-0 px-4 py-3 text-sm font-bold no-underline transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-blue-700 "+(activa===s.id?"border-[#0d5689] bg-white text-[#0d5689] shadow-[inset_0_3px_0_#0d5689]":"border-[#b4c6d4] bg-[#c8d8e4] text-slate-700 hover:bg-[#edf5fa] hover:text-[#0d5689]")}>{s.label}</a>)}
      </div>
    </div>
  </nav>
}
