import { NextRequest, NextResponse } from "next/server"
import { randomUUID, createHash } from "node:crypto"
import { PDFDocument } from "pdf-lib"
import { autorizadoEconomia, dbEconomia, fechaValida, hoy } from "../../../economia"
import { CONVENIOS_TABLA as TABLA, CONVENIOS_BUCKET as BUCKET, UUID_CONVENIO, camposConvenio, type Campos } from "@/lib/convenios-numerados"
import { construirConvenio, validarFirma, documentoPapel } from "@/lib/convenio-pdf"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
const columnas="id,numero,modalidad,estado,institucion,institucion_id,fecha_firma,creado_en,firmado_en,cerrado_en,motivo_cierre,archivo_ruta"
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers})
const error=(mensaje:string,status=400)=>json({error:mensaje},status)
const pdf=(b:Buffer,n:string)=>new Response(new Uint8Array(b),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+n+'.pdf"'}})
const mismoOrigen=(req:NextRequest)=>{try{return !!req.headers.get("origin")&&new URL(req.headers.get("origin")!).host===req.headers.get("host")}catch{return false}}
const textoValido=(s:string)=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s)
export async function GET(req:NextRequest){
 if(!await autorizadoEconomia())return error("No autorizado",401)
 const db=dbEconomia(), id=req.nextUrl.searchParams.get("id"),lote=req.nextUrl.searchParams.get("lote")
 try{
  if(lote){
   const ids=lote.split(",")
   if(!ids.length||ids.length>10||new Set(ids).size!==ids.length||ids.some(i=>!UUID_CONVENIO.test(i)))return error("Lote inválido")
   const {data,error:e}=await db.from(TABLA).select("id,numero,modalidad,estado").in("id",ids)
   if(e||!data||data.length!==ids.length||data.some(r=>r.estado!=="reservado"||r.modalidad!=="papel"))return error("El lote contiene formularios no disponibles",409)
   const doc=await PDFDocument.create()
   for(const id of ids){
    const row=data.find(r=>r.id===id)!
    const src=await PDFDocument.load(await construirConvenio(row.numero))
    for(const page of await doc.copyPages(src,src.getPageIndices()))doc.addPage(page)
   }
   return pdf(Buffer.from(await doc.save()),"RENACLI-convenios-"+data.length+"-formularios")
  }
  if(id){
   if(!UUID_CONVENIO.test(id))return error("Número inválido")
   const {data:r,error:e}=await db.from(TABLA).select("numero,modalidad,estado,archivo_ruta").eq("id",id).maybeSingle()
   if(e)return error("No se pudo consultar el convenio",503)
   if(!r)return error("Convenio no encontrado",404)
   if(r.archivo_ruta){
    const f=await db.storage.from(BUCKET).download(r.archivo_ruta)
    if(f.error||!f.data)return error("El documento no está disponible",503)
    return pdf(Buffer.from(await f.data.arrayBuffer()),r.numero)
   }
   if(r.estado!=="reservado"||r.modalidad!=="papel")return error("Formulario no disponible",409)
   return pdf(await construirConvenio(r.numero),r.numero)
  }
  const q=String(req.nextUrl.searchParams.get("q")||"").trim().slice(0,200)
  let query=db.from(TABLA).select(columnas).order("creado_en",{ascending:false}).order("folio",{ascending:false}).limit(500)
  if(q){
   // Evitar sintaxis PostgREST en la entrada del buscador.
   const term=q.replace(/[%_(),."\\]/g," ").trim()
   if(term) query=query.or("numero.ilike.%"+term+"%,institucion.ilike.%"+term+"%")
  }
  const {data,error:e}=await query
  return e?error("No se pudo consultar el registro",503):json({convenios:data||[]})
 }catch(e){console.error("convenios GET",e instanceof Error?e.name:"error");return error("No se pudo obtener el documento",503)}
}
export async function POST(req:NextRequest){
 if(!await autorizadoEconomia())return error("No autorizado",401)
 if(!mismoOrigen(req))return error("Solicitud no autorizada",403)
 if(Number(req.headers.get("content-length")||0)>4000000)return error("El archivo es demasiado grande",413)
 let form:FormData
 try{form=await req.formData()}catch{return error("No se pudieron leer los datos")}
 const val=(n:string)=>typeof form.get(n)==="string"?String(form.get(n)).trim():""
 const accion=val("accion"),db=dbEconomia()
 try{
  if(accion==="reservar"){
   const modalidad=val("modalidad"),cantidad=Number(val("cantidad")||1)
   if(!["papel","digital"].includes(modalidad)||!Number.isInteger(cantidad)||cantidad<1||cantidad>10||(modalidad==="digital"&&cantidad!==1))return error("Seleccioná de 1 a 10 formularios")
   const {data,error:e}=await db.from(TABLA).insert(Array.from({length:cantidad},()=>({modalidad}))).select(columnas)
   return e||!data?error("No se pudieron reservar los números",503):json({convenios:data})
  }
  const id=val("id")
  if(!UUID_CONVENIO.test(id))return error("Convenio inválido")
  const {data:r,error:e}=await db.from(TABLA).select("id,numero,modalidad,estado").eq("id",id).maybeSingle()
  if(e)return error("No se pudo consultar el convenio",503)
  if(!r)return error("Convenio no encontrado",404)
  if(accion==="cerrar"){
   const estado=val("estado"),motivo=val("motivo")
   if(!motivo||motivo.length>500||!textoValido(motivo)||!(estado==="anulado"&&["reservado","vigente"].includes(r.estado)||estado==="finalizado"&&r.estado==="vigente"))return error("Indicá un motivo y un estado permitido")
   const {data,error:err}=await db.from(TABLA).update({estado,motivo_cierre:motivo,cerrado_en:new Date().toISOString()}).eq("id",id).eq("estado",r.estado).select(columnas)
   return err||!data?.length?error("El convenio cambió. Actualizá el registro.",409):json({convenio:data[0]})
  }
  if(r.estado!=="reservado")return error("Este número ya fue registrado o anulado",409)
  if(accion!=="firmar"&&accion!=="adjuntar")return error("Operación no válida")
  if((accion==="firmar"&&r.modalidad!=="digital")||(accion==="adjuntar"&&r.modalidad!=="papel"))return error("La modalidad no corresponde al número reservado")
  const nombre=val("institucion"),institucionId=val("institucion_id"),fecha=val("fecha")
  if(!nombre||nombre.length>200||!textoValido(nombre)||!fechaValida(fecha)||fecha>hoy()||(institucionId&&!UUID_CONVENIO.test(institucionId)))return error("Revisá institución y fecha de firma")
  if(institucionId){
   const {data:inst,error:instErr}=await db.from("renacli_instituciones").select("nombre").eq("id",institucionId).maybeSingle()
   if(instErr||!inst||inst.nombre!==nombre)return error("La institución seleccionada debe coincidir con el nombre")
  }
  if(val("confirmar")!=="si")return error("Confirmá la conformidad y las firmas")
  let documento:Buffer,datos:Record<string,string>
  if(accion==="firmar"){
   const entries=camposConvenio.map(c=>[c.key,val(c.key)] as const)
   const d=Object.fromEntries(entries) as Campos
   for(const c of camposConvenio){
    if((c.required&&!d[c.key])||d[c.key].length>c.max||!textoValido(d[c.key]))return error("Revisá: "+c.label)
   }
   if(!/^\d{1,3}([.,]\d{1,2})?$/.test(d.descuento)||Number(d.descuento.replace(",","."))>100)return error("Descuento inválido")
   if(d.correo&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo))return error("Correo inválido")
   if(d.cuit&&!/^\d{2}-?\d{8}-?\d$/.test(d.cuit))return error("CUIT inválido")
   const firma1=await validarFirma(val("firma_renacli")),firma2=await validarFirma(val("firma_institucion"))
   documento=await construirConvenio(r.numero,d,[firma1,firma2]);datos=d
  }else{
   const representante=val("representante"),observaciones=val("observaciones")
   if(!representante||representante.length>200||observaciones.length>1500||!textoValido(representante)||!textoValido(observaciones))return error("Indicá el representante y revisá las observaciones")
   const files=form.getAll("archivo").filter((f):f is File=>f instanceof File&&f.size>0)
   documento=await documentoPapel(files)
   datos={institucion:nombre,representante,observaciones,fecha}
  }
  if(documento.length>4000000)return error("El PDF generado supera el límite de 4 MB",413)
  const ruta=r.id+"/"+randomUUID()+".pdf",bucket=db.storage.from(BUCKET)
  const uploaded=await bucket.upload(ruta,documento,{contentType:"application/pdf",upsert:false,cacheControl:"0"})
  if(uploaded.error)return error("No se pudo guardar el PDF",503)
  const {data:resultado,error:err}=await db.from(TABLA).update({estado:"vigente",institucion:nombre,institucion_id:institucionId||null,datos,archivo_ruta:ruta,archivo_sha256:createHash("sha256").update(documento).digest("hex"),fecha_firma:fecha,firmado_en:new Date().toISOString()}).eq("id",id).eq("estado","reservado").select(columnas)
  if(err||!resultado?.length){
   // Si no hubo error de transporte y otro proceso ganó, borrar solo nuestra copia no referenciada.
   if(!err)await bucket.remove([ruta])
   return error("No se pudo confirmar el registro. Actualizá la lista antes de volver a intentar.",409)
  }
  return json({convenio:resultado[0]})
 }catch(e){
  console.error("convenios POST",e instanceof Error?e.name:"error")
  const m=e instanceof Error?e.message:""
  if(/^(Firma inválida|Las dos firmas|El texto excede|Adjuntá|Seleccioná|El PDF debe)/.test(m))return error(m)
  return error("No se pudo completar la operación. Revisá los archivos y los datos.",422)
 }
}
