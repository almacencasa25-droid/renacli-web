import type { Metadata } from "next"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { db,TABLE,esToken,estadoPublico,fecha } from "@/lib/garantias"

export const dynamic="force-dynamic"
export const metadata: Metadata={title:"Verificar garantía | RENACLI",robots:{index:false,follow:false},referrer:"no-referrer"}
export default async function Verificar({params}:{params:Promise<{token:string}>}){
 const {token}=await params
 let r:any=null,problema=false
 if(esToken(token)){try{const {data,error}=await db().from(TABLE).select("codigo,matricula,tecnico,modalidad,estado,fecha_instalacion,vence,registrado_en,datos,motivo_anulacion,anulado_en,anulado_por").eq("token",token).maybeSingle();if(error)problema=true;else r=data}catch{problema=true}}
 const estado=r?estadoPublico(r):""
 const valido=estado==="Garantía vigente"
 return <div className="min-h-dvh flex flex-col bg-slate-50"><SiteHeader/><main className="flex-1 px-4 py-10"><section className="mx-auto max-w-xl rounded-2xl border bg-white p-6 shadow-sm sm:p-8 space-y-5">
 <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Verificación de garantía de instalación</p>
 {!r?<><h1 className="text-2xl font-bold text-red-700">{problema?"Verificación no disponible":"Certificado no encontrado"}</h1><p className="text-sm">Verificá que el enlace sea correcto o intentá nuevamente.</p></>:<>
 <div className={"rounded-xl border p-5 "+(valido?"border-green-200 bg-green-50 text-green-800":r.estado==="pendiente"?"border-amber-200 bg-amber-50 text-amber-900":"border-red-200 bg-red-50 text-red-800")}><p className="text-xs font-bold uppercase">Estado del documento</p><h1 className="mt-1 text-2xl font-bold">{estado}</h1><p className="mt-2 text-sm">{r.estado==="pendiente"?"Formulario emitido, pendiente de cargar el documento firmado.":r.estado==="anulada"?(r.anulado_por==="tecnico"?"El técnico responsable registró la anulación.":"El certificado fue anulado administrativamente.")+" El registro no extingue derechos legales del consumidor.":valido?"Certificado registrado, dentro del período de 12 meses.":"Finalizó el período de 12 meses indicado en el certificado."}</p></div>
 <dl className="divide-y text-sm">{[["Certificado",r.codigo],["Técnico",r.tecnico?.nombre],["Matrícula",r.matricula],["Matrícula al emitir","Vigente"],["Modalidad",r.modalidad==="manual"?"Manual":"Digital"],["Marca y modelo",[r.datos?.marca,r.datos?.modelo].filter(Boolean).join(" ")],["Fecha de instalación",fecha(r.fecha_instalacion)],["Fin de garantía",fecha(r.vence)],["Garantía","12 meses"],["Motivo de anulación",r.estado==="anulada"?r.motivo_anulacion||"Anulación administrativa":""],["Fecha de anulación",r.estado==="anulada"?fecha(r.anulado_en):""]].filter(([,v])=>v).map(([l,v])=><div key={l} className="flex items-start justify-between gap-4 py-3"><dt className="text-slate-500">{l}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>
 {r.estado==="registrada"&&<a href={"/api/garantias?token="+token+"&pdf=copia"} className="block w-full rounded-lg bg-[#1b3a6b] px-5 py-4 text-center font-semibold text-white">Descargar copia del certificado</a>}
 <p className="text-xs text-slate-500">{r.modalidad==="manual"?"El registro acredita la recepción de la fotografía declarada por el técnico, no una revisión de las firmas. Conservar el original firmado.":"Documento registrado electrónicamente. La firma sobre pantalla es una firma electrónica, no una firma digital certificada."} RENACLI no garantiza la instalación ni sustituye la garantía del fabricante.</p>
 </>}
 <Link href="/" className="block text-center text-sm font-semibold text-[#1b3a6b] underline">Volver a RENACLI</Link></section></main><SiteFooter/></div>
}
