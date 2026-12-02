import {dbEconomia,fechaCorta} from "../../administrador/economia"
export const dynamic="force-dynamic"
export const metadata={title:"Verificación de constancia | RENACLI",robots:{index:false,follow:false}}
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params
 const ok=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
 const {data:o,error}=ok?await dbEconomia().from("renacli_ordenes_pago").select("comprobante_numero,comprobante_emitido_en,estado").eq("id",id).not("comprobante_numero","is",null).maybeSingle():{data:null,error:null}
 const vigente=o&&["aplicado","pagado","pagado_manual","bonificado"].includes(o.estado)
 return <main className="min-h-screen bg-slate-100 p-6 text-slate-900"><div className="mx-auto max-w-lg space-y-4 rounded-xl border bg-white p-6"><h1 className="text-xl font-bold text-blue-900">RENACLI · Verificación de constancia</h1>{error?<p>Verificación temporalmente no disponible.</p>:!o?<p>Constancia no encontrada.</p>:<><p className="text-lg font-bold">{o.comprobante_numero}</p><p>Emitida el {fechaCorta(o.comprobante_emitido_en)}</p><p className={vigente?"font-bold text-green-700":"font-bold text-red-700"}>{vigente?(o.estado==="bonificado"?"BONIFICACIÓN REGISTRADA":"CONSTANCIA VIGENTE"):"CONSTANCIA EN REVISIÓN / NO VIGENTE"}</p></>}<p className="text-sm text-slate-600">Por privacidad, esta consulta no expone datos personales ni importes.</p><a href="/" className="font-bold text-blue-800 underline">Volver a RENACLI</a></div></main>
}
