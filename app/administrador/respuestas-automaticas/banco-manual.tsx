"use client"
import {useRef,useState} from "react"
import RespuestasRapidas,{prepararRespuesta,buscarRespuestas} from "../../../components/respuestas-rapidas"
type Item={codigo:string;categoria:string;titulo:string;texto:string;renderizado:string}
const input="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-slate-900"
const btn="rounded-lg bg-blue-800 px-3 py-2 text-sm font-bold text-white hover:bg-blue-900"
export default function BancoManual({items,guardarAction,eliminarAction,error}:{items:Item[];guardarAction:(f:FormData)=>Promise<void>;eliminarAction:(f:FormData)=>Promise<void>;error:string}){
 const [buscar,setBuscar]=useState("")
 const [categoria,setCategoria]=useState("")
 const [seleccion,setSeleccion]=useState("")
 const [copiado,setCopiado]=useState("")
 const [edicion,setEdicion]=useState("")
 const listaRef=useRef<HTMLDivElement>(null)
 const categorias=Array.from(new Set(items.map(i=>i.categoria))).sort()
 const filtrados=buscarRespuestas(items,buscar,categoria)
 const actual=filtrados.find(i=>i.codigo===seleccion)||filtrados[0]
 async function copiar(i:Item){
   try{await navigator.clipboard.writeText(prepararRespuesta(i));setCopiado(i.codigo)}catch{setCopiado("error")}
 }
 return <section className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
 <h2 className="text-xl font-bold">Banco de respuestas manuales · WhatsApp</h2>
 <p className="text-sm text-slate-600">Buscá una consulta, copiá la respuesta y pegala en WhatsApp. No se envía nada automáticamente. Los aranceles y promociones se consultan desde Valores al cargar esta página.</p>
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 <details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold text-green-800">Combinar varias respuestas en un mensaje</summary><div className="mt-3"><RespuestasRapidas items={items} error={error}/></div></details>
 <div className="grid gap-2 sm:grid-cols-2"><input aria-label="Buscar respuestas" value={buscar} onChange={e=>{setBuscar(e.target.value);setSeleccion("");setEdicion("");setCopiado("");listaRef.current?.scrollTo({top:0})}} placeholder="Ej.: app, pago, certificado..." autoComplete="off" className={input}/><select aria-label="Categoría" value={categoria} onChange={e=>{setCategoria(e.target.value);setSeleccion("");setEdicion("");setCopiado("");listaRef.current?.scrollTo({top:0})}} className={input}><option value="">Todas las categorías</option>{categorias.map(c=><option key={c}>{c}</option>)}</select></div>
 <details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold text-blue-800">+ Agregar respuesta</summary><form action={guardarAction} className="mt-3 grid gap-2"><input name="titulo" required maxLength={160} placeholder="Título" className={input}/><input name="categoria" required maxLength={100} placeholder="Categoría" className={input}/><textarea name="texto" required maxLength={10000} rows={5} placeholder="Mensaje para WhatsApp" className={input}/><button className={btn}>Guardar nueva respuesta</button></form></details>
 <div className="grid gap-4 lg:grid-cols-[minmax(230px,1fr)_minmax(0,2fr)]">
 <div ref={listaRef} className="max-h-[65vh] space-y-1 overflow-y-auto rounded-lg border bg-slate-50 p-2">
 <p role="status" className="px-2 text-xs text-slate-600">{filtrados.length} respuestas{buscar.trim()?" · ordenadas por relevancia":""}</p>
 {filtrados.map((i,n)=><button type="button" key={i.codigo} onClick={()=>{setSeleccion(i.codigo);setEdicion("");setCopiado("")}} className={"block w-full rounded-lg border p-2 text-left "+(actual?.codigo===i.codigo?"border-blue-400 bg-blue-100":"border-slate-200 bg-white hover:bg-slate-100")}><strong className="block text-sm">{i.titulo}</strong><span className="text-xs text-slate-600">{i.categoria}</span>{buscar.trim()&&n===0&&<span className="block text-xs font-bold text-blue-800">Mejor coincidencia</span>}</button>)}
 </div>
 {actual?<div className="min-w-0 space-y-3 rounded-lg border p-4">
 <h3 className="text-lg font-bold">{actual.titulo}</h3>
 <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>copiar(actual)} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800">{copiado===actual.codigo?"Copiado":"Copiar para WhatsApp"}</button><button type="button" onClick={()=>setEdicion(edicion===actual.codigo?"":actual.codigo)} className={btn}>Editar</button></div>
 {copiado==="error"&&<p role="alert" className="text-sm text-red-700">No se pudo copiar automáticamente. Seleccioná el texto del mensaje y copialo manualmente.</p>}
 <textarea readOnly aria-label="Mensaje listo para copiar" value={prepararRespuesta(actual)} rows={Math.min(22,Math.max(7,actual.renderizado.split("\n").length+4))} className={input+" resize-y bg-white leading-relaxed"}/>
 {edicion===actual.codigo&&<><form key={actual.codigo} action={guardarAction} className="grid gap-2"><input type="hidden" name="codigo" value={actual.codigo}/><label>Título<input name="titulo" defaultValue={actual.titulo} required maxLength={160} className={input}/></label><label>Categoría<input name="categoria" defaultValue={actual.categoria} required maxLength={100} className={input}/></label><label>Plantilla<textarea name="texto" defaultValue={actual.texto} required maxLength={10000} rows={8} className={input}/></label><p className="text-xs text-slate-600">Variables disponibles: {"{{aranceles}}"}, {"{{promocion_alta}}"}, {"{{precio_inscripcion}}"}, {"{{precio_renovacion}}"}, {"{{precio_ampliacion}}"}. Conservá las variables para que los importes se actualicen.</p><button className={btn}>Guardar cambios</button></form><form action={eliminarAction} className="mt-4 flex flex-wrap items-center gap-2"><input type="hidden" name="codigo" value={actual.codigo}/><label className="text-sm"><input name="confirmar" type="checkbox" required/> Confirmar eliminación</label><button className="rounded border border-red-300 px-3 py-2 font-bold text-red-700">Eliminar respuesta manual</button></form></>}
 </div>:<p className="p-4 text-slate-600">No hay respuestas para esta búsqueda.</p>}
 </div></section>
}
