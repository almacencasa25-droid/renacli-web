import { NextRequest, NextResponse } from "next/server"
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { autorizadoEconomia, dbEconomia } from "../../economia"
import { BASE_INSTITUCIONES, TABLA_INSTITUCIONES, BUCKET_CONVENIOS, UUID_INSTITUCION, ESTADOS_CONVENIO, normalizarWhatsApp, sitioValido } from "@/lib/instituciones"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
function volver(req: NextRequest, resultado: string, id?: string) {
 const url=new URL(BASE_INSTITUCIONES,req.url)
 url.searchParams.set("resultadoInstitucion",resultado)
 if(id) url.searchParams.set("editar",id)
 url.hash="gestion-instituciones"
 return NextResponse.redirect(url,303)
}
export async function POST(req: NextRequest) {
 if(!await autorizadoEconomia()) return new Response("No autorizado",{status:401,headers})
 const origin=req.headers.get("origin"),host=req.headers.get("host")
 try { if(!origin||!host||new URL(origin).host!==host) return new Response("Solicitud no autorizada",{status:403,headers}) }
 catch { return new Response("Solicitud no autorizada",{status:403,headers}) }
 let form: FormData
 try { form=await req.formData() } catch { return volver(req,"archivo") }
 const val=(name:string)=>String(form.get(name)||"").trim()
 const id=val("id")
 if(id&&!UUID_INSTITUCION.test(id)) return volver(req,"datos")
 const nombre=val("nombre"),responsable=val("responsable"),provincia=val("provincia"),localidad=val("localidad"),correo=val("correo"),descripcion=val("descripcion"),observaciones=val("observaciones"),estado=val("estado")
 const sitio=sitioValido(val("sitio")),whatsapp=normalizarWhatsApp(val("whatsapp"))
 const rawDescuento=val("descuento").replace(",",".")
 const descuento=rawDescuento===""?null:Number(rawDescuento)
 const publicar=form.get("publicada")==="on"
 if(!nombre||nombre.length>200||responsable.length>200||provincia.length>100||localidad.length>100||correo.length>254||(correo&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))||descripcion.length>1500||observaciones.length>3000||sitio===null||sitio.length>500||whatsapp===null||!Object.hasOwn(ESTADOS_CONVENIO,estado)||(descuento!==null&&(!/^\d{1,3}(\.\d{1,2})?$/.test(rawDescuento)||descuento<0||descuento>100))) return volver(req,"datos",id)
 if(publicar&&estado!=="vigente") return volver(req,"publicacion",id)
 const logo=form.get("logo"),pdf=form.get("convenio")
 const nuevoLogo=logo instanceof File&&logo.size>0,nuevoPdf=pdf instanceof File&&pdf.size>0
 if((nuevoLogo&&logo.size>1048576)||(nuevoPdf&&pdf.size>2097152))return volver(req,"archivo",id)
 const db=dbEconomia()
 let anterior: {logo_ruta:string|null;convenio_ruta:string|null;convenio_nombre:string|null;actualizado_en:string}|null=null
 if(id) {
  const {data,error}=await db.from(TABLA_INSTITUCIONES).select("logo_ruta,convenio_ruta,convenio_nombre,actualizado_en").eq("id",id).maybeSingle()
  if(error||!data) return volver(req,"error")
  anterior=data
  if(anterior!.actualizado_en!==val("version")) return volver(req,"conflicto",id)
 }
 const ref=id||randomUUID()
 let logoRuta=anterior?.logo_ruta||null, convenioRuta=anterior?.convenio_ruta||null, convenioNombre=anterior?.convenio_nombre||null
 let imagen: Buffer|undefined,documento: Buffer|undefined
 if(nuevoLogo) {
  try {
   const source=sharp(Buffer.from(await logo.arrayBuffer()),{limitInputPixels:16000000})
   const meta=await source.metadata()
   if(!["jpeg","png","webp"].includes(meta.format||""))return volver(req,"archivo",id)
   imagen=await source.rotate().resize({width:1000,height:1000,fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer()
  }catch{return volver(req,"archivo",id)}
 }
 if(nuevoPdf) {
  documento=Buffer.from(await pdf.arrayBuffer())
  if(!pdf.name.toLowerCase().endsWith(".pdf")||documento.subarray(0,5).toString()!=="%PDF-")return volver(req,"archivo",id)
 }
 const nuevas:string[]=[]
 const bucket=db.storage.from(BUCKET_CONVENIOS)
 if(imagen){
  logoRuta="logos/"+ref+"/"+randomUUID()+".webp"
  const {error}=await bucket.upload(logoRuta,imagen,{contentType:"image/webp",upsert:false,cacheControl:"0"})
  if(error)return volver(req,"error",id)
  nuevas.push(logoRuta)
 }
 if(documento&&nuevoPdf){
  convenioRuta="convenios/"+ref+"/"+randomUUID()+".pdf"
  convenioNombre=pdf.name.replace(/[\x00-\x1f\x7f/\\]/g,"_").slice(0,200)
  const {error}=await bucket.upload(convenioRuta,documento,{contentType:"application/pdf",upsert:false,cacheControl:"0"})
  if(error){if(nuevas.length)await bucket.remove(nuevas);return volver(req,"error",id)}
  nuevas.push(convenioRuta)
 }
 const registro={nombre,responsable,provincia,localidad,correo,whatsapp,sitio,descripcion,observaciones,descuento,estado,publicada:publicar,logo_ruta:logoRuta,convenio_ruta:convenioRuta,convenio_nombre:convenioNombre,actualizado_en:new Date().toISOString()}
 const guardado=id?await db.from(TABLA_INSTITUCIONES).update(registro).eq("id",id).eq("actualizado_en",anterior!.actualizado_en).select("id"):await db.from(TABLA_INSTITUCIONES).insert({id:ref,...registro}).select("id")
 if(guardado.error||!guardado.data?.length){
  if(nuevas.length) await bucket.remove(nuevas)
  return volver(req,guardado.error?.code==="23505"?"duplicado":!guardado.error?"conflicto":"error",id)
 }
 const viejas=[anterior?.logo_ruta&&anterior.logo_ruta!==logoRuta&&anterior.logo_ruta.startsWith("logos/")?anterior.logo_ruta:null,anterior?.convenio_ruta&&anterior.convenio_ruta!==convenioRuta?anterior.convenio_ruta:null].filter((v):v is string=>!!v)
 if(viejas.length)await bucket.remove(viejas)
 return volver(req,"guardado")
}
export async function GET(req: NextRequest) {
 if(!await autorizadoEconomia()) return new Response("No autorizado",{status:401,headers})
 const id=req.nextUrl.searchParams.get("id")||""
 if(!UUID_INSTITUCION.test(id))return new Response("Archivo inválido",{status:400,headers})
 const db=dbEconomia()
 const {data,error}=await db.from(TABLA_INSTITUCIONES).select("convenio_ruta,convenio_nombre").eq("id",id).maybeSingle()
 if(error||!data?.convenio_ruta)return new Response("Convenio no encontrado",{status:404,headers})
 const archivo=await db.storage.from(BUCKET_CONVENIOS).download(data.convenio_ruta)
 if(archivo.error||!archivo.data)return new Response("Convenio no disponible",{status:404,headers})
 return new Response(await archivo.data.arrayBuffer(),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"convenio.pdf\"; filename*=UTF-8''"+encodeURIComponent(data.convenio_nombre||"convenio.pdf")}})
}
