import { NextRequest, NextResponse } from "next/server"
import { db, admin, hoy } from "@/lib/garantias"
export const dynamic="force-dynamic"
export const runtime="nodejs"
const TABLE="renacli_novedades",credencial="https://renacli-credencial.vercel.app"
const fields="id,titulo,etiqueta,mensaje,boton,enlace,color,imagen,destino,frecuencia,activo,desde,hasta,creado_en,actualizado_en"
function json(d:unknown,status=200){return NextResponse.json(d,{status,headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":credencial,"Vary":"Origin"}})}
function fecha(v:unknown){if(v===null||v==="")return null;if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error("Fecha inválida");const d=new Date(v+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw Error("Fecha inválida");return v}
function texto(v:unknown,max:number){return typeof v==="string"?v.trim().slice(0,max):""}
function uuid(v:unknown){return typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}
export async function GET(req:NextRequest){
 try{
 const destino=req.nextUrl.searchParams.get("destino")
 if(req.nextUrl.searchParams.get("admin")==="1"){
 if(!admin(req))return json({error:"Acceso no autorizado"},403)
 const {data,error}=await db().from(TABLE).select(fields).order("creado_en",{ascending:false});if(error)throw error;return json({avisos:data||[]})
 }
 if(destino!=="web"&&destino!=="credencial")return json({error:"Destino inválido"},400)
 const dia=hoy(),{data,error}=await db().from(TABLE).select("id,titulo,etiqueta,mensaje,boton,enlace,color,imagen,frecuencia").eq("activo",true).in("destino",[destino,"ambos"]).or("desde.is.null,desde.lte."+dia).or("hasta.is.null,hasta.gte."+dia).order("creado_en",{ascending:false}).limit(20)
 if(error)throw error;return json({avisos:data||[]})
 }catch{return json({error:"No se pudieron consultar las novedades"},500)}
}
export async function POST(req:NextRequest){
 if(!admin(req)||req.headers.get("origin")!==req.nextUrl.origin&&req.headers.get("origin")!=="https://www.renacli.com.ar")return json({error:"Acceso no autorizado"},403)
 try{
 const b=await req.json()
 if(b.accion==="eliminar"){
 if(!uuid(b.id))return json({error:"Aviso inválido"},400)
 const {error}=await db().from(TABLE).delete().eq("id",b.id);if(error)throw error;return json({ok:true})
 }
 if(b.accion==="activar"){
 if(!uuid(b.id)||typeof b.activo!=="boolean")return json({error:"Aviso inválido"},400)
 const {error}=await db().from(TABLE).update({activo:b.activo,actualizado_en:new Date().toISOString()}).eq("id",b.id);if(error)throw error;return json({ok:true})
 }
 if(b.accion!=="guardar"||b.id&&!uuid(b.id))return json({error:"Solicitud inválida"},400)
 const titulo=texto(b.titulo,140),etiqueta=texto(b.etiqueta,80),mensaje=texto(b.mensaje,1500),boton=texto(b.boton,60),enlace=texto(b.enlace,500),color=texto(b.color,7),destino=b.destino,frecuencia=b.frecuencia
 if(!titulo||!mensaje||!["web","credencial","ambos"].includes(destino)||!["una_vez","diaria","sesion"].includes(frecuencia)||!/^#[0-9a-f]{6}$/i.test(color))return json({error:"Completá los campos obligatorios"},400)
 if(enlace){let u:URL;try{u=new URL(enlace)}catch{return json({error:"Ingresá un enlace HTTPS válido"},400)}if(u.protocol!=="https:"||u.username||u.password)return json({error:"Ingresá un enlace HTTPS válido"},400)}
 const imagen=b.imagen||null
 if(imagen!==null&&(typeof imagen!=="string"||imagen.length>600000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imagen)))return json({error:"Imagen inválida o demasiado grande"},400)
 let desde,hasta;try{desde=fecha(b.desde||null);hasta=fecha(b.hasta||null)}catch{return json({error:"Fecha inválida"},400)}
 if(desde&&hasta&&desde>hasta)return json({error:"La fecha final debe ser posterior o igual a la inicial"},400)
 const row={titulo,etiqueta,mensaje,boton,enlace,color,imagen,destino,frecuencia,activo:b.activo===true,desde,hasta,actualizado_en:new Date().toISOString()}
 const {error}=await (b.id?db().from(TABLE).update(row).eq("id",b.id):db().from(TABLE).insert(row));if(error)throw error;return json({ok:true})
 }catch{return json({error:"No se pudo guardar la novedad"},500)}
}
