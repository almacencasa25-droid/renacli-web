"use client"

import { usePathname, useSearchParams } from "next/navigation"

const secciones = [
  {label:"Matriculados",detalle:"Registro",href:"/administrador",id:"matriculados"},
  {label:"Pagos",detalle:"Cobros",href:"/administrador/pagos",id:"pagos",economia:true},
  {label:"Contabilidad",detalle:"Caja y socios",href:"/administrador/contabilidad",id:"contabilidad",economia:true},
  {label:"Comprobantes",detalle:"Constancias",href:"/administrador/comprobantes",id:"comprobantes",economia:true},
  {label:"Valores",detalle:"Tarifas",href:"/administrador/valores",id:"valores",economia:true},
  {label:"Trámites",detalle:"Notificaciones",href:"/administrador/comunicaciones",id:"comunicaciones",titulo:"Trámites, notificaciones y calificaciones"},
  {label:"Evaluaciones",detalle:"Exámenes",href:"/administrador/evaluaciones",id:"evaluaciones"},
  {label:"Garantías",detalle:"Instalaciones",href:"/administrador/garantias",id:"garantias"},
  {label:"Publicidad",detalle:"Novedades",href:"/administrador/novedades",id:"novedades"},
  {label:"Respuestas",detalle:"Automáticas",href:"/administrador/respuestas-automaticas",id:"respuestas-automaticas"},
  {label:"Configuración",detalle:"Ajustes",href:"/administrador?seccion=configuracion",id:"configuracion"},
]

export default function SolapasAdmin(){
  const pathname=usePathname()
  const params=useSearchParams()
  const raiz=pathname==="/administrador"||pathname==="/administrador/"
  const config=raiz&&(params.get("seccion")==="configuracion"||["config_guardada","config_error","logo_guardado","logo_error","icono_guardado","icono_error"].some(k=>params.has(k)))
  const segmento=pathname.split("/")[2]
  const activa=raiz?(config?"configuracion":"matriculados"):segmento
  if(!raiz&&!secciones.some(s=>s.id===segmento))return null

  function solapa(s:typeof secciones[number]){
    const selected=activa===s.id
    const estilo=s.economia
      ? selected?"border-emerald-800 bg-emerald-800 text-white shadow-[inset_0_3px_0_#6ee7b7]":"border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
      : selected?"border-[#0d5689] bg-white text-[#0d5689] shadow-[inset_0_3px_0_#0d5689]":"border-[#b4c6d4] bg-[#c8d8e4] text-slate-800 hover:bg-[#edf5fa]"
    return <a key={s.id} href={s.href} title={s.titulo||s.label+" · "+s.detalle} aria-current={selected?"page":undefined} className={"flex min-w-0 shrink-0 flex-col items-center justify-center rounded-t-lg border px-2.5 py-2 text-center no-underline transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-blue-700 "+estilo}>
      <span className="whitespace-nowrap text-[13px] font-bold leading-tight">{s.label}</span>
      <span className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-tight opacity-90">{s.detalle}</span>
    </a>
  }
  return <nav aria-label="Secciones de administración" className="sticky top-0 z-30 border-b-2 border-[#0d5689] bg-[#dce7ef] px-2 pt-2 shadow-sm sm:px-4 print:hidden">
    <div className="mx-auto max-w-[1500px]">
      <p className="px-1 pb-1 text-xs font-bold tracking-wide text-slate-600">RENACLI · ADMINISTRACIÓN</p>
      <div className="flex flex-wrap items-end gap-1 pb-0">
        {solapa(secciones[0])}
        <div role="group" aria-label="Gestión económica" className="flex max-w-full flex-wrap items-end gap-1 rounded-t-lg border-x-2 border-t-2 border-emerald-500 bg-emerald-50 px-1 pt-1">
          {secciones.filter(s=>s.economia).map(solapa)}
        </div>
        {secciones.filter(s=>s.id!=="matriculados"&&!s.economia).map(solapa)}
      </div>
    </div>
  </nav>
}
