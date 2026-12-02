import {authEconomia,dbEconomia,dinero,fechaCorta} from "../../economia"
export const dynamic="force-dynamic"
export const metadata={title:"Conciliación Mercado Pago | RENACLI",robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function consultar(path:string,token:string){
 try{
  const r=await fetch("https://api.mercadopago.com"+path,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(8000)})
  return {ok:r.ok,status:r.status,data:r.ok?await r.json():null}
 }catch{return {ok:false,status:0,data:null}}
}
export default async function Page({searchParams}:{searchParams:Promise<{id?:string}>}){
 await authEconomia()
 const {id}=await searchParams
 const db=dbEconomia()
 const local=id&&uuid.test(id)?await db.from("renacli_ordenes_pago").select("id,matricula_snapshot,importe,estado,orden_mp_id,vendedor_mp_id,pagado_en,comprobante_numero").eq("id",id).maybeSingle():null
 const o=local?.data
 const token=process.env.MP_ACCESS_TOKEN
 const ordenValida=o?.orden_mp_id&&/^ORD(?!TST)[A-Z0-9]{20,40}$/.test(o.orden_mp_id)
 const [cuenta,orden]=token&&ordenValida?await Promise.all([consultar("/users/me",token),consultar("/v1/orders/"+o.orden_mp_id,token)]):[null,null]
 const mp=orden?.data
 const user=cuenta?.data
 const coincide=!!mp&&mp.id===o?.orden_mp_id&&mp.external_reference==="renacli_"+o?.id&&String(mp.user_id)===String(o?.vendedor_mp_id)&&mp.currency==="ARS"&&mp.country_code==="ARG"&&Number(mp.total_amount)===Number(o?.importe)
 const cuentaCoincide=!!user&&String(user.id)===String(o?.vendedor_mp_id)
 const acreditada=coincide&&mp.status==="processed"&&mp.status_detail==="accredited"&&Number(mp.total_paid_amount)===Number(o?.importe)
 const pagos=coincide&&Array.isArray(mp.transactions?.payments)?mp.transactions.payments:[] 
 const filas=[["Matrícula",o?.matricula_snapshot],["Importe registrado",o?dinero(o.importe):null],["Estado interno",o?.estado],["Orden Mercado Pago",o?.orden_mp_id],["ID vendedor de la orden",o?.vendedor_mp_id],["Fecha registrada",fechaCorta(o?.pagado_en)],["Comprobante interno",o?.comprobante_numero],["ID de la cuenta conectada",user?.id],["Cuenta conectada (correo)",user?.email],["Estado actual de la orden",mp?.status],["Detalle actual de la orden",mp?.status_detail],["Importe pagado según proveedor",mp?.total_paid_amount!=null?dinero(mp.total_paid_amount):null]]
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900"><div className="mx-auto max-w-3xl space-y-4"><a href="/administrador/pagos" className="font-bold text-blue-800 underline">Volver a Pagos</a><header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-xl font-bold">Verificar cobro en Mercado Pago</h1><p>Consulta en tiempo real al proveedor. No modifica pagos, matrículas ni saldos.</p></header>
 {!o?<p className="rounded bg-red-50 p-4 text-red-800">No se encontró la orden interna.</p>:<>
 {!token||!ordenValida?<p className="rounded bg-red-50 p-4 text-red-800">No hay una orden válida o falta la configuración de Mercado Pago.</p>:<>
 <p className={"rounded border p-4 font-bold "+(acreditada?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-900")}>{!orden?.ok?"No se pudo consultar la orden en Mercado Pago (HTTP "+(orden?.status||"sin respuesta")+").":!coincide?"Los datos devueltos no coinciden con el registro de RENACLI. Requiere revisión.":acreditada?"Mercado Pago confirma que la orden está acreditada. Esto no confirma saldo disponible ni fecha de liberación.":"Mercado Pago no confirma actualmente la acreditación. Revisar antes de cobrar nuevamente."}</p>
 <p className={"rounded border p-3 "+(cuentaCoincide?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-900")}>{!cuenta?.ok?"No se pudo verificar la identidad de la cuenta conectada.":cuentaCoincide?"La cuenta conectada coincide con el vendedor de la orden. Compará el ID y correo con la cuenta que estás consultando.":"La cuenta conectada no coincide con el vendedor de la orden."}</p>
 </>}
 <dl className="divide-y rounded-xl border bg-white p-4">{filas.map(([k,v])=><div key={String(k)} className="grid gap-1 py-2 sm:grid-cols-2"><dt className="font-semibold text-slate-600">{k}</dt><dd className="break-all">{v==null?"No informado":String(v)}</dd></div>)}</dl>
 <section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Transacciones informadas por Mercado Pago</h2>{pagos.length?pagos.map((p:any,i:number)=><div key={i} className="mt-2 rounded border p-3"><p>ID de transacción: {String(p.id||"No informado")}</p><p>Estado: {String(p.status||"No informado")} · {String(p.status_detail||"")}</p><p>Importe: {p.amount!=null?dinero(p.amount):"No informado"}</p>{p.money_release_date&&<p>Fecha de liberación informada: {String(p.money_release_date)}</p>}</div>):<p>No se informaron transacciones individuales en la respuesta de esta consulta.</p>}<p className="mt-3 text-sm text-slate-600">Para comprobar el dinero disponible o retenido, consultá Actividad y saldo en la cuenta de Mercado Pago correspondiente. No se genera ningún cobro desde esta pantalla.</p></section>
 </>}
 </div></main>
}
