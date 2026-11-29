"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
export function AnularGarantia({token}:{token:string}){
 const [ocupado,setOcupado]=useState(false),[error,setError]=useState("")
 const router=useRouter()
 async function anular(){if(!window.confirm("¿Anular este certificado? La copia dejará de estar disponible desde el QR."))return;setOcupado(true);setError("");try{const r=await fetch("/api/garantias",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accion:"anular",token})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Error al anular");router.refresh()}catch(e){setError(e instanceof Error?e.message:"Error al anular")}finally{setOcupado(false)}}
 return <div><button disabled={ocupado} onClick={()=>void anular()} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{ocupado?"Anulando...":"Anular"}</button>{error&&<p className="text-xs text-red-700">{error}</p>}</div>
}
