"use client"
import {useEffect,useState,useRef} from "react"
import {COLORES_CREDENCIAL,type ColorCredencial,type DisenoCredencial} from "@/lib/diseno-credencial"
type Matricula={id:number;matricula:string;codigo_actual:string|null;diseno_version:number|null}
type Estado={matricula:string;mensaje:string;ok:boolean}
export function PanelDisenoCredenciales(){
 const [diseno,setDiseno]=useState<DisenoCredencial|null>(null),[filas,setFilas]=useState<Matricula[]>([])
 const [anio,setAnio]=useState<string>("ninguno"),[color,setColor]=useState<ColorCredencial>("azul")
 const [ocupado,setOcupado]=useState(false),[error,setError]=useState(""),[aviso,setAviso]=useState("")
 const [progreso,setProgreso]=useState<Estado[]>([]),[total,setTotal]=useState(0),[actual,setActual]=useState("")
 const detener=useRef(false),bloqueo=useRef(false)
 async function cargar(){
  const r=await fetch("/api/admin/credenciales-diseno",{cache:"no-store"})
  const d=await r.json()
  if(!r.ok)throw Error(d.error||"No se pudo cargar el panel.")
  setDiseno(d.diseno);setFilas(d.matriculas)
  setAnio(d.diseno.anio===null?"ninguno":String(d.diseno.anio));setColor(d.diseno.color)
  return d as {diseno:DisenoCredencial;matriculas:Matricula[]}
 }
 useEffect(()=>{cargar().catch(e=>setError(e.message))},[])
 const modificado=!!diseno&&(anio!==(diseno.anio===null?"ninguno":String(diseno.anio))||color!==diseno.color)
 const pendientes=filas.filter(f=>f.diseno_version!==diseno?.version)
 async function guardar(){
  if(!diseno||!modificado||bloqueo.current)return
  if(!window.confirm("¿Activar este diseño para las próximas emisiones? Las credenciales existentes NO se actualizarán automáticamente."))return
  bloqueo.current=true;setOcupado(true);setError("");setAviso("")
  try{
   const r=await fetch("/api/admin/credenciales-diseno",{method:"POST",headers:{"Content-Type":"application/json","x-renacli-confirmar":"guardar-diseno"},body:JSON.stringify({anio:anio==="ninguno"?null:Number(anio),color,version:diseno.version})})
   const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo guardar.")
   await cargar();setAviso("Diseño activado. No se regeneró ninguna credencial existente.")
  }catch(e){setError(e instanceof Error?e.message:"Error al guardar.")}
  finally{bloqueo.current=false;setOcupado(false)}
 }
 async function actualizar(){
  if(!diseno||modificado||!pendientes.length||bloqueo.current)return
  if(!window.confirm("¿Regenerar "+pendientes.length+" credenciales habilitadas con el diseño activo? Se emitirán nuevos códigos RPDF y se anularán los anteriores no verificados. Los documentos ya verificados conservarán su historial. No cambia el número ni la vigencia de las matrículas."))return
  bloqueo.current=true;detener.current=false;setOcupado(true);setError("");setAviso("");setProgreso([]);setTotal(pendientes.length)
  let ok=0,fallos=0
  try{
   const version=diseno.version
   for(const fila of pendientes){
    if(detener.current)break
    setActual(fila.matricula)
    try{
     const q=new URLSearchParams({imagenes:"1",lote:"1",version:String(version),previo:fila.codigo_actual||""})
     const r=await fetch("/api/carnet-pdf/"+fila.id+"?"+q,{method:"POST",headers:{"x-renacli-lote":"confirmar"},cache:"no-store"})
     const d=await r.json()
     if(!r.ok||!d.ok)throw Error(d.error||"No se pudo actualizar.")
     ok++;setProgreso(v=>[...v,{matricula:fila.matricula,mensaje:d.omitida?"Ya actualizada":"PDF + JPG + PNG generados",ok:true}])
    }catch(e){fallos++;setProgreso(v=>[...v,{matricula:fila.matricula,mensaje:e instanceof Error?e.message:"Error",ok:false}])}
   }
   await cargar();setAviso((detener.current?"Proceso detenido. ":"Proceso terminado. ")+ok+" correctas; "+fallos+" con error. Las pendientes se pueden retomar.")
  }catch(e){setError(e instanceof Error?e.message:"No se pudo completar la operación.")}
  finally{setActual("");bloqueo.current=false;setOcupado(false)}
 }
 const preview=filas[0]?"/api/carnet-pdf/"+filas[0].id+"?vista=1&disenoAnio="+encodeURIComponent(anio)+"&disenoColor="+encodeURIComponent(color):null
 return <div className="mt-5 space-y-4">
  <header className="rounded-xl border bg-white p-5"><h1 className="text-2xl font-bold text-blue-950">Diseño y actualización de credenciales PVC</h1><p className="mt-2 text-slate-600">Control exclusivo del administrador. Ningún cambio anual ni actualización masiva se ejecuta automáticamente.</p></header>
  {error&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 font-semibold text-red-900">{error}</p>}
  {aviso&&<p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 font-semibold text-emerald-900">{aviso}</p>}
  {!diseno?<p className="rounded-lg bg-white p-4">Cargando configuración…</p>:<>
   <section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">1. Elegir diseño anual</h2><p className="mt-1 text-sm text-slate-600">Activo: {diseno.anio===null?"diseño original sin año":diseno.anio+" · "+diseno.color} · Versión {diseno.version}</p>
   <div className="mt-4 flex flex-wrap gap-4">
    <label className="flex flex-col gap-1 font-semibold">Año de edición<select disabled={ocupado} className="rounded-lg border bg-slate-100 p-2" value={anio} onChange={e=>setAnio(e.target.value)}><option value="ninguno">Sin distintivo anual</option>{Array.from({length:75},(_,i)=>2026+i).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
    <label className="flex flex-col gap-1 font-semibold">Color<select disabled={ocupado||anio==="ninguno"} className="rounded-lg border bg-slate-100 p-2" value={color} onChange={e=>setColor(e.target.value as ColorCredencial)}>{Object.keys(COLORES_CREDENCIAL).map(c=><option key={c} value={c}>{c.charAt(0).toUpperCase()+c.slice(1)}</option>)}</select></label>
   </div>
   {anio!=="ninguno"&&<div className="my-4 rounded-lg px-4 py-2 text-center font-bold text-white" style={{backgroundColor:COLORES_CREDENCIAL[color]}}>EDICIÓN {anio}</div>}
   {preview&&<><p className="mt-4 text-sm font-semibold">Vista de prueba sin validez · no emite documentos</p><div className="mt-2 grid gap-3 sm:grid-cols-2">{[1,2].map(cara=><img key={cara} src={preview+"&cara="+cara} alt={cara===1?"Frente de prueba":"Dorso de prueba"} width={1011} height={638} className="w-full rounded-lg border"/>)}</div></>}
   <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={ocupado||!modificado} onClick={guardar} className="rounded-lg bg-blue-950 px-4 py-3 font-bold text-white disabled:opacity-50">Activar diseño</button><button type="button" disabled={ocupado||!modificado} onClick={()=>{setAnio(diseno.anio===null?"ninguno":String(diseno.anio));setColor(diseno.color)}} className="rounded-lg border px-4 py-3 font-bold disabled:opacity-50">Cancelar cambios</button></div>
   </section>
   <section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">2. Actualización masiva (opcional)</h2><div className="my-4 grid grid-cols-2 gap-3"><div className="rounded-lg bg-slate-100 p-3"><strong className="block text-2xl">{filas.length}</strong>Habilitadas</div><div className="rounded-lg bg-slate-100 p-3"><strong className="block text-2xl">{pendientes.length}</strong>Pendientes del diseño activo</div></div>
   <p className="text-sm text-slate-600">Se generan archivos nuevos sin cambiar la matrícula, pago, categoría ni vencimiento. Se conservan los documentos verificados como historial. No se envían avisos a los técnicos. El proceso funciona mientras esta pantalla permanezca abierta.</p>
   {modificado&&<p className="mt-2 font-semibold text-amber-800">Activá o cancelá el diseño de prueba antes de actualizar.</p>}
   <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={actualizar} disabled={ocupado||modificado||!pendientes.length} className="rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">Actualizar credenciales pendientes ({pendientes.length})</button>{ocupado&&actual&&<button type="button" onClick={()=>{detener.current=true;setAviso("Se detendrá después de finalizar la matrícula actual.")}} className="rounded-lg border border-red-700 px-4 py-3 font-bold text-red-700">Detener</button>}</div>
   {total>0&&<div className="mt-4"><progress className="w-full" value={progreso.length} max={total}/><p className="text-sm">{progreso.length} / {total} {actual?"· Procesando "+actual:""}</p><div className="mt-2 max-h-72 overflow-auto">{progreso.map((p,i)=><div key={i} className={"border-b py-2 text-sm "+(p.ok?"text-emerald-800":"text-red-800")}><strong>{p.matricula}</strong> — {p.mensaje}</div>)}</div></div>}
   </section>
  </>}
 </div>
}
