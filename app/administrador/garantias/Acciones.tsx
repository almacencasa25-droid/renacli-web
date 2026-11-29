"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
export function AnularGarantia({token}:{token:string}){
 const [ocupado,setOcupado]=useState(false),[error,setError]=useState("")
 const router=useRouter()
 async function anular(){const detalle=window.prompt("Indicá el motivo de la anulación administrativa:");if(!detalle?.trim())return;if(!window.confirm("¿Confirmar la anulación? El QR informará el estado anulado."))return;setOcupado(true);setError("");try{const r=await fetch("/api/garantias",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accion:"anular",token,motivo:"Anulación administrativa",detalle:detalle.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Error al anular");router.refresh()}catch(e){setError(e instanceof Error?e.message:"Error al anular")}finally{setOcupado(false)}}
 return <div><button disabled={ocupado} onClick={()=>void anular()} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{ocupado?"Anulando...":"Anular"}</button>{error&&<p className="text-xs text-red-700">{error}</p>}</div>
}
