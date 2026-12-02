"use client"

import {useState} from "react"

type Props={
 id:string
 matricula:string
 titular:string
 mes:string
 hoy:string
 origenes:{value:string;label:string}[]
 guardar:(form:FormData)=>Promise<void>
 bonificar:(form:FormData)=>Promise<void>
}
const campo="w-full rounded-md border border-slate-300 bg-slate-100 p-2.5 text-slate-900"
const td="whitespace-nowrap border-b border-slate-200 px-3 py-3 text-sm"
export default function FilaHistorico({id,matricula,titular,mes,hoy,origenes,guardar,bonificar}:Props){
 const [modo,setModo]=useState<"pago"|"bonificacion">("pago")
 const pagoId="historico-pago-"+id
 return <tr>
 <td className={td}>{matricula}</td>
 <td className={td}>{titular}</td>
 <td className={td}><button type="button" aria-pressed={modo==="bonificacion"} onClick={()=>setModo(m=>m==="pago"?"bonificacion":"pago")} className={"rounded-lg border px-3 py-2.5 font-bold "+(modo==="bonificacion"?"border-blue-800 bg-blue-800 text-white":"border-blue-300 bg-blue-100 text-blue-900 hover:bg-blue-200")}>{modo==="bonificacion"?"Bonificación 100% seleccionada":"Bonificar 100%"}</button></td>
 {modo==="bonificacion"?<td colSpan={5} className={td}>
 <form action={bonificar} className="flex flex-wrap items-end gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
 <input type="hidden" name="id" value={id}/><input type="hidden" name="mes" value={mes}/>
 <label className="grid min-w-[210px] flex-1 gap-1 font-semibold">Motivo de bonificación<input name="motivo" required minLength={3} maxLength={400} placeholder="Socio, promoción..." className={campo}/></label>
 <label className="flex items-center gap-2 pb-2"><input type="checkbox" name="confirmar" required/> Confirmo que no se cobró</label>
 <button type="submit" className="rounded-lg bg-blue-800 px-4 py-2.5 font-bold text-white">Guardar bonificación</button>
 <button type="button" onClick={()=>setModo("pago")} className="rounded-lg border bg-white px-3 py-2.5 font-bold text-slate-700">Cancelar</button>
 <p className="basis-full text-xs text-blue-900">Importe a cobrar: $0. No requiere fecha, importe ni medio de pago.</p>
 </form>
 </td>:<>
 <td className={td}><input form={pagoId} name="importe" type="number" min=".01" max="9999999999.99" step=".01" required className={campo}/></td>
 <td className={td}><input form={pagoId} name="fecha" type="date" required max={hoy} className={campo}/></td>
 <td className={td}><input form={pagoId} name="medio" required maxLength={100} placeholder="Transferencia, efectivo..." className={campo}/></td>
 <td className={td}><select form={pagoId} name="origen" className={campo}>{origenes.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></td>
 <td className={td}><form id={pagoId} action={guardar} className="flex items-center gap-2"><input type="hidden" name="id" value={id}/><input type="hidden" name="mes" value={mes}/><label><input name="confirmar" type="checkbox" required/> Verificado</label><button type="submit" className="rounded-lg bg-blue-800 px-4 py-2.5 font-bold text-white">Guardar pago</button></form></td>
 </>}
 </tr>
}
