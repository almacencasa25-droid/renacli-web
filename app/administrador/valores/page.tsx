import {redirect} from "next/navigation"
import {authEconomia,dbEconomia,dinero,importe,conceptos,campo,boton,th,td} from "../economia"
export const dynamic="force-dynamic"
const BASE="/administrador/valores"
async function guardar(form:FormData){
 "use server"
 await authEconomia()
 const codigo=String(form.get("codigo")||""),raw=String(form.get("importe")||"").trim(),monto=importe(raw)
 const d=String(form.get("descuento")||"").trim().replace(",",".")
 if(!Object.hasOwn(conceptos,codigo)||!/^\d{1,3}(\.\d{1,2})?$/.test(d)||Number(d)>100||(raw&&!monto))redirect(BASE+"?resultado=datos")
 const {error}=await dbEconomia().from("renacli_valores").update({importe:monto,descuento:Number(d),actualizado_en:new Date().toISOString()}).eq("codigo",codigo)
 redirect(BASE+"?resultado="+(error?"error":"ok"))
}
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string}>}){
 await authEconomia()
 const {resultado}=await searchParams
 const {data,error}=await dbEconomia().from("renacli_valores").select("codigo,importe,descuento,actualizado_en")
 const rows=(data||[]).sort((a,b)=>Object.keys(conceptos).indexOf(a.codigo)-Object.keys(conceptos).indexOf(b.codigo))
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1500px] space-y-4">
 <header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Valores</h1><p className="mt-1 text-sm">Tarifas y descuentos generales en pesos argentinos.</p></header>
 {resultado&&<p role="status" className="rounded-lg border bg-white p-3">{resultado==="ok"?"Valor guardado. Se aplicará a nuevas órdenes; las anteriores no cambian.":resultado==="datos"?"Revisá el importe y el porcentaje (0 a 100).":"No se pudo guardar el valor."}</p>}
 {error?<p className="rounded bg-white p-4 text-red-700">No se pudieron cargar los valores.</p>:<div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[850px]"><thead><tr>{["Concepto","Precio de lista","Descuento %","Precio final","Acción"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>
 {rows.map(r=><tr key={r.codigo}><td className={td+" font-bold"}>{conceptos[r.codigo]}</td><td className={td}><input form={"valor-"+r.codigo} name="importe" type="number" min="0.01" max="9999999999.99" step=".01" defaultValue={r.importe??""} placeholder="Sin configurar" className={campo}/></td><td className={td}><input form={"valor-"+r.codigo} name="descuento" type="number" required min="0" max="100" step=".01" defaultValue={r.descuento} className={campo}/></td><td className={td+" font-bold"}>{r.importe==null?"Sin configurar":dinero(Math.round(Number(r.importe)*(100-Number(r.descuento)))/100)}</td><td className={td}><form id={"valor-"+r.codigo} action={guardar}><input type="hidden" name="codigo" value={r.codigo}/><button className={boton}>Guardar</button></form></td></tr>)}
 </tbody></table></div>}
 <p className="rounded-lg border bg-white p-4 text-sm text-slate-700">Alta significa primera matriculación. El descuento se aplica sobre el precio de lista. Un descuento del 100% requiere registrar una bonificación, no un enlace de cobro. Las tarifas futuras de renovación y ampliación quedan preparadas; la integración automática continúa limitada al cobro piloto hasta comprobar su acreditación.</p>
 </div></main>
}
