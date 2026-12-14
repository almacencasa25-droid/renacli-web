import {createHash} from "node:crypto"
import {dbEconomia} from "@/app/administrador/economia"
import {certificadoAcreditacion,obtenerFirmaInstitucional} from "@/lib/certificado-acreditacion"

export const VERSION_DISENO_CERTIFICADO=3
const tabla="renacli_certificados_acreditacion"
const campos="id,matriculado_id,numero_matricula,apellido_nombre,categoria_tecnica,especialidad,fecha_emision,fecha_inscripcion,fecha_vencimiento,codigo_documento,aprobado_en,pdf_base64,pdf_actual_base64,pdf_diseno_version,pdf_firma_revision,pdf_huellas_anteriores"

export async function certificadoParaDescargar(id:string,matriculadoId?:number){
 const db=dbEconomia()
 for(let intento=0;intento<3;intento++){
  let q=db.from(tabla).select(campos).eq("id",id).eq("estado","aprobado")
  if(matriculadoId!==undefined)q=q.eq("matriculado_id",matriculadoId)
  const {data:c,error}=await q.maybeSingle()
  if(error)throw Error("No se pudo recuperar el certificado.")
  if(!c?.pdf_base64||!c.aprobado_en||!c.codigo_documento)return {estado:"no_disponible" as const}
  const pago=await db.rpc("renacli_estado_pago_acceso",{p_id:c.matriculado_id})
  if(pago.error||typeof pago.data?.pendiente!=="boolean")throw Error("No se pudo verificar el pago.")
  if(pago.data.pendiente)return {estado:"pago_pendiente" as const}
  const habilitacion=await db.rpc("renacli_documentos_habilitados",{p_id:c.matriculado_id})
  if(habilitacion.error||typeof habilitacion.data!=="boolean")throw Error("No se pudo verificar la asignación.")
  if(!habilitacion.data)return {estado:"no_disponible" as const}
  const firma=await obtenerFirmaInstitucional()
  if(c.pdf_actual_base64&&c.pdf_diseno_version>=VERSION_DISENO_CERTIFICADO&&c.pdf_firma_revision===firma.revision)return {estado:"ok" as const,codigo:c.codigo_documento,pdf:Buffer.from(c.pdf_actual_base64,"base64")}
  const emitido=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(c.aprobado_en))
  const actualizado=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
  const pdf=await certificadoAcreditacion(c,c.codigo_documento,emitido,firma,actualizado)
  const huellas=new Set<string>(c.pdf_huellas_anteriores||[])
  if(c.pdf_actual_base64)huellas.add(createHash("sha256").update(Buffer.from(c.pdf_actual_base64,"base64")).digest("hex"))
  const {data:r,error:e}=await db.from(tabla).update({pdf_actual_base64:pdf.toString("base64"),pdf_diseno_version:VERSION_DISENO_CERTIFICADO,pdf_firma_revision:firma.revision,pdf_huellas_anteriores:[...huellas],pdf_diseno_actualizado_en:new Date().toISOString()}).eq("id",c.id).eq("estado","aprobado").eq("pdf_diseno_version",c.pdf_diseno_version).eq("pdf_firma_revision",c.pdf_firma_revision).select("id").maybeSingle()
  if(e)throw Error("No se pudo registrar la nueva versión.")
  if(r)return {estado:"ok" as const,codigo:c.codigo_documento,pdf}
 }
 throw Error("El certificado se está actualizando.")
}

export function respuestaCertificado(r:Awaited<ReturnType<typeof certificadoParaDescargar>>){
 if(r.estado!=="ok")return Response.json({error:r.estado==="pago_pendiente"?"Pago pendiente de acreditación. Certificado no disponible.":"Certificado no disponible."},{status:r.estado==="pago_pendiente"?403:404,headers:{"Cache-Control":"private, no-store"}})
 return new Response(Uint8Array.from(r.pdf).buffer,{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Certificado-RENACLI-'+r.codigo+'.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}})
}
