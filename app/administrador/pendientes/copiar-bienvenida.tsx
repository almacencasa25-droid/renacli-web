"use client"
import {useState,useRef} from "react"
export default function CopiarBienvenida({mensaje,etiqueta="Copiar bienvenida para WhatsApp",filas=9}:{mensaje:string;etiqueta?:string;filas?:number}){
 const [copiado,setCopiado]=useState(false)
 const ref=useRef<HTMLTextAreaElement>(null)
 async function copiar(){try{await navigator.clipboard.writeText(mensaje);setCopiado(true)}catch{ref.current?.focus();ref.current?.select();setCopiado(false)}}
 return <div className="space-y-2"><textarea ref={ref} readOnly value={mensaje} rows={filas} className="w-full rounded-lg border bg-slate-100 p-3"/><button type="button" onClick={copiar} className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white">{copiado?"Mensaje copiado":etiqueta}</button></div>
}
