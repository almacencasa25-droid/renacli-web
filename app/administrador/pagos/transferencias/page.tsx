import ActualizarPagos from "../actualizar-pagos"
import {authEconomia,dbEconomia,dinero,hoy,fechaCorta,campo,boton,fechaValida} from "../../economia"
import {redirect} from "next/navigation"
import EnlacePago from "../enlace-pago"
import OtroMedio from "../otro-medio"
import {randomUUID} from "node:crypto"
export const dynamic="force-dynamic"
export const metadata={title:"Transferencias directas | RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/pagos/transferencias"
const UUID=/^[0-9a-f-]{36}$/i
function volver(r:string):never{redirect(BASE+"?resultado="+encodeURIComponent(r))}
async function guardarConfig(f:FormData){
 "use server"
 await authEconomia()
 const alias=String(f.get("alias")||"").trim(),titular=String(f.get("titular")||"").trim()
 if(!/^[A-Za-z0-9.-]{6,20}$/.test(alias)||titular.length<2||titular.length>150||f.get("confirmar")!=="on")volver("datos")
 const {error}=await dbEconomia().from("renacli_transferencia_config").upsert({id:1,alias,titular,actualizado_en:new Date().toISOString()})
 volver(error?"error":"config")
}
async function crear(f:FormData){
 "use server"
 await authEconomia()
 const matricula=String(f.get("matricula")||"").trim().toUpperCase()
 if(!/^RNC-\d{6}$/.test(matricula)||f.get("confirmar")!=="on")volver("datos")
 const db=dbEconomia()
 const [{data:m,error:e},{data:cfg,error:ec}]=await Promise.all([db.from("matriculados").select("id,estado,numero_matricula,fecha_emision,fecha_vencimiento,fecha_ultima_acreditacion").eq("numero_matricula",matricula).maybeSingle(),db.from("renacli_transferencia_config").select("alias,titular").eq("id",1).maybeSingle()])
 if(e||ec||!m||m.estado!=="vigente"||!m.fecha_vencimiento||!cfg)volver("datos")
 const codigo=m.fecha_emision&&m.fecha_ultima_acreditacion>m.fecha_emision?"renovacion":"alta"
 const {data:t,error:et}=await db.from("renacli_valores").select("importe,descuento").eq("codigo",codigo).maybeSingle()
 if(et||!t||t.importe==null)volver("datos")
 const total=Math.round(Number(t.importe)*(100-Number(t.descuento)))/100
 if(!Number.isFinite(total)||total<=0)volver("datos")
 const {error}=await db.from("renacli_ordenes_pago").insert({tipo:"regularizacion",matriculado_id:m.id,matricula_snapshot:m.numero_matricula,vencimiento_snapshot:m.fecha_vencimiento,acreditacion_snapshot:m.fecha_ultima_acreditacion,importe:total,canal_pago:"transferencia",transferencia_token:randomUUID(),transferencia_alias:cfg.alias,transferencia_titular:cfg.titular})
 volver(error?(error.code==="23505"?"duplicado":"error"):"creado")
}
async function confirmar(f:FormData){
 "use server"
 await authEconomia()
 const id=String(f.get("id")||""),operacion=String(f.get("operacion")||"").trim(),fecha=String(f.get("fecha")||""),raw=String(f.get("monto")||"").trim().replace(",",".")
 if(!UUID.test(id)||!/^[A-Za-z0-9_-]{4,100}$/.test(operacion)||!fechaValida(fecha)||fecha>hoy()||!/^\d{1,10}(\.\d{1,2})?$/.test(raw)||f.get("confirmar")!=="on")volver("datos")
 const {data,error}=await dbEconomia().rpc("renacli_confirmar_transferencia",{p_id:id,p_operacion:operacion,p_importe:Number(raw),p_fecha:fecha})
 volver(error?"error":String(data))
}
const msgs:Record<string,string>={config:"Datos de transferencia guardados.",creado:"Solicitud creada. Copiá el mensaje para el técnico.",confirmado:"Transferencia confirmada. Comprobante y contabilidad actualizados.",duplicado:"Ya existe una orden para ese período o la operación ya fue utilizada.",datos:"Revisá los datos, el importe exacto, la matrícula y la confirmación.",revision:"La matrícula cambió. Revisá el caso antes de acreditar.",error:"No se pudo completar la operación."}
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string;matricula?:string}>}){
 await authEconomia()
 const {resultado,matricula}=await searchParams
 const referencia=typeof matricula==="string"&&/^RNC-\d{6}$/.test(matricula)?matricula:""
 const db=dbEconomia()
 const [cfg,ords]=await Promise.all([db.from("renacli_transferencia_config").select("alias,titular").eq("id",1).maybeSingle(),db.from("renacli_ordenes_pago").select("id,matricula_snapshot,importe,estado,transferencia_token,transferencia_aviso_en,transferencia_referencia,transferencia_operacion,comprobante_numero,fecha_contable,creado_en").eq("canal_pago","transferencia").order("creado_en",{ascending:false}).limit(500)])
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900"><div className="mx-auto max-w-5xl space-y-4"><a href="/administrador/pagos" className="font-bold text-blue-800 underline">Volver a Pagos</a><header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Transferencias directas</h1><p>Solicitudes, seguimiento y acreditación verificada.</p></header>
 {resultado&&<p role="status" className="rounded border bg-white p-3">{msgs[resultado]||"Revisá el resultado."}</p>}
 {(cfg.error||ords.error)&&<p className="rounded bg-red-50 p-3 text-red-800">No se pudieron consultar todos los datos.</p>}
 <details className="rounded-xl border bg-white p-4" open={!cfg.data}><summary className="cursor-pointer font-bold">Configurar cuenta recaudadora RENACLI</summary><form action={guardarConfig} className="mt-3 grid gap-3"><div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950"><p className="font-bold">Nombre institucional visible: RENACLI</p><p>El nombre institucional se muestra como cuenta recaudadora. Ingresá debajo el alias real y el titular bancario exacto para que el matriculado pueda verificar el destinatario.</p></div><label>Alias real de la cuenta receptora<input name="alias" defaultValue={cfg.data?.alias||""} required maxLength={20} className={campo}/></label><label>Titular bancario autorizado (nombre real)<input name="titular" defaultValue={cfg.data?.titular||""} required maxLength={150} className={campo}/></label><label><input name="confirmar" required type="checkbox"/> Confirmo que estos datos pertenecen a la cuenta receptora autorizada.</label><button className={boton}>Guardar datos</button></form></details>
 <form action={crear} className="space-y-3 rounded-xl border bg-white p-4"><h2 className="font-bold">Nueva solicitud de transferencia</h2><label>Matrícula ya emitida<input name="matricula" defaultValue={referencia} placeholder="RNC-000000" required className={campo}/></label><p>El importe se toma de Valores al crear la solicitud. No se aplica recargo. No modifica el vencimiento.</p><label className="block"><input name="confirmar" type="checkbox" required/> Confirmo que la matrícula tiene el pago pendiente.</label><button disabled={!cfg.data||!!cfg.error||!!ords.error} className={boton}>Generar solicitud</button></form>
 <OtroMedio><p className="text-sm">Link de pago Mercado Pago · conserva las notificaciones automáticas existentes.</p><a href={"/administrador/pagos?otro=1"+(referencia?"&matricula="+encodeURIComponent(referencia):"")} className="inline-block rounded-lg bg-blue-800 px-4 py-3 font-bold text-white">Gestionar link de pago</a></OtroMedio>
 <div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-bold">Solicitudes de transferencia</h2><ActualizarPagos/></div>
 {(ords.data||[]).map(o=><article key={o.id} className="space-y-3 rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{o.matricula_snapshot} · {dinero(o.importe)}</strong><span className={"font-bold "+(o.estado==="pagado_manual"?"text-green-700":"text-amber-800")}>{o.estado==="pagado_manual"?"✓ Transferencia confirmada":o.estado==="pendiente"?(o.transferencia_aviso_en?"Aviso recibido · verificar cuenta":"Pendiente de transferencia"):o.estado}</span></div>
 {o.estado==="pendiente"&&o.transferencia_token&&<><EnlacePago enlace={"https://www.renacli.com.ar/pagar-transferencia/"+o.transferencia_token} matricula={o.matricula_snapshot||undefined} importe={dinero(o.importe)} concepto="Pago por transferencia" transferencia/>
 {o.transferencia_aviso_en&&<p className="rounded bg-amber-50 p-3 text-sm">Aviso del técnico: {fechaCorta(o.transferencia_aviso_en)} · referencia declarada: {o.transferencia_referencia||"Sin referencia"}. No es comprobación bancaria.</p>}
 <details className="rounded-lg border bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-700">Consulta de reporte (opcional)</summary><a href={BASE+"/reportes?id="+encodeURIComponent(o.id)} className="mt-2 inline-block text-sm font-bold text-blue-800 underline">Buscar transferencia en Mercado Pago</a></details>
 <section className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4"><h3 className="text-lg font-bold text-green-900">Acreditación manual · dinero recibido</h3><p className="mt-1 text-sm text-green-900">Si ya ves el ingreso en tu cuenta, confirmalo aquí sin esperar la consulta de Mercado Pago. Verificá el número de operación, importe y fecha reales.</p><form action={confirmar} className="mt-3 grid gap-3"><input type="hidden" name="id" value={o.id}/><label>ID real de la operación en tu cuenta<input name="operacion" defaultValue={/^[A-Za-z0-9_-]{4,100}$/.test(o.transferencia_referencia||"")?o.transferencia_referencia:""} required maxLength={100} className={campo}/></label><label>Importe recibido<input name="monto" required inputMode="decimal" defaultValue={String(o.importe)} className={campo}/></label><label>Fecha de ingreso<input type="date" name="fecha" required max={hoy()} defaultValue={hoy()} className={campo}/></label><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-emerald-400 bg-white p-4 font-bold text-green-900"><input type="checkbox" name="confirmar" required className="mt-0.5 h-5 w-5 shrink-0 accent-green-700"/> Confirmo que el dinero ingresó en nuestra cuenta y verifiqué que el importe, la fecha y el número de operación corresponden a esta matrícula.</label><button className="rounded-lg bg-green-700 p-3 font-bold text-white">Acreditar manualmente y emitir comprobante</button></form></section></>}
 {o.comprobante_numero&&<a href="/administrador/comprobantes" className="font-bold text-blue-800 underline">Comprobante {o.comprobante_numero}</a>}
 </article>)}
 <p className="text-sm text-slate-600">Un aviso del cliente no acredita el pago. Se requiere conciliación con el movimiento real de la cuenta; no se reutiliza un ID de operación.</p>
 </div></main>
}
