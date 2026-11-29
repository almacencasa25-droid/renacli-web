import { NextRequest, NextResponse } from "next/server"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { TABLE, COOKIE, META, TEC, db, hoy, fechaValida, vencimiento, texto, campos, controles, iguales, tokenSesion, vigencia, ficha, tecnicoSesion, admin, esToken, pdfResponse, certificadoPdf, fotoPdf, copiaPdf } from "@/lib/garantias"

export const runtime="nodejs"
export const dynamic="force-dynamic"
function json(data:unknown,status=200){return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}})}
function error(m:string,status=400){return json({error:m},status)}
function firma(v:unknown){return typeof v==="string"&&v.length>150&&v.length<=250000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)}
function foto(v:unknown){return typeof v==="string"&&v.length>2000&&v.length<=3000000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)}
function normalizarDni(v:unknown){return texto(v,24).replace(/[.\s-]/g,"")}
function digest(v:string){return createHash("sha256").update(v).digest("hex")}
function mismoOrigen(req:NextRequest){
 const origin=req.headers.get("origin");if(!origin)return false
 try{return new URL(origin).host===req.headers.get("host")||origin===req.nextUrl.origin}catch{return false}
}
async function limitar(clave:string,max:number){
 const {data,error:e}=await db().rpc("garantias_limitar_intentos",{p_clave:digest(clave),p_maximo:max})
 if(e)throw e
 return data===true
}
function setCookie(r:NextResponse,value:string,seconds:number){
 r.cookies.set(COOKIE,value,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/",maxAge:seconds})
 return r
}
async function historia(t:any){
 const {data,error:e}=await db().from(TABLE).select(META).eq("matriculado_id",t.id).eq("matricula",t.numero_matricula).order("creado_en",{ascending:false}).limit(100)
 if(e)throw e
 return (data||[]).map(({datos,...r}:any)=>({...r,datos:{cliente:datos?.cliente||"",marca:datos?.marca||"",modelo:datos?.modelo||""}}))
}
export async function GET(req:NextRequest){
 try{
 const token=req.nextUrl.searchParams.get("token"),modo=req.nextUrl.searchParams.get("pdf")
 if(token!==null){
  if(!esToken(token)||!["original","copia"].includes(modo||""))return error("Documento no disponible",404)
  const {data:r,error:e}=await db().from(TABLE).select(META+",pdf_base64").eq("token",token).maybeSingle()
  if(e)throw e
  if(!r)return error("Documento no disponible",404)
  if(modo==="copia"){
   if(r.estado!=="registrada")return error("La copia todavía no está disponible",404)
   return pdfResponse(await copiaPdf(r),r.codigo+"-COPIA.pdf")
  }
  if(!admin(req)){
   const t=await tecnicoSesion(req)
   if(!t||r.matriculado_id!==t.id||r.matricula!==t.numero_matricula||r.estado==="anulada")return error("Acceso no autorizado",403)
  }
  return pdfResponse(Buffer.from(r.pdf_base64,"base64"),r.codigo+".pdf")
 }
 const t=await tecnicoSesion(req)
 if(!t)return error("Ingresá con una matrícula vigente",401)
 return json({tecnico:ficha(t),certificados:await historia(t)})
 }catch(e){console.error("Garantías GET:",e instanceof Error?e.message:"Error de consulta");return error("No se pudo consultar el certificado",500)}
}
export async function POST(req:NextRequest){
 if(!mismoOrigen(req))return error("Solicitud no autorizada",403)
 try{
 const body=await req.json(),accion=body?.accion
 if(accion==="salir")return setCookie(json({ok:true}),"",0)
 if(accion==="ingresar"){
  const matricula=texto(body.matricula,30).toUpperCase(),dni=normalizarDni(body.dni)
  if(!/^RNC-\d{6}$/.test(matricula)||!/^\d{7,9}$/.test(dni))return error("Ingresá una matrícula y un DNI válidos")
  const ip=(req.headers.get("x-vercel-forwarded-for")||req.headers.get("x-forwarded-for")||"sin-ip").split(",")[0].trim()
  const [a,b]=await Promise.all([limitar("ip:"+ip,40),limitar("matricula:"+matricula,10)])
  if(!a||!b)return error("Demasiados intentos. Volvé a intentar en 10 minutos.",429)
  const {data:t,error:e}=await db().from("matriculados").select(TEC).eq("numero_matricula",matricula).maybeSingle()
  if(e)throw e
  if(!t||!iguales(normalizarDni(t.dni),dni))return error("La matrícula o el DNI no coinciden",401)
  if(!vigencia(t))return error("Tu matrícula no se encuentra vigente. Comunicate con RENACLI.",403)
  return setCookie(json({tecnico:ficha(t),certificados:await historia(t)}),tokenSesion(t.id,t.numero_matricula),7200)
 }
 if(accion==="anular"){
  if(!admin(req))return error("Acceso no autorizado",403)
  if(!esToken(body.token))return error("Certificado inválido")
  const {data,error:e}=await db().from(TABLE).update({estado:"anulada"}).eq("token",body.token).neq("estado","anulada").select("id").maybeSingle()
  if(e)throw e
  if(!data)return error("Certificado no encontrado o ya anulado",404)
  return json({ok:true})
 }
 const t=await tecnicoSesion(req)
 if(!t)return error("La matrícula no está vigente o la sesión terminó. Volvé a ingresar.",403)
 if(accion==="manual"||accion==="digital"){
  const id=randomUUID(),token=randomBytes(32).toString("hex"),codigo="RCG-"+hoy().slice(0,4)+"-"+randomBytes(6).toString("hex").toUpperCase()
  const digital=accion==="digital"
  const datos:Record<string,any>={}
  let instalacion:string|null=null
  if(digital){
   if(!fechaValida(body.fechaInstalacion))return error("Ingresá una fecha de instalación válida, no posterior a hoy")
   instalacion=body.fechaInstalacion
   for(const [k,,max] of campos)datos[k]=texto(body.datos?.[k],max)
   for(const k of ["cliente","domicilio","marca","modelo","tipo","tecnologia","capacidad","preinstalacion","diametroLiquido","diametroSuccion","compatibilidad"])if(!datos[k])return error("Completá los campos obligatorios del cliente, equipo e instalación")
   if(!/^\d+$/.test(datos.capacidad)||Number(datos.capacidad)<=0||!Number.isSafeInteger(Number(datos.capacidad)))return error("Ingresá la capacidad en frigorías/h como un número entero positivo")
   if(!["Inverter","ON/OFF"].includes(datos.tecnologia)||!["Sí","No"].includes(datos.preinstalacion)||!["Sí","No","No verificado"].includes(datos.compatibilidad))return error("Seleccioná la tecnología, el tipo de instalación y la compatibilidad de diámetros")
   if(["No","No verificado"].includes(datos.compatibilidad)&&!datos.observaciones)return error("Aclarar en observaciones los diámetros que no coinciden con el fabricante o no pudieron verificarse")
   if(!datos.serieInterior&&!datos.serieExterior)return error("Ingresá al menos un número de serie del equipo")
   if(!Array.isArray(body.datos?.controles)||body.datos.controles.length!==controles.length||!body.datos.controles.every((v:unknown)=>["Sí","No","N/A"].includes(String(v))))return error("Completá todos los controles técnicos")
   datos.controles=body.datos.controles
   if(datos.controles.includes("No")&&!datos.observaciones)return error("Describí los controles no conformes en observaciones")
   if(!firma(body.firmaTecnico)||!firma(body.firmaCliente)||body.confirmado!==true)return error("Se requieren las dos firmas y la confirmación de registro")
  }
  const r={id,codigo,token,matriculado_id:t.id,matricula:t.numero_matricula,tecnico:ficha(t),modalidad:accion,estado:digital?"registrada":"pendiente",datos,fecha_instalacion:instalacion,registrado_en:digital?new Date().toISOString():null}
  const bytes=await certificadoPdf({...r,vence:instalacion?vencimiento(instalacion):null},digital?body.firmaTecnico:undefined,digital?body.firmaCliente:undefined)
  const {data,error:e}=await db().from(TABLE).insert({...r,pdf_base64:Buffer.from(bytes).toString("base64")}).select(META).single()
  if(e)throw e
  return json({certificado:data})
 }
 if(accion==="registrar_manual"){
  if(!esToken(body.token)||!fechaValida(body.fechaInstalacion)||!foto(body.foto)||body.confirmado!==true)return error("Indicá la fecha de instalación y una foto legible del documento completo y firmado")
  const {data:r,error:e}=await db().from(TABLE).select(META).eq("token",body.token).eq("matriculado_id",t.id).eq("matricula",t.numero_matricula).eq("modalidad","manual").eq("estado","pendiente").maybeSingle()
  if(e)throw e
  if(!r)return error("No se encontró un formulario pendiente",404)
  const bytes=await fotoPdf(body.foto,r)
  const {data,error:ee}=await db().from(TABLE).update({estado:"registrada",fecha_instalacion:body.fechaInstalacion,registrado_en:new Date().toISOString(),pdf_base64:Buffer.from(bytes).toString("base64")}).eq("id",r.id).eq("estado","pendiente").select(META).maybeSingle()
  if(ee)throw ee
  if(!data)return error("El formulario ya fue registrado o anulado",409)
  return json({certificado:data})
 }
 return error("Acción no válida")
 }catch(e){console.error("Garantías POST:",e instanceof Error?e.message:"Error de base de datos");return error("No se pudo completar la operación. Verificá los datos o intentá nuevamente.",500)}
}
