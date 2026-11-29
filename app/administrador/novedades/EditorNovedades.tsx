"use client"
import {useEffect,useState,type FormEvent} from "react"
type Aviso={id?:string;titulo:string;etiqueta:string;mensaje:string;boton:string;enlace:string;color:string;imagen:string|null;destino:string;frecuencia:string;activo:boolean;desde:string|null;hasta:string|null}
const nuevo=():Aviso=>({titulo:"",etiqueta:"Novedades RENACLI",mensaje:"",boton:"Conocer más",enlace:"https://www.renacli.com.ar/garantias",color:"#1b3a6b",imagen:null,destino:"ambos",frecuencia:"una_vez",activo:false,desde:null,hasta:null})
const input="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-slate-900"
const btn="rounded-lg px-4 py-3 text-sm font-semibold disabled:opacity-50"
const destinos:Record<string,string>={web:"Página pública",credencial:"Credencial digital",ambos:"Ambas"}
export default function EditorNovedades(){
 const [avisos,setAvisos]=useState<Aviso[]>([]),[form,setForm]=useState<Aviso|null>(null),[cargando,setCargando]=useState(true),[ocupado,setOcupado]=useState(false),[error,setError]=useState(""),[mensaje,setMensaje]=useState("")
 async function cargar(){setCargando(true);try{const r=await fetch("/api/novedades?admin=1",{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error);setAvisos(d.avisos)}catch(e){setError(e instanceof Error?e.message:"Error al cargar")}finally{setCargando(false)}}
 useEffect(()=>{void cargar()},[])
 function campo<K extends keyof Aviso>(k:K,v:Aviso[K]){setForm(f=>f?{...f,[k]:v}:f)}
 async function enviar(b:unknown){setOcupado(true);setError("");setMensaje("");try{const r=await fetch("/api/novedades",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});const d=await r.json();if(!r.ok)throw Error(d.error);setForm(null);setMensaje("Cambios guardados.");await cargar()}catch(e){setError(e instanceof Error?e.message:"Error al guardar")}finally{setOcupado(false)}}
 function editar(a:Aviso){setForm({...a});setError("");setMensaje("");window.scrollTo({top:0,behavior:"smooth"})}
 async function imagen(file:File|undefined){if(!file)return;setError("");if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>440000){setError("Elegí una imagen JPG, PNG o WEBP de hasta 440 KB.");return}const reader=new FileReader();reader.onload=()=>campo("imagen",String(reader.result));reader.onerror=()=>setError("No se pudo leer la imagen");reader.readAsDataURL(file)}
 function guardar(e:FormEvent){e.preventDefault();if(form)void enviar({...form,accion:"guardar"})}
 return <div className="space-y-4">
 {error&&<p role="alert" className="rounded-lg bg-red-100 p-3 text-red-800">{error}</p>}{mensaje&&<p className="rounded-lg bg-green-100 p-3 text-green-800">{mensaje}</p>}
 <button className={btn+" bg-green-700 text-white"} onClick={()=>editar(nuevo())}>+ Nueva publicidad</button>
 {form&&<form onSubmit={guardar} className="space-y-4 rounded-xl border bg-white p-5">
 <h2 className="text-xl font-bold">{form.id?"Editar publicidad":"Nueva publicidad"}</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="text-sm font-semibold">Título<input required maxLength={140} className={input} value={form.titulo} onChange={e=>campo("titulo",e.target.value)}/></label>
 <label className="text-sm font-semibold">Etiqueta superior<input maxLength={80} className={input} value={form.etiqueta} onChange={e=>campo("etiqueta",e.target.value)}/></label>
 <label className="sm:col-span-2 text-sm font-semibold">Mensaje<textarea required maxLength={1500} rows={6} className={input} value={form.mensaje} onChange={e=>campo("mensaje",e.target.value)}/></label>
 <label className="text-sm font-semibold">Texto del botón<input maxLength={60} className={input} value={form.boton} onChange={e=>campo("boton",e.target.value)}/></label>
 <label className="text-sm font-semibold">Enlace HTTPS del botón<input maxLength={500} className={input} value={form.enlace} onChange={e=>campo("enlace",e.target.value)}/></label>
 <label className="text-sm font-semibold">Dónde mostrar<select className={input} value={form.destino} onChange={e=>campo("destino",e.target.value)}><option value="web">Página pública</option><option value="credencial">Credencial digital</option><option value="ambos">Ambas</option></select></label>
 <label className="text-sm font-semibold">Frecuencia<select className={input} value={form.frecuencia} onChange={e=>campo("frecuencia",e.target.value)}><option value="una_vez">Una vez por dispositivo/navegador</option><option value="diaria">Una vez por día</option><option value="sesion">Una vez por sesión</option></select></label>
 <label className="text-sm font-semibold">Desde (opcional)<input type="date" className={input} value={form.desde||""} onChange={e=>campo("desde",e.target.value||null)}/></label>
 <label className="text-sm font-semibold">Hasta (opcional)<input type="date" className={input} value={form.hasta||""} onChange={e=>campo("hasta",e.target.value||null)}/></label>
 <label className="text-sm font-semibold">Color del encabezado<input type="color" className="block h-12 w-24 rounded-lg border" value={form.color} onChange={e=>campo("color",e.target.value)}/></label>
 <label className="text-sm font-semibold">Imagen opcional (hasta 440 KB)<input type="file" accept="image/png,image/jpeg,image/webp" className={input} onChange={e=>void imagen(e.target.files?.[0])}/></label>
 </div>
 {form.imagen&&<div className="flex gap-3 items-center"><img src={form.imagen} alt="Imagen seleccionada" className="max-h-32 max-w-48 object-contain"/><button type="button" onClick={()=>campo("imagen",null)} className="text-red-700 underline">Quitar imagen</button></div>}
 <label className="flex gap-2 items-center font-semibold"><input type="checkbox" checked={form.activo} onChange={e=>campo("activo",e.target.checked)}/> Publicidad activa</label>
 <div className="rounded-xl border overflow-hidden max-w-md mx-auto"><div className="p-5 text-center text-white" style={{background:form.color}}><p className="text-xs font-bold">{form.etiqueta}</p><h3 className="text-xl font-bold">{form.titulo||"Título de la publicidad"}</h3></div><div className="p-4">{form.imagen&&<img src={form.imagen} alt="" className="max-h-48 mx-auto"/>}<p className="whitespace-pre-line text-sm">{form.mensaje}</p>{form.boton&&<div className="mt-3 rounded-lg bg-[#1b3a6b] p-3 text-center text-white font-semibold">{form.boton}</div>}<p className="mt-2 text-xs text-slate-500 text-center">Vista previa</p></div></div>
 <div className="flex gap-2"><button disabled={ocupado} className={btn+" bg-blue-900 text-white"}>Guardar</button><button type="button" disabled={ocupado} onClick={()=>setForm(null)} className={btn+" border"}>Cancelar</button></div>
 </form>}
 {cargando?<p>Cargando publicidad...</p>:avisos.length===0?<p>No hay avisos creados.</p>:avisos.map(a=><article key={a.id} className="rounded-xl border bg-white p-4 space-y-3"><div className="flex flex-wrap gap-2 justify-between"><h3 className="font-bold">{a.titulo}</h3><span className={a.activo?"text-green-700 font-bold":"text-slate-500 font-bold"}>{a.activo?"Activa":"Desactivada"}</span></div><p className="text-sm text-slate-600">{destinos[a.destino]} · {a.frecuencia==="una_vez"?"Una vez":a.frecuencia==="diaria"?"Diaria":"Por sesión"} · {a.desde?a.desde.split("-").reverse().join("/"):"Sin inicio"} / {a.hasta?a.hasta.split("-").reverse().join("/"):"Sin fin"}</p><div className="flex flex-wrap gap-2"><button disabled={ocupado} className={btn+" bg-blue-800 text-white"} onClick={()=>editar(a)}>Editar</button><button disabled={ocupado} className={btn+(a.activo?" bg-amber-600 text-white":" bg-green-700 text-white")} onClick={()=>void enviar({accion:"activar",id:a.id,activo:!a.activo})}>{a.activo?"Desactivar":"Activar"}</button><button disabled={ocupado} className={btn+" bg-red-700 text-white"} onClick={()=>{if(window.confirm("¿Eliminar esta publicidad?"))void enviar({accion:"eliminar",id:a.id})}}>Eliminar</button></div></article>)}
 </div>
}
