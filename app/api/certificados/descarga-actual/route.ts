import {createHmac,timingSafeEqual} from "node:crypto"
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
  return respuestaCertificado(await certificadoParaDescargar(id,Number(matriculado)))
 }catch{return respuestaError(503)}
}
