import { NextRequest, NextResponse } from "next/server"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { TABLE, COOKIE, META, TEC, db, hoy, fechaValida, vencimiento, texto, campos, controles, iguales, tokenSesion, vigencia, ficha, tecnicoSesion, admin, esToken, pdfResponse, certificadoPdf, fotoPdf, copiaPdf } from "@/lib/garantias"

export const runtime="nodejs"
export const dynamic="force-dynamic"
function json(data:unknown,status=200){return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}})}
function error(m:string,status=400){return json({error:m},status)}
async function estadoPago(id:number){const r=await db().rpc("renacli_estado_pago_acceso",{p_id:id});if(r.error||typeof r.data?.pendiente!=="boolean"||typeof r.data?.bloqueado!=="boolean")throw Error("No se pudo comprobar el estado del pago");return r.data as {pendiente:boolean;bloqueado:boolean}}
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
async function historiaPaginada(t:any,params:URLSearchParams){
 const estado=params.get("estado")||"vigentes",estados=["vigentes","vencidos","pendientes","anulados"];
 if(!estados.includes(estado))return error("Estado no válido",400);
 const pagina=Number(params.get("pagina")||"1"),tam=15;
 if(!Number.isSafeInteger(pagina)||pagina<1||pagina>1000000)return error("Página no válida",400);
 const q=(params.get("q")||"").trim().slice(0,100).replace(/[^\p{L}\p{N}\s\-]/gu," ").trim();
 let consulta=db().from(TABLE).select(META,{count:"exact"}).eq("matriculado_id",t.id).eq("matricula",t.numero_matricula);
 if(estado==="vigentes")consulta=consulta.eq("estado","registrada").gte("vence",hoy());
 if(estado==="vencidos")consulta=consulta.eq("estado","registrada").lt("vence",hoy());
 if(estado==="pendientes")consulta=consulta.eq("estado","pendiente");
 if(estado==="anulados")consulta=consulta.eq("estado","anulada");
 if(q){const patron="%"+q+"%";consulta=consulta.or(["codigo","datos->>cliente","datos->>marca","datos->>modelo","datos->>serieInterior","datos->>serieExterior"].map(k=>k+".ilike."+patron).join(","))}
 const {data,count,error:e}=await consulta.order("creado_en",{ascending:false}).order("id",{ascending:false}).range((pagina-1)*tam,pagina*tam-1);
 if(e)throw e;
 return json({certificados:(data||[]).map(({datos,...r}:any)=>({...r,datos:{cliente:datos?.cliente||"",marca:datos?.marca||"",modelo:datos?.modelo||""}})),total:count||0,pagina,tam});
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
   if((await estadoPago(t.id)).pendiente)return error("Pago pendiente de acreditación. Descarga inhabilitada.",403)
  }
  return pdfResponse(Buffer.from(r.pdf_base64,"base64"),r.codigo+".pdf")
 }
 const t=await tecnicoSesion(req)
 if(!t)return error("Ingresá con una matrícula vigente",401)
 if(req.nextUrl.searchParams.get("historial")==="1")return await historiaPaginada(t,req.nextUrl.searchParams)
 return json({tecnico:ficha(t),certificados:req.nextUrl.searchParams.get("sesion")==="1"?[]:await historia(t)})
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
  if((await estadoPago(t.id)).bloqueado)return error("Acceso bloqueado por pago pendiente de más de 24 horas. Regularizá el pago desde tu credencial RENACLI.",403)
  return setCookie(json({tecnico:ficha(t),certificados:body.soloSesion===true?[]:await historia(t)}),tokenSesion(t.id,t.numero_matricula),7200)
 }
 if(accion==="eliminar_error_emision"){
  if(!esToken(body.token)||body.motivo!=="Error de emisión"||body.confirmado!==true)return error("Confirmá la eliminación por error de emisión")
  const t=await tecnicoSesion(req)
  if(!t)return error("La matrícula no está vigente o la sesión terminó. Volvé a ingresar.",403)
  const {data,error:e}=await db().from(TABLE).delete().eq("token",body.token).eq("matriculado_id",t.id).eq("matricula",t.numero_matricula).or("and(estado.eq.registrada,vence.gte."+hoy()+"),and(estado.eq.anulada,motivo_anulacion.eq.Error de emisión)").select("id").maybeSingle()
  if(e)throw e
  if(!data)return error("Certificado no encontrado, no autorizado o no disponible para eliminar",404)
  return json({ok:true,eliminado:true})
 }
 if(accion==="anular"||accion==="eliminar_pendiente"){
  if(!esToken(body.token))return error("Certificado inválido")
  const administrador=admin(req)
  const t=administrador?null:await tecnicoSesion(req)
  if(!administrador&&!t)return error("La matrícula no está vigente o la sesión terminó. Volvé a ingresar.",403)
  const eliminar=accion==="eliminar_pendiente"
  const motivo=eliminar?"Formulario sin utilizar":texto(body.motivo,80)||(administrador?"Anulación administrativa":"")
  const detalle=texto(body.detalle,500)
  const motivos=["Intervención de terceros no autorizados","Error de emisión","Otro motivo justificado","Anulación administrativa","Formulario sin utilizar"]
  if(!motivos.includes(motivo)||(!administrador&&motivo==="Anulación administrativa")||(!eliminar&&motivo==="Formulario sin utilizar"))return error("Seleccioná un motivo de anulación")
  if(!eliminar&&motivo==="Error de emisión")return error("Para un error de emisión utilizá Eliminar definitivamente y confirmá la operación")
  if(!eliminar&&!detalle&&!administrador)return error("Describí el motivo y los hechos comprobados")
  let consulta=db().from(TABLE).update({estado:"anulada",motivo_anulacion:motivo,detalle_anulacion:detalle||null,anulado_en:new Date().toISOString(),anulado_por:administrador?"administracion":"tecnico"}).eq("token",body.token)
  if(!administrador)consulta=consulta.eq("matriculado_id",t!.id).eq("matricula",t!.numero_matricula)
  if(eliminar)consulta=consulta.eq("estado","pendiente")
  else if(administrador)consulta=consulta.neq("estado","anulada")
  else consulta=consulta.eq("estado","registrada").gte("vence",hoy())
  const {data,error:e}=await consulta.select("id").maybeSingle()
  if(e)throw e
  if(!data)return error("Certificado no encontrado, no autorizado o ya no disponible para esta acción",404)
  return json({ok:true})
 }
 const t=await tecnicoSesion(req)
 if(!t)return error("La matrícula no está vigente o la sesión terminó. Volvé a ingresar.",403)
 if(["manual","digital","registrar_manual"].includes(accion)){
  const habilitacion=await db().rpc("renacli_documentos_habilitados",{p_id:t.id})
  if(habilitacion.error||typeof habilitacion.data!=="boolean")return error("No se pudo verificar la asignación de la matrícula.",503)
  if(!habilitacion.data)return error("Documentación inhabilitada hasta la asignación definitiva y acreditación de la matrícula.",403)
  const {data:aceptacion,error:ea}=await db().from("renacli_aceptaciones_documentales").select("aceptado_en").eq("matriculado_id",t.id).eq("numero_matricula",t.numero_matricula).eq("version","2026-12-05.1").maybeSingle()
  if(ea)return error("No se pudo verificar la declaración documental",503)
  if(!aceptacion)return error("Aceptá la declaración de uso responsable antes de emitir o registrar documentos.",403)
 }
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
