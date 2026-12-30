import { cookies } from "next/headers"
import EnlacePago from "./enlace-pago"
import OtroMedio from "./otro-medio"
import ActualizarPagos from "./actualizar-pagos"
import { redirect } from "next/navigation"
import { createHash,timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
export const dynamic="force-dynamic"
export const metadata={title:"Gestión de pagos | RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/pagos"
const SITE="https://www.renacli.com.ar"
function db(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY
 if(!url||!key)throw new Error("Supabase sin configurar")
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
}
async function auth(){
 const pw=process.env.RENACLI_ADMIN_PASSWORD, session=(await cookies()).get("renacli_admin_session")?.value||""
 const a=Buffer.from(session),b=Buffer.from(createHash("sha256").update(pw||"").digest("hex"))
 if(!pw||a.length!==b.length||!timingSafeEqual(a,b))redirect("/administrador")
}
function enabled(){
 return process.env.VERCEL_ENV==="production"&&process.env.RENACLI_PAGOS_ENABLED==="true"&&!!process.env.MP_ACCESS_TOKEN&&!!process.env.MP_WEBHOOK_SECRET&&!!process.env.RENACLI_PAGOS_PILOTO
}
function validLink(link:unknown):link is string{
 if(typeof link!=="string")return false
 try{const u=new URL(link);return u.protocol==="https:"&&["www.mercadopago.com.ar","www.mercadopago.com"].includes(u.hostname)&&!u.username&&!u.password}catch{return false}
}
function result(code:string):never{redirect(BASE+"?resultado="+encodeURIComponent(code))}
async function crearOrden(form:FormData){
 "use server"
 await auth()
 if(!enabled())result("deshabilitado")
 const tipo=String(form.get("tipo")||""),ref=String(form.get("referencia")||"").trim().toUpperCase()
 const importeStr=String(form.get("importe")||"").trim().replace(",",".")
 if((importeStr&&(!/^[0-9]{1,10}(\.\d{1,2})?$/.test(importeStr)||Number(importeStr)<=0))||!ref||form.get("validado")!=="on")result("datos")
 const supabase=db()
 let order:any={tipo}
 if(tipo!=="regularizacion"||!/^RNC-\d{6}$/.test(ref)||ref!==process.env.RENACLI_PAGOS_PILOTO)result("datos")
 const {data:mat,error:matError}=await supabase.from("matriculados").select("id,estado,numero_matricula,fecha_emision,fecha_vencimiento,fecha_ultima_acreditacion").eq("numero_matricula",ref).maybeSingle()
 if(matError||!mat||mat.estado!=="vigente"||!mat.fecha_vencimiento)result("referencia")
 const codigo=mat.fecha_emision&&mat.fecha_ultima_acreditacion>mat.fecha_emision?"renovacion":"alta"
 const {data:tarifa,error:tarifaError}=await supabase.from("renacli_valores_vigentes").select("importe,descuento").eq("codigo",codigo).maybeSingle()
 if(tarifaError)result("base")
 if(tarifa&&Number(tarifa.descuento)===100)result("bonificar")
 const importe=importeStr?Number(importeStr):tarifa?.importe!=null?Math.round(Number(tarifa.importe)*(100-Number(tarifa.descuento)))/100:0
 if(!Number.isFinite(importe)||importe<=0)result("valor")
 order={...order,importe,matriculado_id:mat.id,matricula_snapshot:mat.numero_matricula,vencimiento_snapshot:mat.fecha_vencimiento,acreditacion_snapshot:mat.fecha_ultima_acreditacion}
 const {data,error}=await supabase.from("renacli_ordenes_pago").insert(order).select("id").single()
 if(error||!data)result(error?.code==="23505"?"duplicado":"base")
 result("creado")
}
async function generarEnlace(form:FormData){
 "use server"
 await auth()
 if(!enabled())result("deshabilitado")
 const id=String(form.get("id")||"")
 if(!/^[0-9a-f-]{36}$/i.test(id))result("datos")
 const supabase=db()
 const {data:o,error}=await supabase.from("renacli_ordenes_pago").select("id,tipo,importe,estado,enlace,matricula_snapshot,canal_pago").eq("id",id).maybeSingle()
 if(error||!o||o.canal_pago!=="link"||o.tipo!=="regularizacion"||o.matricula_snapshot!==process.env.RENACLI_PAGOS_PILOTO||o.estado!=="pendiente"||o.enlace)result("referencia")
 let orderMP:any
 try{
   const response=await fetch("https://api.mercadopago.com/v1/orders",{
     method:"POST",headers:{Authorization:"Bearer "+process.env.MP_ACCESS_TOKEN,"Content-Type":"application/json","X-Idempotency-Key":id},
     body:JSON.stringify({type:"online",processing_mode:"manual",total_amount:Number(o.importe).toFixed(2),capture_mode:"automatic_async",external_reference:"renacli_"+o.id,items:[{title:"RENACLI - Pago de matrícula",quantity:1,unit_price:Number(o.importe).toFixed(2)}],config:{online:{success_url:SITE,failure_url:SITE,pending_url:SITE,auto_return:"all"}}}),
     signal:AbortSignal.timeout(10000),cache:"no-store"})
   if(response.ok)orderMP=await response.json();else{let code="";try{const e=await response.json();code=String(e.errors?.[0]?.code||e.code||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,100)}catch{} console.error("[RENACLI PAGOS] Crear orden HTTP",response.status,code)}
 }catch{}
 if(!orderMP||typeof orderMP.id!=="string"||!/^ORD(?!TST)[A-Z0-9]{20,40}$/.test(orderMP.id)||orderMP.external_reference!=="renacli_"+o.id||!/^\d+$/.test(String(orderMP.user_id))||orderMP.country_code!=="ARG"||orderMP.currency!=="ARS"||Number(orderMP.total_amount)!==Number(o.importe)||!validLink(orderMP.checkout_url))result("proveedor")
 const {error:save}=await supabase.from("renacli_ordenes_pago").update({orden_mp_id:orderMP.id,vendedor_mp_id:String(orderMP.user_id),enlace:orderMP.checkout_url}).eq("id",id).eq("estado","pendiente").eq("canal_pago","link").is("enlace",null)
 if(save)result("base")
 result("enlace")
}
const mensajes:Record<string,string>={valor:"Configurá el precio en Valores o ingresá un importe autorizado.",bonificar:"El descuento es del 100%. Registrá la bonificación desde Matriculados.",deshabilitado:"La integración no está habilitada.",datos:"Revisá los datos y la confirmación administrativa.",referencia:"No se encontró una referencia elegible.",duplicado:"Ya existe una orden para esta matrícula y período. Revisá el listado de órdenes.",base:"No se pudo guardar. Revisá la configuración de base de datos.",creado:"Orden guardada. Generá su enlace de pago.",proveedor:"Mercado Pago no devolvió un enlace válido. Revisá la cuenta y reintentá.",enlace:"Enlace generado. Compartilo únicamente con el solicitante correspondiente."}
const estados:Record<string,string>={pendiente:"Pendiente",pagado:"Pagado · alta por completar",aplicado:"Pago acreditado",revision:"Revisión manual",cancelado:"Cancelado",bonificado:"Bonificado · 100%",pagado_manual:"Pagado · confirmado por administración"}
const money=(value:unknown)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(Number(value))
const fecha=(value:unknown)=>new Date(String(value)).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string;otro?:string;matricula?:string}>}){
 await auth()
 const {resultado,otro,matricula}=await searchParams
 const referencia=typeof matricula==="string"&&/^RNC-\d{6}$/.test(matricula)?matricula:""
 const active=enabled()
 const supabase=db()
 const campos="id,tipo,consulta_id,matriculado_id,matricula_snapshot,acreditacion_snapshot,importe,estado,estado_proveedor,pago_id,orden_mp_id,enlace,detalle,creado_en,pagado_en,canal_pago,transferencia_aviso_en,solicitud_vence_en,desvinculacion_vence_en,desvinculado_impago_en"
 const pendientes:any[]=[],revision:any[]=[]
 let error=false
 for(let offset=0;;offset+=500){
   const {data,error:e}=await supabase.from("renacli_ordenes_pago").select(campos).in("estado",["pendiente","revision"]).order("creado_en",{ascending:false}).order("id",{ascending:false}).range(offset,offset+499)
   if(e){error=true;break}
   for(const o of data||[])(o.estado==="pendiente"?pendientes:revision).push(o)
   if(!data||data.length<500)break
 }
 const historial=await supabase.from("renacli_ordenes_pago").select(campos).not("estado","in","(pendiente,revision)").order("creado_en",{ascending:false}).order("id",{ascending:false}).limit(100)
 error=error||!!historial.error
 const ahora=Date.now()
 const demorado=(o:any)=>o.estado==="pendiente"&&(o.desvinculacion_vence_en?ahora>=Date.parse(o.desvinculacion_vence_en):ahora-Date.parse(o.transferencia_aviso_en||o.creado_en)>=24*60*60*1000)
 const grupos=[{titulo:"Pagos pendientes",filas:pendientes,color:"text-amber-800",vacio:"No hay pagos pendientes."},{titulo:"Pagos en revisión",filas:revision,color:"text-red-800",vacio:"No hay pagos en revisión."},{titulo:"Historial de pagos y bonificaciones",filas:historial.data||[],color:"text-green-800",vacio:"Todavía no hay operaciones finalizadas."}]
 const rows=grupos.flatMap(g=>g.filas)
 const ids=Array.from(new Set(rows.map(o=>o.matriculado_id).filter(id=>id!=null)))
 const {data:titulares,error:errorTitulares}=ids.length?await db().from("matriculados").select("id,numero_matricula,apellido_nombre,fecha_emision").in("id",ids):{data:[],error:null}
 const porId=new Map((titulares||[]).map(t=>[String(t.id),t]))
 function titularOrden(o:{matriculado_id:unknown;matricula_snapshot:unknown}){
   const t=porId.get(String(o.matriculado_id))
   return t&&t.numero_matricula===o.matricula_snapshot?String(t.apellido_nombre||"").trim().replace(/\s+/g," "):""
 }
 function conceptoOrden(o:{tipo:string;matriculado_id:unknown;matricula_snapshot:unknown;acreditacion_snapshot?:string}){
   const t=porId.get(String(o.matriculado_id))
   if(o.tipo==="renovacion"||(o.tipo==="regularizacion"&&t?.numero_matricula===o.matricula_snapshot&&t?.fecha_emision&&o.acreditacion_snapshot&&o.acreditacion_snapshot>t.fecha_emision))return "Pago de renovación"
   return "Pago de matriculación"
 }
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-8"><div className="mx-auto max-w-6xl space-y-5">
 <a href="/administrador" className="font-semibold text-blue-800 underline">Volver al administrador</a>
 <header className="rounded-xl bg-[#1b3a6b] p-6 text-white"><p>RENACLI · Administración</p><h1 className="text-2xl font-bold">Gestión de pagos</h1><p className="mt-2 text-sm">Transferencias directas · Acreditación manual tras verificar el dinero recibido.</p></header>
 <section className="space-y-3 rounded-xl border-2 border-teal-300 bg-teal-50 p-5"><h2 className="text-xl font-bold text-teal-900">Solicitud de transferencia · Medio principal</h2><p className="text-sm text-teal-900">Generá una única solicitud de transferencia y compartí el enlace con el técnico por WhatsApp. La credencial mostrará el aviso de pago pendiente. Acreditá manualmente solo después de comprobar el ingreso real en tu cuenta.</p><a href={BASE+"/transferencias"+(referencia?"?matricula="+encodeURIComponent(referencia):"")} className="inline-block rounded-lg bg-teal-700 px-5 py-3 font-bold text-white hover:bg-teal-800">Gestionar transferencias ({pendientes.filter(o=>o.canal_pago==="transferencia"&&o.transferencia_aviso_en).length} avisos para verificar)</a></section>
 <section className="rounded-xl border border-orange-200 bg-orange-50 p-4"><a href="/administrador/pagos/laboratorio" className="block font-bold text-orange-900">Laboratorio de medios de pago · RNC-447052</a><p className="mt-1 text-sm text-orange-900">Compará los nuevos medios y acreditaciones de prueba, sin afectar la contabilidad real.</p></section>
 {resultado&&mensajes[resultado]&&<p className="rounded-lg border bg-white p-4" role="status">{mensajes[resultado]}</p>}
 <OtroMedio inicial={otro==="1"||!!resultado}>
 {!active&&<div className="rounded-lg border border-amber-400 bg-amber-50 p-4 text-amber-900">Integración deshabilitada. Faltan las credenciales o la autorización de activación. No se generan cobros.</div>}
 <form action={crearOrden} className="space-y-4 rounded-xl border bg-white p-5">
 <h2 className="text-lg font-bold">Link de pago · Mercado Pago</h2><p className="text-sm text-slate-600">La notificación y acreditación automática existente se mantienen para los links habilitados.</p>
 <div className="grid gap-3 sm:grid-cols-3">
 <label className="grid gap-1 font-semibold">Concepto<select name="tipo" className="rounded-lg border bg-slate-100 p-3"><option value="regularizacion">Pago de matrícula ya emitida</option></select></label>
 <label className="grid gap-1 font-semibold">Trámite o matrícula<input required name="referencia" defaultValue={referencia} className="rounded-lg border bg-slate-100 p-3" placeholder="Número de trámite o RNC-000000"/></label>
 <label className="grid gap-1 font-semibold">Importe (ARS)<input name="importe" inputMode="decimal" className="rounded-lg border bg-slate-100 p-3" placeholder="Automático según Valores"/></label>
 </div><label className="flex gap-2"><input type="checkbox" name="validado" required/>Confirmo que este importe corresponde a una matrícula emitida con pago pendiente.</label>
 <p className="text-sm text-slate-600">Dejá el importe vacío para aplicar automáticamente la tarifa y el descuento de <a href="/administrador/valores" className="font-semibold text-blue-800 underline">Valores</a>, o ingresá un importe autorizado para el caso particular.</p>
 <p className="text-sm text-slate-600">Primera etapa: cobro piloto de {process.env.RENACLI_PAGOS_PILOTO||"una matrícula ya emitida"} sin alterar su estado ni vencimiento.</p>
 <button disabled={!active||!!error} className="rounded-lg bg-blue-900 px-5 py-3 font-bold text-white disabled:opacity-40">Crear orden</button></form>
 </OtroMedio>
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Órdenes de cobro</h2><ActualizarPagos/></div>
 {errorTitulares&&<p className="rounded-lg border bg-amber-50 p-3 text-amber-900">No se pudieron consultar los titulares. Verificá la matrícula antes de compartir un enlace.</p>}
 {error?<p className="rounded-lg bg-white p-4 text-red-700">No se pudo leer la tabla de pagos. La migración puede estar pendiente.</p>:grupos.map(g=><section key={g.titulo} className="space-y-3"><h3 className={"border-b border-slate-300 pb-2 text-lg font-bold "+g.color}>{g.titulo} ({g.filas.length})</h3>{g.filas.length===0?<p className="rounded-lg bg-white p-3 text-sm text-slate-600">{g.vacio}</p>:g.filas.map(o=><article key={o.id} className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{conceptoOrden(o)} · {o.matricula_snapshot||"Trámite interno "+o.consulta_id}</p><p className="mt-1 text-lg font-bold text-slate-900">{titularOrden(o)||"Titular no verificado"}</p><p className="text-sm text-slate-600">{fecha(o.creado_en)} · {o.id}</p></div><div className="text-right"><p className="font-bold">{o.importe==null?"Importe histórico no informado":money(o.importe)}</p><p className={o.estado==="aplicado"||o.estado==="pagado"||o.estado==="pagado_manual"?"font-bold text-green-700":o.estado==="bonificado"?"font-bold text-blue-700":o.estado==="revision"?"font-bold text-red-700":"font-bold text-amber-700"}>{estados[o.estado]||o.estado}</p></div></div>
 {demorado(o)&&<p role="status" className="rounded-lg border border-red-200 bg-red-50 p-3 font-bold text-red-800">{o.desvinculado_impago_en?"Teléfono desvinculado por falta de pago. Verificá el ingreso antes de emitir una nueva vinculación.":o.desvinculacion_vence_en?"Plazo de pago de 3 horas vencido. Si no hay aviso ni pago registrado, el teléfono se desvincula automáticamente.":"Revisión necesaria: más de 24 horas sin acreditar. Comprobá el ingreso y decidí si corresponde mantener o suspender la matrícula."}</p>}
 {o.detalle&&<p className="text-sm">{o.detalle}</p>}{o.pago_id&&<p className="text-sm">Operación MP: {o.pago_id} · {o.estado_proveedor}</p>}
 {o.orden_mp_id&&<a href={BASE+"/verificar?id="+encodeURIComponent(o.id)} className="inline-block rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 font-bold text-blue-800">Verificar en Mercado Pago</a>}
 {o.canal_pago==="transferencia"&&<p className="rounded bg-teal-50 p-3 font-semibold text-teal-900">{o.estado==="pagado_manual"?"✓ Transferencia confirmada":o.transferencia_aviso_en?"Aviso de transferencia recibido · verificar ingreso":"Transferencia directa"} · <a href={BASE+"/transferencias"} className="underline">Gestionar</a></p>}
 {o.canal_pago==="link"&&o.estado==="pendiente"&&<OtroMedio inicial={resultado==="creado"||resultado==="enlace"} etiqueta="Otro medio de pago · Link Mercado Pago">{o.desvinculacion_vence_en&&Date.parse(o.desvinculacion_vence_en)<=ahora?<p className="rounded bg-amber-50 p-3 font-bold text-amber-900">Solicitud vencida. No reenviar el enlace. Verificá si se recibió el pago antes de gestionar otra solicitud.</p>:validLink(o.enlace)?<EnlacePago key={o.enlace} enlace={o.enlace} matricula={o.matricula_snapshot || undefined} importe={money(o.importe)} titular={titularOrden(o)} concepto={conceptoOrden(o)} comercial={o}/>:<form action={generarEnlace}><input type="hidden" name="id" value={o.id}/><button disabled={!active} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-40">Generar enlace de pago</button></form>}</OtroMedio>}
 </article>)}</section>)}<p className="text-xs text-slate-500">Se consultan todos los pendientes y las últimas 100 operaciones finalizadas. Los estados se actualizan periódicamente mientras la página está visible.</p></div></main>
}
