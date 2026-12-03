import {dbEconomia,dinero} from "../../administrador/economia"
import {redirect} from "next/navigation"
export const dynamic="force-dynamic"
export const metadata={title:"Transferencia directa | RENACLI",robots:{index:false,follow:false},referrer:"no-referrer"}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function avisar(token:string,f:FormData){
 "use server"
 if(!UUID.test(token))redirect("/")
 const referencia=String(f.get("referencia")||"").trim()
 if(!/^[A-Za-z0-9_-]{4,100}$/.test(referencia)||f.get("confirmar")!=="on")redirect("/pagar-transferencia/"+token+"?resultado=datos")
 const {data,error}=await dbEconomia().from("renacli_ordenes_pago").update({transferencia_aviso_en:new Date().toISOString(),transferencia_referencia:referencia}).eq("transferencia_token",token).eq("canal_pago","transferencia").eq("estado","pendiente").is("transferencia_aviso_en",null).select("id")
 redirect("/pagar-transferencia/"+token+"?resultado="+(error?"error":data?.length?"avisado":"consultar"))
}
export default async function Page({params,searchParams}:{params:Promise<{token:string}>,searchParams:Promise<{resultado?:string}>}){
 const {token}=await params,{resultado}=await searchParams
 const r=UUID.test(token)?await dbEconomia().from("renacli_ordenes_pago").select("matricula_snapshot,importe,estado,transferencia_alias,transferencia_titular,transferencia_aviso_en,comprobante_numero").eq("transferencia_token",token).eq("canal_pago","transferencia").maybeSingle():null
 const o=r?.data
 return <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900"><div className="mx-auto max-w-lg space-y-4"><header className="rounded-2xl bg-[#1b3a6b] p-6 text-center text-white"><p className="text-3xl font-bold tracking-wider">RENACLI</p><p className="text-sm">Registro Nacional de Climatización y Refrigeración</p><p className="mt-3 border-t border-white/30 pt-3 text-sm font-semibold">Departamento de Administración y Cobranza</p><h1 className="mt-3 text-xl font-bold">Solicitud de transferencia directa</h1></header>
 {!o?<div className="rounded-xl bg-white p-5">No se pudo encontrar esta solicitud. Consultá con Administración de RENACLI.</div>:<section className="space-y-4 rounded-xl border bg-white p-5">
 <p className="text-center font-bold">{o.matricula_snapshot}</p><p className="text-center text-sm text-slate-600">Importe a transferir</p><p className="text-center text-3xl font-bold text-blue-900">{dinero(o.importe)}</p>
 {o.estado==="pagado_manual"?<div className="rounded-lg bg-green-100 p-4 font-bold text-green-800">✓ Transferencia confirmada por RENACLI.<p className="text-sm">Constancia: {o.comprobante_numero||"En preparación"}</p></div>:o.estado!=="pendiente"?<p className="rounded-lg bg-amber-50 p-3">Solicitud no disponible para abonar. Consultá con RENACLI.</p>:o.transferencia_aviso_en?<p className="rounded-lg bg-amber-50 p-4 font-semibold text-amber-900">Gracias. Recibimos tu aviso de transferencia. Administración verificará el ingreso. Podés volver a tu credencial y seguir utilizándola normalmente si tu matrícula está vigente. No vuelvas a transferir.</p>:<>
 <p className="text-sm leading-relaxed">Desde tu banco o billetera virtual, elegí Transferir dinero y utilizá los datos de nuestra cuenta recaudadora.</p>
 <div className="overflow-hidden rounded-xl border border-blue-200 bg-slate-50"><div className="border-b border-blue-200 bg-blue-50 p-4"><p className="text-xs font-semibold uppercase tracking-wider text-blue-800">Cuenta recaudadora</p><p className="mt-1 text-2xl font-bold tracking-wide text-[#1b3a6b]">RENACLI</p><p className="mt-1 text-xs text-slate-600">Administración y Cobranza</p></div><div className="space-y-4 p-4"><label className="block text-sm font-semibold text-slate-700">Alias de transferencia<input readOnly value={o.transferencia_alias||""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-lg font-bold text-slate-900" aria-label="Alias de transferencia"/></label><p className="-mt-2 text-xs text-slate-600">Seleccioná y copiá el alias para utilizarlo en tu banco o billetera.</p><div className="border-t border-slate-200 pt-3"><p className="text-sm text-slate-600">Titular bancario autorizado</p><p className="mt-1 break-words font-semibold text-slate-800">{o.transferencia_titular}</p><p className="mt-1 text-xs leading-relaxed text-slate-600">Este es el nombre que debe coincidir con el titular que informa tu banco o billetera virtual.</p></div></div></div>
 <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm leading-relaxed text-blue-950">Antes de confirmar la transferencia, verificá que el destinatario y el importe coincidan con los datos informados. Si observás alguna diferencia, comunicate con RENACLI.</p>
 <p className="text-sm">Si tu aplicación permite indicar un concepto, escribí tu matrícula. Guardá el comprobante de tu banco.</p>
 <form action={avisar.bind(null,token)} className="space-y-3 border-t pt-4"><h2 className="font-bold">¿Ya realizaste la transferencia?</h2><label className="block text-sm font-semibold">ID o referencia de la operación<input name="referencia" required maxLength={100} placeholder="Número de operación" className="mt-1 w-full rounded border bg-slate-100 p-3"/></label><label className="block text-sm"><input name="confirmar" type="checkbox" required/> Confirmo que realicé la transferencia por el importe indicado.</label>{resultado==="datos"&&<p className="text-red-700">Ingresá una referencia válida sin espacios ni caracteres especiales.</p>}{resultado==="error"&&<p className="text-red-700">No se pudo registrar el aviso. Contactá a RENACLI.</p>}<button className="w-full rounded-lg bg-emerald-700 p-3 font-bold text-white">Informar transferencia realizada</button></form>
 </>}
 {(o.transferencia_aviso_en||o.estado==="pagado_manual")&&<a href="https://renacli-credencial.vercel.app/" className="block w-full rounded-lg bg-blue-900 p-3 text-center font-bold text-white">Volver a mi credencial digital</a>}
 <p className="text-xs text-slate-600">No solicitamos claves ni datos de acceso a tu banco. El aviso de transferencia no equivale a un pago acreditado.</p>
 </section>}
 <p className="text-center text-sm"><a href="https://www.renacli.com.ar/#contacto" className="font-bold text-blue-800 underline">Contactar con RENACLI</a></p></div></main>
}
