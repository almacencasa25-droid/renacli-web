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
 {codigo:"evaluacion",categoria:"Evaluaciones",titulo:"Evaluación",renderizado:"Podés solicitar una evaluación de conocimientos si no tenés certificado."}
]
export default function RespuestasRapidas({items,error="",prueba=false}:{items:RespuestaRapida[];error?:string;prueba?:boolean}){
 const [buscar,setBuscar]=useState(""),[categoria,setCategoria]=useState(""),[seleccion,setSeleccion]=useState<string[]>([]),[estado,setEstado]=useState("")
 const ref=useRef<HTMLTextAreaElement>(null)
 const fuente=prueba?ejemplos:items
 const categorias=Array.from(new Set(fuente.map(x=>x.categoria))).sort()
 const filtradas=buscarRespuestas(fuente,buscar,categoria)
 const elegidas=seleccion.map(c=>fuente.find(x=>x.codigo===c)).filter((x):x is RespuestaRapida=>!!x)
 const ordenadas=[...elegidas.filter(x=>x.codigo==="inicio"),...elegidas.filter(x=>x.codigo!=="inicio")]
 const mensaje=(prueba&&ordenadas.length?"[MODO PRUEBA — NO ENVIAR]\n\n":"")+ordenadas.map(prepararRespuesta).join("\n\n")
 function alternar(c:string){setEstado("");setSeleccion(v=>v.includes(c)?v.filter(x=>x!==c):[...v,c])}
 async function copiar(texto:string){try{await navigator.clipboard.writeText((prueba&&!texto.startsWith("[MODO PRUEBA")?"[MODO PRUEBA — NO ENVIAR]\n\n":"")+texto);setEstado("Copiado. Listo para pegar.")}catch{ref.current?.focus();ref.current?.select();setEstado("No se pudo copiar automáticamente. Seleccioná y copiá el mensaje.")}}
 return <section className="space-y-4 rounded-xl border bg-white p-4 text-slate-900"><h2 className="text-xl font-bold">Respuestas rápidas para WhatsApp</h2><p className="text-sm text-slate-600">Tildá las respuestas que necesites y copialas juntas. Seleccioná Primer contacto solo al iniciar una conversación. Los mensajes de seguimiento no repiten el saludo.</p>{prueba&&<p className="rounded bg-orange-100 p-2 text-sm">Modo prueba: ejemplos ficticios.</p>}{error&&!prueba&&<p role="alert" className="text-red-700">{error}</p>}<div className="grid gap-2 sm:grid-cols-2"><input aria-label="Buscar respuesta" placeholder="Ej.: app, pago, certificado..." autoComplete="off" value={buscar} onChange={e=>setBuscar(e.target.value)} className="rounded border bg-slate-100 p-3"/><select aria-label="Categoría" value={categoria} onChange={e=>setCategoria(e.target.value)} className="rounded border bg-slate-100 p-3"><option value="">Todas las etapas</option>{categorias.map(c=><option key={c}>{c}</option>)}</select></div><p role="status" className="text-sm text-slate-600">{filtradas.length} respuestas{buscar.trim()?" · ordenadas por relevancia":""}</p><div className="grid gap-2 sm:grid-cols-2">{filtradas.map((x,i)=><div key={x.codigo} className={"flex items-start gap-2 rounded-lg border p-3 "+(buscar.trim()&&i===0?"border-blue-400 bg-blue-50":"bg-slate-50")}><label className="flex flex-1 cursor-pointer items-start gap-2"><input type="checkbox" checked={seleccion.includes(x.codigo)} onChange={()=>alternar(x.codigo)} className="mt-1 h-5 w-5 accent-blue-700"/><span><strong className="block">{x.titulo}</strong><small className="text-slate-600">{x.categoria}</small>{buscar.trim()&&i===0&&<small className="block font-semibold text-blue-800">Mejor coincidencia</small>}</span></label><button type="button" onClick={()=>void copiar(prepararRespuesta(x))} className="rounded bg-teal-700 px-2 py-1 text-xs font-bold text-white">Copiar</button></div>)}</div>{!filtradas.length&&<p>No hay respuestas para esta búsqueda.</p>}<div className="space-y-2 rounded-lg border p-3"><p className="font-bold">Mensaje combinado · {elegidas.length} respuestas</p><textarea ref={ref} aria-label="Mensaje combinado" readOnly value={mensaje} rows={8} className="w-full rounded border bg-slate-100 p-3"/><div className="flex flex-wrap gap-2"><button type="button" disabled={!mensaje} onClick={()=>void copiar(mensaje)} className="rounded-lg bg-green-700 px-4 py-3 font-bold text-white disabled:opacity-50">Copiar respuestas seleccionadas</button><button type="button" onClick={()=>{setSeleccion([]);setEstado("")}} className="rounded border px-3 py-2">Limpiar selección</button></div><p role="status" className="text-sm text-slate-700">{estado}</p></div></section>
}
