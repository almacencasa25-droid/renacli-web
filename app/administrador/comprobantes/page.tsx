import {authEconomia,dbEconomia,dinero,fechaCorta,th,td} from "../economia"
export const dynamic="force-dynamic"
export default async function Page({searchParams}:{searchParams:Promise<{q?:string}>}){
 await authEconomia()
 const {q}=await searchParams
 const term=String(q||"").trim().toUpperCase()
 const db=dbEconomia()
 let query=db.from("renacli_ordenes_pago").select("id,estado,importe,matricula_snapshot,comprobante_numero,comprobante_titular,comprobante_ciudad,comprobante_concepto,comprobante_emitido_en").not("comprobante_numero","is",null).order("comprobante_emitido_en",{ascending:false})
 if(term&&/^[A-Z0-9-]{1,40}$/.test(term))query=query.or("matricula_snapshot.eq."+term+",comprobante_numero.eq."+term)
 const {data,error}=await query.limit(500)
 const {count:incompletos}=await db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).eq("estado","pagado_manual").is("importe",null)
 const rows=data||[]
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1500px] space-y-4">
 <header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Comprobantes</h1><p className="mt-1 text-sm">Constancias de pago o bonificación vinculadas a cada orden y matrícula.</p></header>
 <form className="flex flex-wrap items-center gap-2"><input name="q" defaultValue={term} placeholder="Matrícula o número de comprobante" className="min-w-[260px] rounded border bg-white p-2"/><button className="rounded bg-blue-800 px-4 py-2 font-bold text-white">Buscar</button><a href="/administrador/comprobantes" className="font-bold text-blue-800 underline">Ver todos</a></form>
 {!!incompletos&&<p className="rounded border bg-amber-50 p-3 text-amber-900">{incompletos} pagos históricos no tienen importe informado. Completalos en <a href="/administrador/contabilidad" className="font-bold underline">Contabilidad</a> para emitir sus constancias.</p>}
 {error?<p className="rounded bg-white p-4 text-red-700">No se pudieron consultar los comprobantes.</p>:<div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[1100px]"><thead><tr>{["Número","Fecha de emisión","Matrícula","Titular","Concepto","Importe","Estado","PDF","Verificar"].map(x=><th key={x} className={th}>{x}</th>)}</tr></thead><tbody>{rows.length===0?<tr><td colSpan={9} className={td}>Todavía no hay comprobantes emitidos para esta búsqueda.</td></tr>:rows.map(o=>{const valido=["aplicado","pagado","pagado_manual","bonificado"].includes(o.estado);return <tr key={o.id}>{[o.comprobante_numero,fechaCorta(o.comprobante_emitido_en),o.matricula_snapshot,o.comprobante_titular,o.comprobante_concepto,dinero(o.importe)].map((v,i)=><td key={i} className={td+(i===0?" font-bold":"")}>{v||"—"}</td>)}<td className={td+(valido?" text-green-700":" text-red-700")}>{o.estado==="bonificado"?"Bonificado":valido?"Vigente":"En revisión / no vigente"}</td><td className={td}>{valido?<a href={"/administrador/comprobantes/"+o.id+"/pdf"} className="font-bold text-blue-800 underline">Descargar PDF</a>:"No disponible"}</td><td className={td}><a target="_blank" rel="noreferrer" href={"/verificar-pago/"+o.id} className="text-blue-800 underline">Consultar QR</a></td></tr>})}</tbody></table></div>}
 <p className="text-sm text-slate-600">Últimos 500 comprobantes de la búsqueda. Cada número es único y se asigna al confirmar el pago o la bonificación. El PDF se genera al descargarlo; no se guardan archivos duplicados. No reemplaza la factura fiscal.</p>
 </div></main>
}
