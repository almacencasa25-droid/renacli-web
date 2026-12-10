"use client"
import {useState} from "react"
import RespuestasRapidas,{prepararRespuesta,buscarRespuestas,SelectorRespuestas} from "../../../components/respuestas-rapidas"
type Item={codigo:string;categoria:string;titulo:string;texto:string;renderizado:string}
const input="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-slate-900"
const btn="rounded-lg bg-blue-800 px-3 py-2 text-sm font-bold text-white hover:bg-blue-900"
export default function BancoManual({items,guardarAction,eliminarAction,error}:{items:Item[];guardarAction:(f:FormData)=>Promise<void>;eliminarAction:(f:FormData)=>Promise<void>;error:string}){
 const [buscar,setBuscar]=useState("")
 const [categoria,setCategoria]=useState("")
 const [seleccion,setSeleccion]=useState("")
 const [copiado,setCopiado]=useState("")
 const [edicion,setEdicion]=useState("")
 const filtrados=buscarRespuestas(items,buscar,categoria)
 const actual=filtrados.find(i=>i.codigo===seleccion)||filtrados[0]
 async function copiar(i:Item){
   try{await navigator.clipboard.writeText(prepararRespuesta(i));setCopiado(i.codigo)}catch{setCopiado("error")}
 }
 return <section className="mt-5 space-y-4 rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-teal-50 p-4 text-slate-900 shadow-sm">
 <h2 className="text-xl font-bold">Banco de respuestas manuales · WhatsApp</h2>
 <p className="text-sm text-slate-600">Buscá una consulta, copiá la respuesta y pegala en WhatsApp. No se envía nada automáticamente. Los aranceles y promociones se consultan desde Valores al cargar esta página.</p>
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
 <SelectorRespuestas items={items} buscar={buscar} categoria={categoria} actual={actual} onBuscar={v=>{setBuscar(v);setSeleccion("");setEdicion("");setCopiado("")}} onCategoria={v=>{setCategoria(v);setSeleccion("");setEdicion("");setCopiado("")}} onElegir={v=>{setSeleccion(v.codigo);setEdicion("");setCopiado("")}}/>
 {actual?<div className="min-w-0 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
 <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Vista previa del mensaje</p>
 <h3 className="text-lg font-bold">{actual.titulo}</h3>
 <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>copiar(actual)} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800">{copiado===actual.codigo?"Copiado":"Copiar para WhatsApp"}</button><button type="button" onClick={()=>setEdicion(edicion===actual.codigo?"":actual.codigo)} className={btn}>Editar</button></div>
 {copiado==="error"&&<p role="alert" className="text-sm text-red-700">No se pudo copiar automáticamente. Seleccioná el texto del mensaje y copialo manualmente.</p>}
 <textarea readOnly aria-label="Mensaje listo para copiar" value={prepararRespuesta(actual)} rows={Math.min(22,Math.max(7,actual.renderizado.split("\n").length+4))} className={input+" resize-y bg-white leading-relaxed"}/>
 {edicion===actual.codigo&&<><form key={actual.codigo} action={guardarAction} className="grid gap-2"><input type="hidden" name="codigo" value={actual.codigo}/><label>Título<input name="titulo" defaultValue={actual.titulo} required maxLength={160} className={input}/></label><label>Categoría<input name="categoria" defaultValue={actual.categoria} required maxLength={100} className={input}/></label><label>Plantilla<textarea name="texto" defaultValue={actual.texto} required maxLength={10000} rows={8} className={input}/></label><p className="text-xs text-slate-600">Variables disponibles: {"{{aranceles}}"}, {"{{promocion_alta}}"}, {"{{precio_inscripcion}}"}, {"{{precio_renovacion}}"}, {"{{precio_ampliacion}}"}. Conservá las variables para que los importes se actualicen.</p><button className={btn}>Guardar cambios</button></form><form action={eliminarAction} className="mt-4 flex flex-wrap items-center gap-2"><input type="hidden" name="codigo" value={actual.codigo}/><label className="text-sm"><input name="confirmar" type="checkbox" required/> Confirmar eliminación</label><button className="rounded border border-red-300 px-3 py-2 font-bold text-red-700">Eliminar respuesta manual</button></form></>}
 </div>:<p className="p-4 text-slate-600">No hay respuestas para esta búsqueda.</p>}
 </div>
 <details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold text-blue-800">+ Agregar respuesta</summary><form action={guardarAction} className="mt-3 grid gap-2"><input name="titulo" required maxLength={160} placeholder="Título" className={input}/><input name="categoria" required maxLength={100} placeholder="Categoría" className={input}/><textarea name="texto" required maxLength={10000} rows={5} placeholder="Mensaje para WhatsApp" className={input}/><button className={btn}>Guardar nueva respuesta</button></form></details>
 <details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold text-green-800">Combinar varias respuestas en un mensaje</summary><div className="mt-3"><RespuestasRapidas items={items} error={error}/></div></details>
 </section>
}
