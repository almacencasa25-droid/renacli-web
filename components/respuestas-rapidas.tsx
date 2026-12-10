"use client"
import {useRef,useState} from "react"
export type RespuestaRapida={codigo:string;categoria:string;titulo:string;renderizado:string}
export function prepararRespuesta(item:RespuestaRapida){
 const original=item.renderizado.replaceAll("https://renacli-credencial.vercel.app/instalar","https://credencial.renacli.com.ar/instalar")
 if(item.codigo==="inicio")return original
 const texto=original.replace(/^\s*[¡!¿?*]*\s*(?:hola|buenos d[ií]as|buenas tardes|buenas noches)(?:[!¡,.!:*]+|\s+(?=te\b|gracias\b|quer[ií]a\b|les\b))\s*/i,"").trim()
 return texto?texto.charAt(0).toLocaleUpperCase("es-AR")+texto.slice(1):original
}
const normal=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-AR").replace(/[^\p{L}\p{N}]+/gu," ").trim()
const palabrasClave:Record<string,string>={
 instalar:"app aplicacion instalar descargar credencial celular acceso",
 vincular:"app aplicacion vincular activar codigo clave matricula",
 "clave-error":"app aplicacion error clave codigo acceso",
 "cambio-telefono":"app aplicacion cambio celular dispositivo",
 "disponibilidad-vinculacion":"app aplicacion instalar disponibilidad",
 terminos:"app aplicacion terminos condiciones reglamento privacidad",
 "documentos-app":"app aplicacion pdf certificado documentos",
 garantias:"app aplicacion garantia instalacion",
 "abonar-app":"app aplicacion abonar pagar pago enlace",
 aranceles:"precio precios costo valor cuanto sale tarifa arancel",
 promocion:"precio costo descuento oferta promo",
 "cuando-pagar":"pago pagar abonar cuando adelantado",
 "enviar-comprobante":"comprobante recibo ticket captura transferencia",
 "comprobante-recibido":"comprobante recibo transferencia verificar",
 "credencial-fisica":"carnet carnet fisico tarjeta imprimir pdf",
 "foto-carnet":"foto fotografia carnet fondo",
 requisitos:"requisitos papeles documentos documentacion dni",
 "sin-certificado":"experiencia sin curso sin certificado examen",
 "solicitar-evaluacion":"examen prueba test rendir evaluacion",
 "evaluacion-intentos":"examen prueba preguntas intentos",
 "evaluacion-habilitada":"examen prueba habilitar acceso",
 "evaluacion-aprobada":"examen prueba aprobado aprobacion",
 renovacion:"renovar vencimiento vencida vigencia",
 inicio:"saludo hola primer contacto",
 antiguedad:"antiguedad trayectoria experiencia"
}
const equivalencias=[["app","aplicacion","aplicaciones"],["precio","precios","costo","costos","arancel","aranceles","valor"],["examen","evaluacion","prueba","test"],["pago","pagar","abonar","abono"],["foto","fotografia"],["comprobante","recibo","ticket"],["renovar","renovacion"],["vincular","vinculacion","activar","activacion"]]
function variantes(q:string){const directas=equivalencias.find(g=>g.includes(q));return directas?Array.from(new Set([q,...directas])):[q]}
function puntuacion(palabra:string,campo:string,peso:number){if(!campo)return 0;const palabras=campo.split(" ");if(campo===palabra)return peso+18;if(campo.startsWith(palabra))return peso+10;if(palabras.includes(palabra))return peso+7;if(palabras.some(p=>p.startsWith(palabra)))return peso+3;return palabra.length>=3&&campo.includes(palabra)?Math.max(1,peso-10):0}
export function buscarRespuestas<T extends RespuestaRapida>(items:T[],consulta:string,categoria=""):T[]{
 const base=items.filter(i=>!categoria||i.categoria===categoria)
 const q=normal(consulta)
 if(!q)return base
 const tokens=q.split(" ")
 return base.map((item,indice)=>{
  const titulo=normal(item.titulo),codigo=normal(item.codigo),claves=normal(palabrasClave[item.codigo]||""),cat=normal(item.categoria),texto=normal(item.renderizado)
  let total=0
  for(const token of tokens){
   const mejor=Math.max(...variantes(token).map((v,i)=>Math.max(puntuacion(v,titulo,90),puntuacion(v,codigo,75),puntuacion(v,claves,60),puntuacion(v,cat,35),puntuacion(v,texto,18))*(i===0?1:0.85)))
   if(!mejor)return {item,indice,total:0}
   total+=mejor
  }
  if(titulo===q)total+=160
  else if(titulo.startsWith(q))total+=85
  else if(titulo.includes(q))total+=35
  if(["app","aplicacion","aplicaciones"].includes(q)&&item.codigo==="instalar")total+=150
  return {item,indice,total}
 }).filter(x=>x.total>0).sort((a,b)=>b.total-a.total||a.indice-b.indice).map(x=>x.item)
}
const ejemplos:RespuestaRapida[]=[
 {codigo:"inicio",categoria:"Atención",titulo:"Primer contacto",renderizado:"¡Hola! Gracias por comunicarte con RENACLI. ¿En qué podemos ayudarte?"},
 {codigo:"requisitos",categoria:"Matriculación",titulo:"Requisitos",renderizado:"Para continuar necesitamos DNI frente y dorso, foto tipo carnet, certificado o matrícula anterior, correo y teléfono."},
 {codigo:"seguimiento",categoria:"Atención",titulo:"Seguimiento",renderizado:"¿Pudiste reunir la documentación para continuar?"},
 {codigo:"solicitar-evaluacion",categoria:"Evaluaciones",titulo:"Evaluación",renderizado:"Podés solicitar una evaluación de conocimientos si no tenés certificado."},
 {codigo:"foto-carnet",categoria:"Matriculación",titulo:"Foto carnet",renderizado:"Enviá una fotografía de frente con fondo claro."},
 {codigo:"instalar",categoria:"Credencial digital",titulo:"Instalar aplicación",renderizado:"Ingresá al sitio de demostración para practicar la instalación."},
 {codigo:"clave-error",categoria:"Credencial digital",titulo:"Error de vinculación",renderizado:"Verificá la matrícula ficticia y el código de prueba."},
 {codigo:"terminos",categoria:"Credencial digital",titulo:"Aceptar condiciones",renderizado:"Aceptá las condiciones de la aplicación de prueba."},
 {codigo:"abonar-app",categoria:"Pagos y aranceles",titulo:"Dónde abonar",renderizado:"Practicá el procedimiento de pago simulado. No realices un pago."},
 {codigo:"enviar-comprobante",categoria:"Pagos y aranceles",titulo:"Enviar comprobante",renderizado:"Simulá el envío del comprobante."},
 {codigo:"acreditado",categoria:"Pagos y aranceles",titulo:"Pago acreditado",renderizado:"Pago ficticio acreditado para practicar el cierre."},
 {codigo:"credencial-fisica",categoria:"Credencial digital",titulo:"Credencial impresa",renderizado:"Ejemplo de información para imprimir el PDF de la credencial."}
]
export function SelectorRespuestas<T extends RespuestaRapida>({items,buscar,categoria,actual,onBuscar,onCategoria,onElegir}:{items:T[];buscar:string;categoria:string;actual?:T;onBuscar:(v:string)=>void;onCategoria:(v:string)=>void;onElegir:(v:T)=>void}){
 const [abierto,setAbierto]=useState(false)
 const categorias=Array.from(new Set(items.map(x=>x.categoria))).sort()
 const filtradas=buscarRespuestas(items,buscar,categoria)
 const lista=useRef<HTMLDivElement>(null)
 const campo=useRef<HTMLInputElement>(null)
 function elegir(x:T){onElegir(x);setAbierto(false)}
 return <div className="min-w-0 space-y-3 rounded-xl border border-blue-200 bg-blue-50/80 p-3">
 <label className="block text-sm font-bold">Etapa<select aria-label="Etapa" value={categoria} onChange={e=>{onCategoria(e.target.value);setAbierto(true);lista.current?.scrollTo({top:0});campo.current?.focus()}} className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-100 p-3 font-normal"><option value="">Todas las etapas</option>{categorias.map(x=><option key={x}>{x}</option>)}</select></label>
 <div><label  className="block text-sm font-bold">Buscar respuesta</label>
 <div className="mt-1 flex rounded-lg border border-slate-300 bg-slate-100 focus-within:border-blue-500">
 <input ref={campo} aria-label="Buscar respuesta" placeholder="Ej.: app, pago, certificado..." autoComplete="off" value={buscar} onFocus={()=>setAbierto(true)} onChange={e=>{onBuscar(e.target.value);setAbierto(true);lista.current?.scrollTo({top:0})}} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();setAbierto(false)}else if(e.key==="Enter"&&abierto&&filtradas[0]){e.preventDefault();elegir(filtradas[0])}}} className="min-w-0 flex-1 rounded-lg bg-transparent p-3 font-normal outline-none"/>
 {buscar&&<button type="button" aria-label="Limpiar búsqueda" onClick={()=>{onBuscar("");setAbierto(true);campo.current?.focus();lista.current?.scrollTo({top:0})}} className="px-3 text-lg text-slate-600">×</button>}
 </div></div>
 <button type="button" aria-expanded={abierto} onClick={()=>setAbierto(v=>!v)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-800"><span>{filtradas.length} respuestas{buscar.trim()?" encontradas":" disponibles"}</span><span aria-hidden="true">{abierto?"▴":"▾"}</span></button>
 {abierto&&<div ref={lista} className="max-h-64 space-y-1 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-slate-50 p-1.5" aria-label="Resultados de búsqueda">{filtradas.map((x,i)=><button type="button" key={x.codigo} onClick={()=>elegir(x)} className={"block w-full rounded-lg border px-3 py-2 text-left "+(actual?.codigo===x.codigo?"border-blue-400 bg-blue-100":"border-transparent bg-white hover:border-blue-300 hover:bg-blue-50")}><strong className="block text-sm">{x.titulo}</strong><small className="text-slate-600">{x.categoria}{buscar.trim()&&i===0?" · Mejor coincidencia":""}</small></button>)}{!filtradas.length&&<p className="p-3 text-sm text-slate-600">No hay coincidencias. Probá otra palabra o etapa.</p>}</div>}
 <p className="text-xs text-slate-600">Escribí unas letras y seleccioná una respuesta. La mejor coincidencia se muestra automáticamente en la vista previa.</p>
 </div>
}
export default function RespuestasRapidas({items,error="",prueba=false,preferidas=[],inicial=""}:{items:RespuestaRapida[];error?:string;prueba?:boolean;preferidas?:string[];inicial?:string}){
 const [buscar,setBuscar]=useState(""),[categoria,setCategoria]=useState(""),[actualCodigo,setActualCodigo]=useState(inicial),[seleccion,setSeleccion]=useState<string[]>([]),[estado,setEstado]=useState("")
 const ref=useRef<HTMLTextAreaElement>(null),refCombinado=useRef<HTMLTextAreaElement>(null)
 const originales=prueba?ejemplos:items
 const fuente=[...originales].sort((a,b)=>{const p=(codigo:string)=>{const i=preferidas.indexOf(codigo);return i<0?999:i};return p(a.codigo)-p(b.codigo)})
 const filtradas=buscarRespuestas(fuente,buscar,categoria)
 const actual=filtradas.find(x=>x.codigo===actualCodigo)||filtradas[0]
 const elegidas=seleccion.map(c=>fuente.find(x=>x.codigo===c)).filter((x):x is RespuestaRapida=>!!x)
 const ordenadas=[...elegidas.filter(x=>x.codigo==="inicio"),...elegidas.filter(x=>x.codigo!=="inicio")]
 const prefijo=prueba?"[MODO PRUEBA — NO ENVIAR]\n\n":""
 const mensajeActual=actual?prefijo+prepararRespuesta(actual):""
 const mensaje=ordenadas.length?prefijo+ordenadas.map(prepararRespuesta).join("\n\n"):""
 function alternar(c:string){setEstado("");setSeleccion(v=>v.includes(c)?v.filter(x=>x!==c):[...v,c])}
 async function copiar(texto:string,combinado=false){try{await navigator.clipboard.writeText(texto);setEstado("Copiado. Listo para pegar en WhatsApp.")}catch{const campo=combinado?refCombinado.current:ref.current;campo?.focus();campo?.select();setEstado("No se pudo copiar automáticamente. Copiá el texto seleccionado manualmente.")}}
 return <section className="space-y-4 rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-teal-50 p-4 text-slate-900 shadow-sm">
 <h2 className="text-xl font-bold text-blue-950">Respuestas rápidas para WhatsApp</h2>
 {prueba&&<p className="rounded bg-orange-100 p-2 text-sm">Modo prueba: ejemplos ficticios.</p>}
 {error&&!prueba&&<p role="alert" className="text-red-700">{error}</p>}
 <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
 <SelectorRespuestas items={fuente} buscar={buscar} categoria={categoria} actual={actual} onBuscar={v=>{setBuscar(v);setActualCodigo("");setEstado("")}} onCategoria={v=>{setCategoria(v);setActualCodigo("");setEstado("")}} onElegir={v=>{setActualCodigo(v.codigo);setEstado("")}}/>
 <div className="min-w-0 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
 <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Vista previa del mensaje</p>
 {actual?<><h3 className="text-lg font-bold">{actual.titulo}</h3><textarea ref={ref} aria-label="Mensaje listo para copiar" readOnly value={mensajeActual} rows={Math.min(16,Math.max(7,mensajeActual.split("\n").length+3))} className="w-full resize-y rounded-lg border border-emerald-300 bg-white p-3 leading-relaxed"/><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>void copiar(mensajeActual)} className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white">Copiar para WhatsApp</button><button type="button" onClick={()=>alternar(actual.codigo)} className="rounded-lg border border-blue-300 px-3 py-2 font-semibold text-blue-800">{seleccion.includes(actual.codigo)?"Quitar de combinadas":"Agregar a mensaje combinado"}</button></div></>:<p className="text-sm text-slate-600">No hay respuestas que coincidan con la búsqueda.</p>}
 <p role="status" className="text-sm font-medium text-slate-700">{estado}</p>
 </div></div>
 <details className="rounded-lg border border-blue-200 bg-white/80 p-3" open={seleccion.length>0?true:undefined}><summary className="cursor-pointer font-bold text-blue-800">Combinar varias respuestas · {elegidas.length}</summary>
 <div className="mt-3 space-y-2"><p className="text-sm text-slate-600">Agregá desde la vista previa las respuestas que necesites. Usá Primer contacto solo al iniciar una conversación.</p>
 <div className="flex flex-wrap gap-2">{ordenadas.map(x=><button key={x.codigo} type="button" onClick={()=>alternar(x.codigo)} className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-sm">{x.titulo} ×</button>)}</div>
 <textarea ref={refCombinado} aria-label="Mensaje combinado" readOnly value={mensaje} rows={6} className="w-full rounded border bg-slate-100 p-3"/>
 <div className="flex flex-wrap gap-2"><button type="button" disabled={!mensaje} onClick={()=>void copiar(mensaje,true)} className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white disabled:opacity-50">Copiar respuestas seleccionadas</button><button type="button" onClick={()=>{setSeleccion([]);setEstado("")}} className="rounded border px-3 py-2">Limpiar selección</button></div></div></details>
 </section>
}
