import {authEconomia,dbEconomia,fechaCorta,th,td,boton} from "../economia"
import {redirect} from "next/navigation"
import {randomBytes} from "node:crypto"
import {certificadoAcreditacion,obtenerFirmaInstitucional} from "@/lib/certificado-acreditacion"
export const dynamic="force-dynamic"
export const metadata={title:"Solicitudes de certificados RENACLI",robots:{index:false,follow:false}}
const tabla="renacli_certificados_acreditacion"
async function resolver(f:FormData){
 "use server"
 await authEconomia()
 const id=String(f.get("id")||""),accion=String(f.get("accion")||"")
 if(!/^[0-9a-f-]{36}$/i.test(id)||!["aprobar","rechazar","reabrir"].includes(accion))redirect("/administrador/certificados?resultado=invalido")
 const db=dbEconomia()
 let resultado="error"
 try{
  const {data:c,error}=await db.from(tabla).select("id,matriculado_id,numero_matricula,apellido_nombre,categoria_tecnica,especialidad,fecha_emision,fecha_vencimiento,estado").eq("id",id).maybeSingle()
  if(error||!c)throw Error()
  if(accion==="rechazar"||accion==="reabrir"){
   const anterior=accion==="rechazar"?"solicitado":"rechazado"
   const {data:r,error:e}=await db.from(tabla).update({estado:accion==="rechazar"?"rechazado":"solicitado"}).eq("id",id).eq("estado",anterior).select("id").maybeSingle()
   resultado=e||!r?"error":"ok"
  }else if(c.estado==="solicitado"){
   const {data:m,error:em}=await db.from("matriculados").select("numero_matricula,apellido_nombre,estado,fecha_emision,fecha_ultima_acreditacion,fecha_vencimiento,categoria_tecnica,especialidad").eq("id",c.matriculado_id).maybeSingle()
   const pago=await db.rpc("renacli_estado_pago_acceso",{p_id:c.matriculado_id})
   const habilitacion=await db.rpc("renacli_documentos_habilitados",{p_id:c.matriculado_id})
   const hoy=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
   if(pago.error||typeof pago.data?.pendiente!=="boolean"){resultado="error"}else if(pago.data.pendiente){resultado="pago_pendiente"}else if(habilitacion.error||habilitacion.data!==true){resultado="desactualizado"}else if(em||!m||m.estado!=="vigente"||m.numero_matricula!==c.numero_matricula||m.fecha_vencimiento!==c.fecha_vencimiento||m.fecha_vencimiento<hoy||(m.fecha_ultima_acreditacion||m.fecha_emision)!==c.fecha_emision||(m.categoria_tecnica||"base")!==c.categoria_tecnica){resultado="desactualizado"}
   else{
    const codigo="RPDF-"+randomBytes(8).toString("hex").toUpperCase(),ahora=new Date().toISOString()
    const nombre=m.apellido_nombre||c.apellido_nombre,especialidad=m.especialidad||c.especialidad
    const firma=await obtenerFirmaInstitucional()
    const pdf=await certificadoAcreditacion({...c,apellido_nombre:nombre,especialidad,fecha_inscripcion:m.fecha_emision},codigo,hoy,firma)
    const {data:r,error:e}=await db.from(tabla).update({estado:"aprobado",codigo_documento:codigo,aprobado_en:ahora,pdf_base64:pdf.toString("base64"),pdf_actual_base64:pdf.toString("base64"),pdf_diseno_version:3,pdf_firma_revision:firma.revision,fecha_inscripcion:m.fecha_emision,apellido_nombre:nombre,especialidad}).eq("id",id).eq("estado","solicitado").select("id").maybeSingle()
    resultado=e||!r?"error":"ok"
   }
  }
 }catch{resultado="error"}
 redirect("/administrador/certificados?resultado="+resultado)
}
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string}>}){
 await authEconomia()
 const {resultado}=await searchParams
 const {data,error}=await dbEconomia().from(tabla).select("id,numero_matricula,apellido_nombre,categoria_tecnica,fecha_vencimiento,estado,solicitado_en,aprobado_en,codigo_documento,descargado_en").order("solicitado_en",{ascending:false}).limit(500)
 const filas=(data||[]).sort((a,b)=>Number(b.estado==="solicitado")-Number(a.estado==="solicitado"))
 return <main className="min-h-screen bg-slate-100 p-4 sm:p-6"><div className="mx-auto max-w-7xl space-y-4"><header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Certificados de acreditación</h1><p>Solicitudes de certificado vertical A4 sin fotografía. La aprobación genera el PDF institucional con QR y código propio; no reemplaza la credencial horizontal. Cada autorización permite una sola descarga desde la app. Administración conserva el acceso al historial.</p><a href="/administrador/certificados/firma" className="mt-3 inline-block rounded-lg bg-white px-4 py-2 font-bold text-[#173b65]">Configurar firma institucional</a></header>
 <div className="rounded-xl border bg-white p-4 font-semibold">Pendientes: {filas.filter(c=>c.estado==="solicitado").length} · Disponibles: {filas.filter(c=>c.estado==="aprobado"&&!c.descargado_en).length} · Entregados: {filas.filter(c=>!!c.descargado_en).length}</div>
 {resultado&&<p role="status" className="rounded-lg bg-white p-3">{resultado==="ok"?"Operación registrada.":resultado==="pago_pendiente"?"Pago pendiente de acreditación. No se puede autorizar el certificado hasta regularizarlo.":resultado==="desactualizado"?"La matrícula ya no coincide con la solicitud o no está vigente.":"No se completó la operación. Revisá el registro y el logotipo institucional."}</p>}
 {error?<p className="text-red-800">No se pudieron cargar las solicitudes.</p>:<div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[850px]"><thead><tr>{["Matrícula / titular","Categoría","Solicitado","Vence","Estado","Acciones"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{filas.length===0?<tr><td colSpan={6} className={td}>No hay solicitudes.</td></tr>:filas.map(c=><tr key={c.id}><td className={td}><strong>{c.numero_matricula}</strong><p>{c.apellido_nombre}</p></td><td className={td}>{c.categoria_tecnica}</td><td className={td}>{fechaCorta(c.solicitado_en)}</td><td className={td}>{fechaCorta(c.fecha_vencimiento)}</td><td className={td+(c.estado==="aprobado"?" text-green-800":c.estado==="solicitado"?" text-amber-800":" text-red-800")}>{c.estado==="solicitado"?"Pendiente":c.estado==="aprobado"?(c.descargado_en?"Entregado":"Disponible · 1 descarga"):"Rechazado"}{c.descargado_en&&<p className="text-xs text-slate-600">{new Date(c.descargado_en).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}</p>}</td><td className={td}>{c.estado==="aprobado"?<div className="flex flex-wrap gap-3"><a className="font-bold text-blue-800 underline" href={"/administrador/certificados/"+c.id+"/archivo"}>Descargar PDF</a><a className="text-blue-800 underline" href={"/verificar-documento/"+c.codigo_documento}>Verificar</a></div>:<form action={resolver} className="flex gap-2"><input type="hidden" name="id" value={c.id}/>{c.estado==="solicitado"?<><button name="accion" value="aprobar" className="rounded-lg bg-green-700 px-3 py-2 font-bold text-white">Autorizar y generar</button><button name="accion" value="rechazar" className="rounded-lg bg-red-700 px-3 py-2 font-bold text-white">Rechazar</button></>:<button name="accion" value="reabrir" className={boton}>Reabrir solicitud</button>}</form>}</td></tr>)}</tbody></table></div>}
 </div></main>
}
