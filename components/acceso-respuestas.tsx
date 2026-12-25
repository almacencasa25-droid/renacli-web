"use client"
import {useEffect,useState} from "react"
import {usePathname} from "next/navigation"
import {MessageCircle,X} from "lucide-react"
import RespuestasRapidas,{type RespuestaRapida} from "./respuestas-rapidas"
export type EtapaRespuesta="atencion"|"evaluacion"|"documentacion"|"vinculacion"|"pago"|"acreditacion"|"beneficios"
const etapas:Record<EtapaRespuesta,{titulo:string;codigos:string[]}>={
 atencion:{titulo:"Atención y requisitos",codigos:["sin-certificado","con-certificado","otra-matricula","aranceles","promocion","cuando-pagar","inicio","antiguedad","requisitos"]},
 evaluacion:{titulo:"Evaluación y próximos pasos",codigos:["solicitar-evaluacion","evaluacion-intentos","evaluacion-habilitada","evaluacion-error","evaluacion-aprobada","documentacion-evaluacion","cuando-pagar"]},
 documentacion:{titulo:"Documentación y fotografía",codigos:["documentacion-evaluacion","requisitos","foto-carnet","con-certificado","otra-matricula","disponibilidad-vinculacion"]},
 vinculacion:{titulo:"Instalación y vinculación",codigos:["instalar","clave-error","terminos","disponibilidad-vinculacion","cambio-telefono","cuando-pagar","abonar-app"]},
 pago:{titulo:"Solicitud de pago y comprobante",codigos:["abonar-app","enviar-comprobante","cuando-pagar","comprobante-recibido","pendiente","aranceles","promocion","terminos"]},
 acreditacion:{titulo:"Acreditación y entrega",codigos:["comprobante-recibido","acreditado","comprobante","terminos","bienvenida","credencial-fisica","documentos-app"]},
 beneficios:{titulo:"Credencial, garantías y consultas posteriores",codigos:["credencial-fisica","documentos-app","no-adulterar","garantia-marca","garantias","ampliacion","antiguedad","cambio-telefono","renovacion"]}
}
export default function AccesoRespuestas({items,error="",prueba=false,etapa,contexto="",barra=false,omitirPendientes=false}:{items:RespuestaRapida[];error?:string;prueba?:boolean;etapa?:EtapaRespuesta;contexto?:string;barra?:boolean;omitirPendientes?:boolean}){
 const pathname=usePathname()
 const actualEtapa=etapa||(pathname.includes("evaluacion")?"evaluacion":pathname.includes("/pagos")?"pago":pathname.includes("/pendientes")?"vinculacion":pathname.includes("comunicaciones")?"atencion":"documentacion")
 const config=etapas[actualEtapa]
 const [abierto,setAbierto]=useState(false),[inicial,setInicial]=useState(""),[version,setVersion]=useState(0)
 useEffect(()=>{setAbierto(false);setInicial("")},[pathname,actualEtapa,contexto])
 useEffect(()=>{if(!abierto)return;const cerrar=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!e.defaultPrevented)setAbierto(false)};window.addEventListener("keydown",cerrar);return()=>window.removeEventListener("keydown",cerrar)},[abierto])
 function abrir(codigo=""){setInicial(codigo);setVersion(v=>v+1);setAbierto(true)}
 const sugeridas=config.codigos.map(c=>items.find(x=>x.codigo===c)).filter((x):x is RespuestaRapida=>!!x).slice(0,4)
 if(omitirPendientes&&pathname==="/administrador/pendientes")return null
 return <>
 {barra&&<aside className="mb-4 rounded-xl border border-teal-200 bg-teal-50 p-3 text-slate-900"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-teal-800">Ayuda para responder</p><p className="font-bold text-teal-950">{config.titulo}</p></div><button type="button" onClick={()=>abrir()} className="rounded-lg bg-teal-700 px-3 py-2 font-bold text-white">Abrir respuestas</button></div>{sugeridas.length>0&&<div className="mt-2 flex flex-wrap gap-2">{sugeridas.map(x=><button key={x.codigo} type="button" onClick={()=>abrir(x.codigo)} className="rounded-md border border-teal-300 bg-white px-3 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100">{x.titulo}</button>)}</div>}</aside>}
 {!abierto&&<button type="button" onClick={()=>abrir()} className="fixed bottom-4 right-4 z-[70] inline-flex h-12 w-12 items-center justify-center gap-2 rounded-full border border-white/70 bg-teal-800 font-bold text-white shadow-lg hover:bg-teal-900 lg:h-auto lg:w-auto lg:px-4 lg:py-3" aria-label="Abrir respuestas rápidas sin salir del trámite" title="Respuestas rápidas"><MessageCircle size={21} aria-hidden="true"/><span className="hidden lg:inline">Respuestas rápidas</span></button>}
 {abierto&&<aside role="region" aria-label="Respuestas rápidas durante el trámite" className="fixed bottom-3 right-3 z-[80] w-[min(760px,calc(100vw-24px))] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl border border-teal-300 bg-slate-100 p-2 text-slate-900 shadow-2xl sm:p-3"><div className="sticky top-0 z-10 mb-2 flex items-start justify-between gap-2 rounded-xl bg-teal-900 p-3 text-white"><div><p className="font-bold">{config.titulo}</p><p className="text-xs text-teal-100">{contexto?contexto+" · ":""}Sin salir de la pantalla actual</p></div><button type="button" onClick={()=>setAbierto(false)} className="rounded-lg border border-white/50 p-2 hover:bg-teal-800" aria-label="Cerrar respuestas"><X size={20}/></button></div><RespuestasRapidas key={version} items={items} error={error} prueba={prueba} preferidas={config.codigos} inicial={inicial}/></aside>}
 </>
}
