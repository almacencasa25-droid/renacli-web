import {authEconomia,dbEconomia,dinero,fechaCorta} from "../../../economia"
import {redirect} from "next/navigation"
export const dynamic="force-dynamic"
export const metadata={title:"Conciliar transferencia | RENACLI",robots:{index:false,follow:false}}
const BASE="/administrador/pagos/transferencias/reportes"
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ARCHIVO=/^[A-Za-z0-9_.-]{1,200}\.csv$/i
async function mp(path:string,init:RequestInit={}){
 const token=process.env.MP_ACCESS_TOKEN
 if(!token)throw Error("No está configurado el acceso a Mercado Pago.")
 return fetch("https://api.mercadopago.com"+path,{...init,headers:{Authorization:"Bearer "+token,Accept:"application/json",...(init.headers||{})},cache:"no-store",signal:AbortSignal.timeout(10000)})
}
async function generar(f:FormData){
 "use server"
 await authEconomia()
 const id=String(f.get("id")||"")
 if(!UUID.test(id))redirect("/administrador/pagos/transferencias")
 const {data:o,error}=await dbEconomia().from("renacli_ordenes_pago").select("creado_en").eq("id",id).eq("canal_pago","transferencia").eq("estado","pendiente").maybeSingle()
 if(error||!o)redirect(BASE+"?id="+id+"&resultado=error")
 let code="error"
 try{
 const inicio=Math.max(Date.parse(o.creado_en)-86400000,Date.now()-30*86400000)
 const r=await mp("/v1/account/settlement_report",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({begin_date:new Date(inicio).toISOString(),end_date:new Date().toISOString()})})
 code=r.status===202||r.status===200?"generado":"http_"+r.status
 }catch{}
 redirect(BASE+"?id="+id+"&resultado="+code)
}
function parse(text:string){
 const t=text.replace(/^\uFEFF/,"")
 const head=t.split(/\r?\n/,1)[0]||""
 const sep=head.includes(";")?";":","
 const rows:string[][]=[];let row:string[]=[],v="",quoted=false
 for(let i=0;i<t.length;i++){
 const ch=t[i]
 if(ch==='"'){if(quoted&&t[i+1]==='"'){v+='"';i++}else quoted=!quoted}
 else if(ch===sep&&!quoted){row.push(v);v=""}
 else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&t[i+1]==="\n")i++;row.push(v);if(row.some(x=>x!==""))rows.push(row);row=[];v=""}
 else v+=ch
 }
 if(v||row.length){row.push(v);rows.push(row)}
 if(quoted||!rows.length)throw Error("Formato de reporte no reconocido.")
 const cols=rows.shift()!.map(x=>x.trim().toUpperCase())
 if(!["SOURCE_ID","TRANSACTION_AMOUNT","TRANSACTION_TYPE","TRANSACTION_CURRENCY","TRANSACTION_DATE","SETTLEMENT_NET_AMOUNT"].every(x=>cols.includes(x)))throw Error("El reporte no contiene las columnas necesarias. Usá el reporte Todas las transacciones con encabezados originales.")
 return rows.map(r=>Object.fromEntries(cols.map((k,i)=>[k,r[i]||""])))
}
function monto(v:string){return /^-?\d+(\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):NaN}
export default async function Page({searchParams}:{searchParams:Promise<{id?:string;archivo?:string;resultado?:string}>}){
 await authEconomia()
 const {id,archivo,resultado}=await searchParams
 const {data:o}=id&&UUID.test(id)?await dbEconomia().from("renacli_ordenes_pago").select("id,matricula_snapshot,importe,creado_en,transferencia_referencia,estado").eq("id",id).eq("canal_pago","transferencia").maybeSingle():{data:null}
 if(!o)return <main className="p-5">Solicitud no encontrada. <a href="/administrador/pagos/transferencias">Volver</a></main>
 let error="",reportes:any[]=[],candidatos:Record<string,string>[]=[],cuenta=""
 try{
 const [a,b]=await Promise.all([mp("/users/me"),mp("/v1/account/settlement_report/list")])
 if(a.ok){const u=await a.json();cuenta=String(u.id||"")+" · "+String(u.email||"")}
 if(!b.ok)throw Error("Mercado Pago no permitió consultar los reportes (HTTP "+b.status+").")
 const lista=await b.json()
 if(!Array.isArray(lista))throw Error("Formato de listado no reconocido.")
 reportes=lista.filter(r=>typeof r.file_name==="string"&&ARCHIVO.test(r.file_name)).sort((a,b)=>String(b.date_created||"").localeCompare(String(a.date_created||""))).slice(0,30)
 if(archivo){
 if(!reportes.some(r=>r.file_name===archivo))throw Error("Reporte no disponible en el listado.")
 const r=await mp("/v1/account/settlement_report/"+encodeURIComponent(archivo))
 if(!r.ok)throw Error("No se pudo descargar el reporte (HTTP "+r.status+").")
 const text=await r.text()
 if(text.length>5000000)throw Error("Reporte demasiado grande; generá uno de menor período.")
 const expected=Math.round(Number(o.importe)*100),desde=Date.parse(o.creado_en)
 candidatos=parse(text).filter(r=>r.TRANSACTION_TYPE==="SETTLEMENT"&&r.TRANSACTION_CURRENCY==="ARS"&&monto(r.TRANSACTION_AMOUNT)===expected&&Number.isFinite(Date.parse(r.TRANSACTION_DATE))&&Date.parse(r.TRANSACTION_DATE)>=desde)
 }
 }catch(e){error=e instanceof Error?e.message:"Error consultando Mercado Pago"}
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900"><div className="mx-auto max-w-4xl space-y-4"><a href="/administrador/pagos/transferencias" className="font-bold text-blue-800 underline">Volver a Transferencias</a><header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-xl font-bold">Buscar transferencia en Mercado Pago</h1><p>{o.matricula_snapshot} · {dinero(o.importe)} · desde {fechaCorta(o.creado_en)}</p></header>
 <p className="rounded border bg-white p-3">Cuenta consultada: {cuenta||"No verificada"}. Compará con tu cuenta receptora. El reporte puede contener cobros por otros medios; una coincidencia de importe no acredita por sí sola esta matrícula.</p>
 {resultado&&<p className="rounded bg-blue-50 p-3">{resultado==="generado"?"Reporte solicitado. Mercado Pago lo genera de forma asíncrona. Actualizá esta página cuando esté disponible.":"No se pudo generar el reporte: "+resultado}</p>}
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 {o.estado==="pendiente"&&<form action={generar} className="rounded-xl border bg-white p-4"><input type="hidden" name="id" value={o.id}/><button className="rounded bg-blue-800 px-4 py-2 font-bold text-white">Solicitar reporte de movimientos</button><p className="mt-2 text-sm">Desde la creación de la solicitud (máximo 30 días). No se modifica la configuración del reporte ni se realiza ningún cobro.</p></form>}
 <section className="space-y-2 rounded-xl border bg-white p-4"><h2 className="font-bold">Reportes disponibles</h2>{reportes.length?reportes.map(r=><p key={r.file_name}><a className="font-semibold text-blue-800 underline" href={BASE+"?id="+o.id+"&archivo="+encodeURIComponent(r.file_name)}>{fechaCorta(r.date_created)} · {r.file_name}</a></p>):<p>No hay reportes CSV disponibles en la consulta.</p>}</section>
 {archivo&&!error&&<section className="space-y-3 rounded-xl border bg-white p-4"><h2 className="font-bold">Posibles coincidencias ({candidatos.length})</h2>{candidatos.length?candidatos.map((r,i)=><div key={i} className="rounded border p-3"><p className="font-bold">{r.SOURCE_ID||"Sin ID"} · {dinero(monto(r.TRANSACTION_AMOUNT)/100)}</p><p>Fecha: {r.TRANSACTION_DATE} · Medio: {r.PAYMENT_METHOD_TYPE||"No informado"}</p><p>Importe neto: {r.SETTLEMENT_NET_AMOUNT||"No informado"} · Liberado: {r.IS_RELEASED||"No informado"}</p><p>Referencia: {r.EXTERNAL_REFERENCE||"No informada"} · Pagador: {r.PAYER_NAME||"No informado"}</p>{o.transferencia_referencia&&(r.SOURCE_ID===o.transferencia_referencia||r.EXTERNAL_REFERENCE===o.transferencia_referencia)&&<p className="font-bold text-green-800">La referencia declarada coincide. Verificá el origen y disponibilidad antes de confirmar.</p>}</div>):<p>No se encontraron cobros aprobados de ese importe desde la solicitud en este archivo. Esto no significa que no haya llegado una transferencia.</p>}</section>}
 <p className="text-sm text-slate-600">Conciliación de solo lectura. Volvé a Transferencias y confirmá únicamente después de comprobar la operación real. No se acreditan pagos ni se generan comprobantes desde este buscador.</p></div></main>
}
