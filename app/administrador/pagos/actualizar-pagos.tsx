"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export default function ActualizarPagos(){
 const router=useRouter()
 useEffect(()=>{
   function actualizar(){
     if(document.visibilityState!=="visible")return
     const active=document.activeElement
     if(active instanceof HTMLElement&&(active.matches("input,textarea,select,button,[contenteditable=true]")||active.isContentEditable))return
     if(window.getSelection()?.toString())return
     router.refresh()
   }
   const timer=window.setInterval(actualizar,20000)
   document.addEventListener("visibilitychange",actualizar)
   return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",actualizar)}
 },[router])
 return <button type="button" onClick={()=>router.refresh()} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-50">Actualizar pagos</button>
}
