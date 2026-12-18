import { NextRequest, NextResponse } from "next/server"
import { randomUUID } from "node:crypto"
import { autorizadoEconomia, dbEconomia } from "../../economia"
import { TABLA_INSTITUCIONES } from "@/lib/instituciones"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const BUCKET="renacli-planillas-instituciones",TABLE="renacli_planillas_institucionales"
const MIME="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const noCache={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
function volver(req:NextRequest,resultado:string){return NextResponse.redirect(new URL("/administrador/empresas?resultado="+resultado,req.url),303)}
export async function POST(req:NextRequest){
 if(!await autorizadoEconomia())return new Response("No autorizado",{status:401,headers:noCache})
 const origin=req.headers.get("origin"),host=req.headers.get("host")
 if(!origin||!host||new URL(origin).host!==host)return new Response("Solicitud no autorizada",{status:403,headers:noCache})
 let form:FormData
 try{form=await req.formData()}catch{return volver(req,"archivo")}
 const tipo=String(form.get("tipo")||""),observaciones=String(form.get("observaciones")||"").trim()
 let institucion=String(form.get("institucion")||"").trim(),institucionId:string|null=null
 const seleccion=String(form.get("institucion_id")||"")
 if(tipo==="recepcion"&&seleccion){
  if(!UUID.test(seleccion))return volver(req,"datos")
  const {data,error}=await dbEconomia().from(TABLA_INSTITUCIONES).select("id,nombre").eq("id",seleccion).maybeSingle()
  if(error||!data)return volver(req,"datos")
  institucion=data.nombre;institucionId=data.id
 }
 if(tipo==="revisar"){
  const id=String(form.get("id")||"")
  if(!UUID.test(id)||form.get("confirmar")!=="on")return volver(req,"datos")
  const {error,data}=await dbEconomia().from(TABLE).update({estado:"revisado",revisado_en:new Date().toISOString()}).eq("id",id).eq("tipo","recepcion").eq("estado","pendiente").select("id")
  return volver(req,error||!data?.length?"error":"revisado")
 }
 const archivo=form.get("archivo")
 if(!["plantilla","recepcion"].includes(tipo)||observaciones.length>1000||(tipo==="recepcion"&&(!institucion||institucion.length>200))||(tipo==="plantilla"&&form.get("confirmar")!=="on"))return volver(req,"datos")
 if(!(archivo instanceof File)||!archivo.name.toLowerCase().endsWith(".xlsx")||archivo.size<4||archivo.size>2097152)return volver(req,"archivo")
 const bytes=Buffer.from(await archivo.arrayBuffer())
 if(bytes.readUInt32LE(0)!==0x04034b50||!bytes.includes(Buffer.from("xl/workbook.xml"))||!bytes.includes(Buffer.from("[Content_Types].xml"))||bytes.includes(Buffer.from("vbaProject.bin")))return volver(req,"archivo")
 const id=randomUUID(),ruta=tipo+"/"+id+".xlsx"
 const nombre=archivo.name.replace(/[\x00-\x1f\x7f/\\]/g,"_").slice(0,200)
 const db=dbEconomia()
 const subido=await db.storage.from(BUCKET).upload(ruta,bytes,{contentType:MIME,upsert:false,cacheControl:"0"})
 if(subido.error)return volver(req,"error")
 const guardado=await db.from(TABLE).insert({id,tipo,institucion:tipo==="plantilla"?"RENACLI":institucion,institucion_id:institucionId,nombre_archivo:nombre,ruta,bytes:bytes.length,observaciones,estado:tipo==="plantilla"?"revisado":"pendiente"})
 if(guardado.error){await db.storage.from(BUCKET).remove([ruta]);return volver(req,"error")}
 return volver(req,tipo==="plantilla"?"plantilla":"cargado")
}
export async function GET(req:NextRequest){
 if(!await autorizadoEconomia())return new Response("No autorizado",{status:401,headers:noCache})
 const id=req.nextUrl.searchParams.get("id")||""
 if(!UUID.test(id))return new Response("Archivo inválido",{status:400,headers:noCache})
 const db=dbEconomia()
 const {data:registro,error}=await db.from(TABLE).select("ruta,nombre_archivo").eq("id",id).maybeSingle()
 if(error||!registro)return new Response("Archivo no encontrado",{status:404,headers:noCache})
 const {data,error:e}=await db.storage.from(BUCKET).download(registro.ruta)
 if(e||!data)return new Response("No se pudo descargar",{status:404,headers:noCache})
 return new Response(await data.arrayBuffer(),{headers:{...noCache,"Content-Type":MIME,"Content-Disposition":"attachment; filename=\"planilla-renacli.xlsx\"; filename*=UTF-8''"+encodeURIComponent(registro.nombre_archivo)}})
}
