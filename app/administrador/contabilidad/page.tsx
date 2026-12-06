import FilaHistorico from "./fila-historico"
import {redirect} from "next/navigation"
import {authEconomia,dbEconomia,dinero,hoy,dia,fechaCorta,importe,fechaValida,campo,boton,th,td,centavos} from "../economia"
export const dynamic="force-dynamic"
const BASE="/administrador/contabilidad"
const origenes=["cuenta","socio1","socio2"]
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function volver(form:FormData,r:string):never{const mes=String(form.get("mes")||"");redirect(BASE+"?resultado="+r+(/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(mes)?"&mes="+mes:""))}
async function guardarSocios(form:FormData){
 "use server"
 await authEconomia()
 const socio1=String(form.get("socio1")||"").trim(),socio2=String(form.get("socio2")||"").trim()
 if(!socio1||!socio2||socio1.length>100||socio2.length>100||socio1.toLowerCase()===socio2.toLowerCase())volver(form,"datos")
 const {error}=await dbEconomia().from("renacli_socios_config").update({socio1,socio2}).eq("id",1)
 volver(form,error?"error":"ok")
}
async function movimiento(form:FormData){
 "use server"
 await authEconomia()
 const fecha=String(form.get("fecha")||""),tipo=String(form.get("tipo")||""),detalle=String(form.get("detalle")||"").trim(),origen=String(form.get("origen")||""),monto=importe(form.get("importe"))
 if(!fechaValida(fecha)||fecha>hoy()||!["egreso","retiro"].includes(tipo)||!origenes.includes(origen)||(tipo==="retiro"&&origen==="cuenta")||!monto||detalle.length<3||detalle.length>500)volver(form,"datos")
 const {error}=await dbEconomia().from("renacli_movimientos").insert({fecha,tipo,detalle,origen,importe:monto})
 volver(form,error?"error":"ok")
}
async function modificarMovimiento(form:FormData){
 "use server"
 await authEconomia()
 const id=String(form.get("id")||""),fecha=String(form.get("fecha")||""),tipo=String(form.get("tipo")||""),detalle=String(form.get("detalle")||"").trim(),origen=String(form.get("origen")||""),monto=importe(form.get("importe"))
 if(!uuid.test(id)||!fechaValida(fecha)||fecha>hoy()||!["egreso","retiro"].includes(tipo)||!origenes.includes(origen)||(tipo==="retiro"&&origen==="cuenta")||!monto||detalle.length<3||detalle.length>500||form.get("confirmar")!=="on")volver(form,"datos")
 const {error,data}=await dbEconomia().from("renacli_movimientos").update({fecha,tipo,detalle,origen,importe:monto}).eq("id",id).is("anulado_en",null).select("id")
 volver(form,error||!data?.length?"error":"modificado")
}
async function completarHistorico(form:FormData){
 "use server"
 await authEconomia()
 const id=String(form.get("id")||""),fecha=String(form.get("fecha")||""),monto=importe(form.get("importe")),origen=String(form.get("origen")||""),medio=String(form.get("medio")||"").trim()
 if(!uuid.test(id)||!fechaValida(fecha)||fecha>hoy()||!monto||!origenes.includes(origen)||!medio||medio.length>100||form.get("confirmar")!=="on")volver(form,"datos")
 const db=dbEconomia()
 const {data:o,error:e}=await db.from("renacli_ordenes_pago").select("detalle").eq("id",id).eq("estado","pagado_manual").is("importe",null).maybeSingle()
 if(e||!o)volver(form,"error")
 const {error,data}=await db.from("renacli_ordenes_pago").update({importe:monto,fecha_contable:fecha,origen_contable:origen,medio_contable:medio,detalle:(o.detalle||"")+" Datos contables completados por administración."}).eq("id",id).eq("estado","pagado_manual").is("importe",null).select("id")
 volver(form,error||!data?.length?"error":"ok")
}
async function bonificarHistorico(form:FormData){
 "use server"
 await authEconomia()
 const id=String(form.get("id")||""),motivo=String(form.get("motivo")||"").trim()
 if(!uuid.test(id)||motivo.length<3||motivo.length>400||form.get("confirmar")!=="on")volver(form,"datos")
 const db=dbEconomia()
 const {data:o,error:e}=await db.from("renacli_ordenes_pago").select("detalle").eq("id",id).eq("tipo","regularizacion").eq("estado","pagado_manual").is("importe",null).is("comprobante_numero",null).is("orden_mp_id",null).maybeSingle()
 if(e||!o)volver(form,"error")
 const {error,data}=await db.from("renacli_ordenes_pago").update({estado:"bonificado",importe:0,detalle:(o.detalle||"")+" | Rectificación administrativa: bonificación del 100%. Motivo: "+motivo+". Sin ingreso de dinero.",aplicado_en:new Date().toISOString()}).eq("id",id).eq("tipo","regularizacion").eq("estado","pagado_manual").is("importe",null).is("comprobante_numero",null).is("orden_mp_id",null).select("id")
 volver(form,error||!data?.length?"error":"bonificado")
}
async function conciliarMP(form:FormData){
 "use server"
 await authEconomia()
 const id=String(form.get("id")||""),raw=String(form.get("neto")||"").trim().replace(",",".")
 const prevista=String(form.get("prevista")||""),confirmada=String(form.get("liberada")||"")
 if(!uuid.test(id)||!/^\d{1,10}(\.\d{1,2})?$/.test(raw)||(prevista&&!fechaValida(prevista))||(confirmada&&(!fechaValida(confirmada)||confirmada>hoy()))||form.get("confirmar")!=="on")volver(form,"datos")
 const db=dbEconomia()
 const {data:o,error:e}=await db.from("renacli_ordenes_pago").select("importe,estado,orden_mp_id").eq("id",id).maybeSingle()
 if(e||!o||!o.orden_mp_id||!["aplicado","pagado"].includes(o.estado)||o.importe==null||centavos(raw)>centavos(o.importe))volver(form,"datos")
 const {error,data}=await db.from("renacli_ordenes_pago").update({neto_mp:Number(raw),liberacion_prevista:prevista||null,liberacion_confirmada:confirmada||null,conciliacion_mp_en:new Date().toISOString()}).eq("id",id).eq("estado",o.estado).eq("importe",o.importe).select("id")
 volver(form,error||!data?.length?"error":"conciliado")
}
async function todas(query:any):Promise<{rows:any[];error:boolean}>{
 const rows:any[]=[]
 for(let offset=0;;offset+=500){const {data,error}=await query.range(offset,offset+499);if(error)return {rows:[],error:true};rows.push(...(data||[]));if(!data||data.length<500)return {rows,error:false}}
}
export default async function Page({searchParams}:{searchParams:Promise<{resultado?:string;mes?:string}>}){
 await authEconomia()
 const {resultado,mes:raw}=await searchParams
 const mes=/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(raw||"")?raw!:""
 const db=dbEconomia()
 const [ordenes,movs,config]=await Promise.all([
  todas(db.from("renacli_ordenes_pago").select("id,matriculado_id,matricula_snapshot,acreditacion_snapshot,tipo,estado,importe,fecha_contable,origen_contable,medio_contable,pagado_en,detalle,comprobante_numero,comprobante_titular,comprobante_ciudad,comprobante_concepto,comprobante_emitido_en,aplicado_en,orden_mp_id,neto_mp,liberacion_prevista,liberacion_confirmada").in("estado",["aplicado","pagado","pagado_manual","revision","bonificado"]).order("creado_en",{ascending:false}).order("id")),
  todas(db.from("renacli_movimientos").select("*").is("anulado_en",null).order("fecha",{ascending:false}).order("id")),
  db.from("renacli_socios_config").select("socio1,socio2").eq("id",1).single()
 ])
 const socios={socio1:config.data?.socio1||"Socio 1",socio2:config.data?.socio2||"Socio 2"}
 const origen=(v:string)=>v==="cuenta"?"Cuenta RENACLI":v==="socio1"?socios.socio1:socios.socio2
 const ids=Array.from(new Set(ordenes.rows.map(o=>o.matriculado_id).filter(x=>x!=null)))
 const titulares=new Map<string,any>()
 let errorTitulares=false
 for(let i=0;i<ids.length;i+=100){const {data,error}=await db.from("matriculados").select("id,numero_matricula,apellido_nombre,localidad,provincia,fecha_emision").in("id",ids.slice(i,i+100));if(error)errorTitulares=true;for(const t of data||[])titulares.set(String(t.id),t)}
 function titular(o:any){const t=titulares.get(String(o.matriculado_id));return t?.numero_matricula===o.matricula_snapshot?t:null}
 function datos(o:any){const t=titular(o);return {nombre:o.comprobante_titular||t?.apellido_nombre||"Sin verificar",ciudad:o.comprobante_ciudad||[t?.localidad,t?.provincia].filter(Boolean).join(", ")||"Sin informar",concepto:o.comprobante_concepto||(o.tipo==="renovacion"||(o.tipo==="regularizacion"&&t?.fecha_emision&&o.acreditacion_snapshot>t.fecha_emision)?"Renovación":"Alta")}}
 const incompletos=ordenes.rows.filter(o=>o.estado==="pagado_manual"&&o.importe==null)
 const revisar=ordenes.rows.filter(o=>o.estado==="revision")
 const bonificados=ordenes.rows.filter(o=>o.estado==="bonificado").map(o=>({...o,...datos(o),fecha:dia(o.comprobante_emitido_en||o.aplicado_en)})).filter(o=>!mes||o.fecha.startsWith(mes))
 const cobros=ordenes.rows.filter(o=>["aplicado","pagado","pagado_manual"].includes(o.estado)&&o.importe!=null&&(o.estado==="pagado_manual"?o.fecha_contable&&o.origen_contable:o.pagado_en)).map(o=>({...o,...datos(o),fecha:o.estado==="pagado_manual"?o.fecha_contable:dia(o.pagado_en),origen:o.estado==="pagado_manual"?o.origen_contable:"cuenta",medio:o.estado==="pagado_manual"?o.medio_contable:"Mercado Pago",bruto:o.importe,neto:o.estado==="pagado_manual"?o.importe:o.neto_mp,fechaDisponible:o.estado==="pagado_manual"?o.fecha_contable:o.liberacion_confirmada})).filter(o=>!mes||o.fecha.startsWith(mes))
 const sinConciliar=cobros.filter(o=>o.neto==null)
 const ingresos=cobros.filter(o=>o.neto!=null).map(o=>({...o,importe:o.neto}))
 const porLiberar=ingresos.filter(o=>!o.fechaDisponible)
 const disponible=ingresos.filter(o=>!!o.fechaDisponible)
 const cobrosMP=cobros.filter(o=>o.orden_mp_id&&o.estado!=="pagado_manual")
 const movimientos=movs.rows.filter(m=>!mes||m.fecha.startsWith(mes))
 const activos=movimientos.filter(m=>!m.anulado_en)
 const egresos=activos.filter(m=>m.tipo==="egreso"),retiros=activos.filter(m=>m.tipo==="retiro")
 const sumar=(rows:any[])=>rows.reduce((s,r)=>s+centavos(r.importe),0)
 const totalI=sumar(ingresos),totalE=sumar(egresos),neto=totalI-totalE
 const mitad1=Math.floor(neto/2),mitad2=neto-mitad1
 const recibido1=sumar(ingresos.filter(o=>o.origen==="socio1")),recibido2=sumar(ingresos.filter(o=>o.origen==="socio2"))
 const adelanto1=sumar(egresos.filter(m=>m.origen==="socio1")),adelanto2=sumar(egresos.filter(m=>m.origen==="socio2"))
 const retiro1=sumar(retiros.filter(m=>m.origen==="socio1")),retiro2=sumar(retiros.filter(m=>m.origen==="socio2"))
 const saldo1=mitad1+adelanto1-recibido1-retiro1,saldo2=mitad2+adelanto2-recibido2-retiro2
 const caja=sumar(disponible.filter(o=>o.origen==="cuenta"))-sumar(egresos.filter(m=>m.origen==="cuenta"))-retiro1-retiro2
 const netoPendiente=sumar(porLiberar),brutoMP=cobrosMP.reduce((s,o)=>s+centavos(o.bruto),0),descuentosMP=cobrosMP.filter(o=>o.neto!=null).reduce((s,o)=>s+centavos(o.bruto)-centavos(o.neto),0)
 const falla=ordenes.error||movs.error||!!config.error||errorTitulares
 const moneda=(n:number)=>dinero(n/100)
 const celdas=["Fecha cobro","Matrícula","Titular","Ciudad","Concepto","Bruto","Descuentos MP","Neto","Disponibilidad","Medio / destino","Comprobante"]
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px] space-y-4">
 <header className="rounded-xl bg-[#1b3a6b] p-5 text-white"><h1 className="text-2xl font-bold">Contabilidad</h1><p className="mt-1 text-sm">Control interno de ingresos, egresos y liquidación de socios al 50%.</p></header>
 {resultado&&<p role="status" className="rounded border bg-white p-3">{resultado==="bonificado"?"Bonificación registrada. No se suma dinero a los ingresos.":resultado==="conciliado"?"Conciliación guardada.":resultado==="modificado"?"Movimiento modificado. Se actualizaron los totales y los saldos de los socios.":resultado==="ok"?"Movimiento o configuración guardados.":resultado==="datos"?"Revisá los datos, la fecha y la confirmación.":"No se pudo guardar. Revisá los datos y reintentá."}</p>}
 <div className="flex flex-wrap items-center gap-3"><form className="flex flex-wrap items-center gap-2"><label>Mes <input type="month" name="mes" defaultValue={mes} className={campo+" w-auto"}/></label><button className={boton}>Consultar</button><a href={BASE} className="font-bold text-blue-800 underline">Todo el historial</a></form><span className="text-sm text-slate-600">{mes?"Período "+mes:"Historial completo"}</span></div>
 {falla?<p className="rounded border bg-red-50 p-4 text-red-800">No se pudieron leer todos los datos. No se muestran totales parciales.</p>:<>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Ingresos netos registrados",totalI],["Egresos",totalE],["Resultado neto (incluye a liberar)",neto],["Movimiento de cuenta liberado",caja],["Mercado Pago bruto",brutoMP],["Descuentos Mercado Pago",descuentosMP],["Neto pendiente de liberación",netoPendiente]].map(([k,v])=><div key={String(k)} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-600">{k}</p><p className="mt-1 text-xl font-bold">{moneda(Number(v))}</p></div>)}</div>
 <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[850px]"><thead><tr>{["Socio","50% neto","Adelantó gastos","Cobros personales","Retiros / reintegros","Saldo a liquidar previsto"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{[[socios.socio1,mitad1,adelanto1,recibido1,retiro1,saldo1],[socios.socio2,mitad2,adelanto2,recibido2,retiro2,saldo2]].map((r,i)=><tr key={i}><td className={td+" font-bold"}>{r[0]}</td>{r.slice(1).map((v,j)=><td key={j} className={td+(j===4?" font-bold":"")}>{moneda(Number(v))}</td>)}</tr>)}</tbody></table></div>
 <p className="text-sm text-slate-600">Saldo = 50% del resultado neto + gastos adelantados − cobros personales − retiros/reintegros ya recibidos. Un saldo negativo indica dinero a aportar o compensar. El reparto se calcula sobre importes netos registrados, incluidos los pendientes de liberación. No liquidar dinero todavía no disponible. El movimiento de cuenta incluye únicamente cobros confirmados como liberados en el período de cobro; no es un saldo bancario. Los retiros no son gastos.</p>
 {(sinConciliar.length>0||porLiberar.length>0)&&<p className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">{sinConciliar.length} cobros sin neto informado (excluidos de la liquidación) y {porLiberar.length} cobros con neto pendiente de liberación. Neto a liberar: {moneda(netoPendiente)}. Confirmá disponibilidad antes de repartir.</p>}
 {(incompletos.length>0||revisar.length>0)&&<p className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">{incompletos.length} pagos históricos sin importe y {revisar.length} operaciones en revisión no integran el total. No liquidar como definitivo hasta completar y conciliar.</p>}
 </>}
 <div className="grid gap-3 lg:grid-cols-2">
 <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-bold">Registrar gasto / retiro de socio</summary><form action={movimiento} className="mt-3 grid gap-3 sm:grid-cols-2"><input type="hidden" name="mes" value={mes}/>
 <label>Tipo<select name="tipo" className={campo}><option value="egreso">Gasto de RENACLI</option><option value="retiro">Retiro o reintegro desde cuenta</option></select></label>
 <label>Fecha<input name="fecha" required type="date" max={hoy()} defaultValue={hoy()} className={campo}/></label>
 <label>Importe<input name="importe" required type="number" min=".01" max="9999999999.99" step=".01" className={campo}/></label>
 <label>Pagado por / socio receptor<select name="origen" className={campo}>{origenes.map(o=><option key={o} value={o}>{origen(o)}</option>)}</select></label>
 <label className="sm:col-span-2">Detalle<input name="detalle" required minLength={3} maxLength={500} placeholder="Ej.: compra de impresora" className={campo}/></label>
 <button className={boton+" sm:col-span-2"}>Registrar movimiento</button></form></details>
 <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-bold">Nombres de los socios (50% cada uno)</summary><form action={guardarSocios} className="mt-3 grid gap-3"><input type="hidden" name="mes" value={mes}/><label>Socio 1<input name="socio1" defaultValue={socios.socio1} required maxLength={100} className={campo}/></label><label>Socio 2<input name="socio2" defaultValue={socios.socio2} required maxLength={100} className={campo}/></label><button className={boton}>Guardar nombres</button></form></details>
 </div>
 <h2 className="text-lg font-bold">Egresos, retiros y reintegros</h2>
 <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[900px]"><thead><tr>{["Fecha","Tipo","Detalle","Importe","Pagado por / receptor","Estado","Acción"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{activos.length===0?<tr><td colSpan={7} className={td}>Sin movimientos registrados.</td></tr>:activos.map(m=><tr key={m.id}>{[fechaCorta(m.fecha),m.tipo==="egreso"?"Gasto":"Retiro/reintegro",m.detalle,dinero(m.importe),origen(m.origen),"Vigente"].map((v,i)=><td key={i} className={td}>{v}</td>)}<td className={td+" align-top"}><details><summary className="cursor-pointer font-bold text-blue-800 hover:text-blue-600">Modificar</summary><form action={modificarMovimiento} className="mt-3 grid min-w-[270px] gap-2 whitespace-normal rounded-xl border border-blue-200 bg-blue-50 p-3"><input type="hidden" name="id" value={m.id}/><input type="hidden" name="mes" value={mes}/><label>Fecha<input name="fecha" type="date" required max={hoy()} defaultValue={m.fecha} className={campo}/></label><label>Tipo<select name="tipo" defaultValue={m.tipo} className={campo}><option value="egreso">Gasto de RENACLI</option><option value="retiro">Retiro o reintegro</option></select></label><label>Detalle<input name="detalle" required minLength={3} maxLength={500} defaultValue={m.detalle} className={campo}/></label><label>Importe<input name="importe" type="number" required min=".01" max="9999999999.99" step=".01" defaultValue={String(m.importe)} className={campo}/></label><label>Pagado por / socio receptor<select name="origen" defaultValue={m.origen} className={campo}>{origenes.map(o=><option key={o} value={o}>{origen(o)}</option>)}</select></label><label className="flex items-start gap-2 text-xs"><input type="checkbox" name="confirmar" required className="mt-0.5"/>Confirmo la corrección del movimiento.</label><button className="rounded-lg bg-emerald-700 p-2 font-bold text-white hover:bg-emerald-800">Guardar cambios</button></form></details></td></tr>)}</tbody></table></div>
 <h2 className="text-lg font-bold">Conciliación de Mercado Pago</h2>
 <p className="text-sm text-slate-600">Registrá el importe neto informado por Mercado Pago, la fecha prevista y, solo cuando veas el dinero disponible, la fecha real de liberación. No vuelvas a cargar estas mismas deducciones como gastos.</p>
 {cobrosMP.map(o=><details key={o.id} className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-bold">{o.matricula_snapshot} · Bruto {dinero(o.bruto)} · Neto {o.neto==null?"Pendiente de informar":dinero(o.neto)} · {o.liberacion_confirmada?"Liberado":o.liberacion_prevista?"A liberar "+fechaCorta(o.liberacion_prevista):"Sin fecha confirmada"}</summary><form action={conciliarMP} className="mt-3 grid gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={o.id}/><input type="hidden" name="mes" value={mes}/><label>Importe neto según Mercado Pago<input name="neto" type="number" min="0" max={Number(o.bruto)} step=".01" required defaultValue={o.neto??""} className={campo}/></label><label>Fecha prevista de liberación<input type="date" name="prevista" defaultValue={o.liberacion_prevista||""} className={campo}/></label><label>Fecha de liberación comprobada (dejar vacía si pendiente)<input type="date" name="liberada" max={hoy()} defaultValue={o.liberacion_confirmada||""} className={campo}/></label><label><input name="confirmar" type="checkbox" required/> Confirmo estos datos según Mercado Pago</label><button className={boton+" sm:col-span-2"}>Guardar conciliación</button></form></details>)}
 <h2 className="text-lg font-bold">Ingresos y cobros pendientes de liberación</h2>
 <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[1150px]"><thead><tr>{celdas.map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{cobros.length===0?<tr><td colSpan={11} className={td}>No hay cobros para este período.</td></tr>:cobros.map(o=><tr key={o.id}>{[fechaCorta(o.fecha),o.matricula_snapshot||"—",o.nombre,o.ciudad,o.concepto,dinero(o.bruto),o.neto==null?"Sin conciliar":moneda(centavos(o.bruto)-centavos(o.neto)),o.neto==null?"Sin conciliar":dinero(o.neto),o.fechaDisponible?"Liberado "+fechaCorta(o.fechaDisponible):o.liberacion_prevista?"A liberar "+fechaCorta(o.liberacion_prevista):"Pendiente",o.medio+" / "+origen(o.origen)].map((v,i)=><td className={td} key={i}>{v}</td>)}<td className={td}>{o.comprobante_numero?<a href="/administrador/comprobantes" className="font-bold text-blue-800 underline">{o.comprobante_numero}</a>:"—"}</td></tr>)}</tbody></table></div>
 <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-bold text-blue-800">Bonificaciones ({bonificados.length}) · $0 de ingresos</summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[900px]"><thead><tr>{["Fecha","Matrícula","Titular","Ciudad","Concepto","Importe","Estado","Comprobante"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{bonificados.length===0?<tr><td colSpan={8} className={td}>Sin bonificaciones para este período.</td></tr>:bonificados.map(o=><tr key={o.id}>{[fechaCorta(o.fecha),o.matricula_snapshot,o.nombre,o.ciudad,o.concepto,dinero(0)].map((v,i)=><td key={i} className={td}>{v}</td>)}<td className={td+" font-bold text-blue-800"}>Bonificado 100%</td><td className={td}>{o.comprobante_numero?<a href={"/administrador/comprobantes?q="+encodeURIComponent(o.comprobante_numero)} className="font-bold text-blue-800 underline">{o.comprobante_numero}</a>:"—"}</td></tr>)}</tbody></table></div><p className="mt-2 text-sm text-slate-600">Las bonificaciones no integran los ingresos ni los gastos del reparto entre socios.</p></details>

 {incompletos.length>0&&<details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-bold">Completar pagos históricos ({incompletos.length})</summary><p className="my-2 text-sm text-slate-600">Registrá el monto, fecha y medio real, o elegí Bonificar 100% si no se cobró. La bonificación no requiere importe ni fecha de pago.</p><div className="overflow-x-auto"><table className="w-full min-w-[1150px]"><thead><tr>{["Matrícula","Titular","Bonificación","Importe real","Fecha del pago","Medio de pago","Recibido por","Confirmar"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{incompletos.map(o=><FilaHistorico key={o.id} id={o.id} matricula={o.matricula_snapshot} titular={datos(o).nombre} mes={mes} hoy={hoy()} origenes={origenes.map(x=>({value:x,label:origen(x)}))} guardar={completarHistorico} bonificar={bonificarHistorico}/>)}</tbody></table></div></details>}
 <p className="text-sm text-slate-600">Mercado Pago: el comprobante conserva el bruto pagado por el cliente, pero el reparto toma el neto conciliado. No dupliques comisiones o retenciones ya descontadas del neto; registrá solo otros gastos reales. Control interno; no sustituye la contabilidad fiscal.</p>
 </div></main>
}
