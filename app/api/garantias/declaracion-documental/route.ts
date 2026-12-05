import { NextRequest, NextResponse } from "next/server"
import { db, tecnicoSesion } from "@/lib/garantias"
export const dynamic="force-dynamic"
export const runtime="nodejs"
const version="2026-12-05.1"
const texto="Declaro que no modificaré ni adulteraré credenciales o documentos emitidos por RENACLI, ni crearé o difundiré certificados no autorizados utilizando su nombre, logotipo o identificación institucional. No alteraré fechas, categorías, estados ni códigos de verificación, ni cederé mi matrícula a terceros. Los documentos auténticos podrán difundirse cuando esté autorizado. Los incumplimientos graves podrán dar lugar a suspensión preventiva inmediata ante indicios fundados, revisión del caso con derecho a descargo, baja definitiva si se comprueba el incumplimiento y acciones legales que correspondan. RENACLI conservará mi matrícula, versión, texto y fecha y hora de aceptación para acreditar mi declaración, sin publicación de estos datos."
const json=(d:unknown,status=200)=>NextResponse.json(d,{status,headers:{"Cache-Control":"private, no-store"}})
async function gestionar(req:NextRequest,aceptar:boolean){
 try{
  const t=await tecnicoSesion(req)
  if(!t)return json({ok:false},401)
  if(aceptar){
   const origin=req.headers.get("origin")
   if(!origin||new URL(origin).host!==req.headers.get("host")&&origin!==req.nextUrl.origin)return json({ok:false},403)
   const b=await req.json()
   if(b.acepto!==true||b.version!==version||b.texto!==texto)return json({ok:false},400)
   const {error}=await db().from("renacli_aceptaciones_documentales").upsert({matriculado_id:t.id,numero_matricula:t.numero_matricula,version,texto},{onConflict:"matriculado_id,numero_matricula,version",ignoreDuplicates:true})
   if(error)return json({ok:false},503)
  }
  const {data,error}=await db().from("renacli_aceptaciones_documentales").select("aceptado_en").eq("matriculado_id",t.id).eq("numero_matricula",t.numero_matricula).eq("version",version).maybeSingle()
  if(error)return json({ok:false},503)
  return json({ok:true,aceptado:!!data,version,texto,fecha:data?.aceptado_en||null})
 }catch{return json({ok:false},503)}
}
export async function GET(req:NextRequest){return gestionar(req,false)}
export async function POST(req:NextRequest){return gestionar(req,true)}
