"use client"
import {useEffect,useRef,useState} from "react"
import {useFormStatus} from "react-dom"
function Confirmar({habilitado}:{habilitado:boolean}){
 const {pending}=useFormStatus()
 return <button type="submit" disabled={!habilitado||pending} className="rounded-lg bg-red-800 px-4 py-3 font-bold text-white hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-50">{pending?"Liberando matrícula…":"Sí, liberar matrícula y cerrar trámite"}</button>
}
export default function LiberarMatricula({id,matricula,nombre,action}:{id:number;matricula:string;nombre:string;action:(f:FormData)=>void|Promise<void>}){
 const dialogo=useRef<HTMLDialogElement>(null)
 const [confirmado,setConfirmado]=useState(false)
 useEffect(()=>{if(window.location.hash==="#liberar-matricula")document.getElementById("liberar-matricula")?.scrollIntoView({block:"center"})},[])
 return <section id="liberar-matricula" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
 <button type="button" onClick={()=>{setConfirmado(false);dialogo.current?.showModal()}} className="rounded-lg bg-red-800 px-4 py-3 font-bold text-white hover:bg-red-900">Liberar matrícula</button>
 <p className="text-sm text-red-900">Solo para reservas provisorias sin pago acreditado.</p>
 <dialog ref={dialogo} onClose={()=>setConfirmado(false)} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-red-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/50">
 <form action={action} className="space-y-4">
 <input type="hidden" name="id" value={id}/><input type="hidden" name="matricula" value={matricula}/>
 <h2 className="text-xl font-bold text-red-900">¿Liberar esta matrícula?</h2>
 <p className="font-semibold">{matricula} · {nombre}</p>
 <p>Se cerrará el trámite, se cancelarán las órdenes pendientes habilitadas para cancelación y el número quedará disponible para una nueva asignación. La vinculación anterior se invalidará y el legajo quedará en Terminados.</p>
 <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 font-semibold"><input type="checkbox" name="confirmar" required checked={confirmado} onChange={e=>setConfirmado(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-red-800"/> Confirmo que verifiqué las cuentas y no se recibió dinero ni existe un comprobante pendiente de revisión.</label>
 <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>dialogo.current?.close()} className="rounded-lg border border-slate-400 bg-white px-4 py-3 font-bold">No, volver</button><Confirmar habilitado={confirmado}/></div>
 </form>
 </dialog>
 </section>
}
