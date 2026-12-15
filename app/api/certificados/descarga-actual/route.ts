import {createHmac,timingSafeEqual} from "node:crypto"
import {dbEconomia} from "@/app/administrador/economia"
import {certificadoParaDescargar,respuestaCertificado} from "@/lib/certificado-acreditacion-descarga"
export const dynamic="force-dynamic"
export const runtime="nodejs"
const respuestaError=(status:number)=>Response.json({error:"No se pudo descargar el certificado."},{status,headers:{"Cache-Control":"private, no-store"}})
export async function POST(req:Request){
 try{
  const secret=process.env.SUPABASE_SECRET_KEY
  if(!secret)return respuestaError(503)
  const id=req.headers.get("x-renacli-certificado")||"", matriculado=req.headers.get("x-renacli-matriculado")||"", ts=req.headers.get("x-renacli-ts")||"", firma=req.headers.get("x-renacli-firma")||""
  if(!/^[0-9a-f-]{36}$/i.test(id)||!/^\d{1,15}$/.test(matriculado)||!Number.isSafeInteger(Number(matriculado))||Number(matriculado)<=0||!/^\d{13}$/.test(ts)||Math.abs(Date.now()-Number(ts))>60000||! /^[a-f0-9]{64}$/.test(firma))return respuestaError(403)
  const esperada=createHmac("sha256",secret).update("renacli:certificado-descarga:v1:"+id+":"+matriculado+":"+ts).digest("hex")
  if(!timingSafeEqual(Buffer.from(firma,"hex"),Buffer.from(esperada,"hex")))return respuestaError(403)
  const db=dbEconomia()
  const {data:actual,error:consulta}=await db.from("renacli_certificados_acreditacion").select("descargado_en").eq("id",id).eq("matriculado_id",Number(matriculado)).maybeSingle()
  if(consulta)return respuestaError(503)
  if(!actual)return respuestaError(404)
  const consumido=()=>Response.json({error:"Esta autorización ya fue utilizada o dejó de estar disponible. Solicitá otro certificado.",estado:"descargado"},{status:409,headers:{"Cache-Control":"private, no-store"}})
  if(actual.descargado_en)return consumido()
  const preparado=await certificadoParaDescargar(id,Number(matriculado))
  if(preparado.estado!=="ok")return respuestaCertificado(preparado)
  // Preparar bytes antes de consumir. La actualización atómica impide
  // dos entregas simultáneas incluso con sesiones o pestañas distintas.
  const respuesta=respuestaCertificado(preparado)
  const {data:entrega,error}=await db.rpc("renacli_consumir_certificado",{p_id:Number(matriculado),p_certificado:id,p_codigo:preparado.codigo})
  if(error)return respuestaError(503)
  if(entrega!==true)return consumido()
  return respuesta
 }catch{return respuestaError(503)}
}
