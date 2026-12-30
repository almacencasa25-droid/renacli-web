"use client"
import {useState} from "react"
export default function CopiarDato({valor,etiqueta}:{valor:string;etiqueta:string}){
 const [estado,setEstado]=useState("")
 async function copiar(){
  try{await navigator.clipboard.writeText(valor);setEstado("Copiado")}catch{setEstado("Seleccioná el dato y copialo manualmente.")}
 }
 return <div className="space-y-1.5"><input className="w-full rounded-lg border bg-white p-2.5 text-sm font-semibold" value={valor} readOnly aria-label={etiqueta} onFocus={e=>e.target.select()}/><button type="button" onClick={copiar} className="w-full rounded-lg border border-blue-300 bg-white p-2.5 text-sm font-bold text-blue-900">{etiqueta}</button>{estado&&<p role="status" className="text-xs font-semibold text-emerald-800">{estado}</p>}</div>
}
