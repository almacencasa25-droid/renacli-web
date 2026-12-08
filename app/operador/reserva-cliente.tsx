"use client"
import {useEffect,useState,useRef,useCallback} from "react"
type Respuesta={ok:boolean;error?:string;operador?:string;inicio?:string;vence_en?:string}
async function solicitar(dni:string|null):Promise<Respuesta>{
 try{const r=await fetch("/operador/reserva",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({dni})});const x=await r.json();return typeof x?.ok==="boolean"?x:{ok:false,error:"No se pudo verificar la reserva."}}catch{return {ok:false,error:"No se pudo verificar la reserva. Revisá tu conexión."}}
}
export async function liberarReserva(){await solicitar(null)}
export function useReserva(dni:string,activo:boolean,prueba:boolean){
 const normal=String(dni||"").replace(/[^0-9]/g,""),aplica=activo&&!prueba&&/^\d{7,9}$/.test(normal)
 const [estado,setEstado]=useState<{dni:string;r:Respuesta}|null>(null),[cargando,setCargando]=useState(false)
 const version=useRef(0),ultimo=useRef(0),ocupado=useRef(false),pendiente=useRef<(()=>void)|null>(null)
 const verificar=useCallback(async()=>{if(!aplica)return true;if(ocupado.current){pendiente.current=()=>void verificar();return false}ocupado.current=true;const v=++version.current;ultimo.current=Date.now();setCargando(true);const r=await solicitar(normal);if(version.current===v){setEstado({dni:normal,r});setCargando(false)}ocupado.current=false;const siguiente=pendiente.current;pendiente.current=null;siguiente?.();return r.ok},[aplica,normal])
 useEffect(()=>{version.current++;setEstado(null);setCargando(false);if(!aplica)return;let vivo=true;const inicial=setTimeout(()=>{if(vivo)void verificar()},350);const actividad=()=>{if(vivo&&Date.now()-ultimo.current>60000&&!ocupado.current)void verificar()};document.addEventListener("pointerdown",actividad);document.addEventListener("keydown",actividad);return()=>{vivo=false;version.current++;pendiente.current=null;clearTimeout(inicial);document.removeEventListener("pointerdown",actividad);document.removeEventListener("keydown",actividad)}},[aplica,normal,verificar])
 const r=estado?.dni===normal?estado.r:null
 return {aplica,ok:!aplica||!!r?.ok,cargando:aplica&&(cargando||!r),r,verificar}
}
export function AvisoReserva({reserva}:{reserva:ReturnType<typeof useReserva>}){
 if(!reserva.aplica||reserva.ok)return null
 if(reserva.cargando&&!reserva.r)return <p role="status" className="rounded-lg bg-slate-100 p-3 text-sm">Comprobando disponibilidad del trámite…</p>
 const r=reserva.r,fecha=(s?:string)=>s?new Date(s).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"}):""
 return <div role="alert" className="space-y-2 rounded-lg border-2 border-amber-500 bg-amber-50 p-4 text-amber-950"><p className="font-bold">{r?.operador?"Trámite en gestión":"No se pudo verificar la reserva"}</p>{r?.operador?<><p>Operador: <b>{r.operador}</b>{r.inicio?" · Desde "+fecha(r.inicio):""}</p><p>Podés consultar los datos. No podrás modificarlos mientras exista una reserva activa. {r.vence_en?"Vencimiento actual: "+fecha(r.vence_en):""}</p></>:<p>{r?.error||"Verificá tu conexión."}</p>}<button type="button" disabled={reserva.cargando} onClick={()=>void reserva.verificar()} className="rounded border border-amber-700 bg-white px-3 py-2 font-semibold">Volver a comprobar</button></div>
}
