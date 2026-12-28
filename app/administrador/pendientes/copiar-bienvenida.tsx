"use client"
import {useState,useRef} from "react"

type Comprobante={id:string;numero:string}

export default function CopiarBienvenida({mensaje,etiqueta="Copiar bienvenida para WhatsApp",filas=9,comprobante}:{mensaje:string;etiqueta?:string;filas?:number;comprobante?:Comprobante}){
 const [copiado,setCopiado]=useState(false)
 const [ocupado,setOcupado]=useState(false)
 const [archivo,setArchivo]=useState<File|null>(null)
 const [manual,setManual]=useState(false)
 const [estado,setEstado]=useState("")
 const ref=useRef<HTMLTextAreaElement>(null)
 async function copiar(){try{await navigator.clipboard.writeText(mensaje);setCopiado(true)}catch{ref.current?.focus();ref.current?.select();setCopiado(false)}}
 function descargar(pdf:File){
  const url=URL.createObjectURL(pdf)
  const a=document.createElement("a")
  a.href=url;a.download=pdf.name
  document.body.appendChild(a);a.click();a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
  setManual(true)
  setEstado("PDF descargado. Abrí WhatsApp, elegí el chat del técnico y adjuntá el archivo descargado al mensaje.")
 }
 async function enviarPdf(){
  if(!comprobante||ocupado)return
  setEstado("");setOcupado(true);setManual(false)
  try{
   let pdf=archivo
   if(!pdf){
    const r=await fetch("/administrador/comprobantes/"+encodeURIComponent(comprobante.id)+"/pdf",{cache:"no-store"})
    if(!r.ok||!r.headers.get("content-type")?.toLowerCase().includes("application/pdf"))throw new Error("No se pudo obtener el comprobante. Verificá tu sesión y que el comprobante esté vigente.")
    const nombre=comprobante.numero.replace(/[^A-Za-z0-9_-]/g,"-")+".pdf"
    pdf=new File([await r.blob()],nombre,{type:"application/pdf"})
    setArchivo(pdf)
   }
   if(typeof navigator.share==="function"&&typeof navigator.canShare==="function"&&navigator.canShare({files:[pdf]})){
    try{
     await navigator.share({files:[pdf],text:mensaje,title:"Comprobante RENACLI"})
     setEstado("Verificá el envío en WhatsApp.")
    }catch(e){
     if(e instanceof DOMException&&e.name==="AbortError"){setEstado("Envío cancelado.");return}
     setEstado("El PDF está listo. Volvé a tocar Compartir PDF o descargalo para adjuntarlo manualmente.")
    }
   }else descargar(pdf)
  }catch(e){setEstado(e instanceof Error?e.message:"No se pudo preparar el PDF.")}
  finally{setOcupado(false)}
 }
 return <div className="space-y-2">
  <textarea ref={ref} readOnly value={mensaje} rows={filas} className="w-full rounded-lg border bg-slate-100 p-3"/>
  <div className="flex flex-wrap items-center gap-2">
   <button type="button" onClick={copiar} className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white">{copiado?"Mensaje copiado":etiqueta}</button>
   {comprobante&&<button type="button" disabled={ocupado} onClick={enviarPdf} className="rounded-lg bg-green-700 px-4 py-2 font-bold text-white disabled:opacity-50">{ocupado?"Preparando comprobante...":archivo&&!manual?"Compartir PDF y mensaje":"Enviar comprobante PDF"}</button>}
   {comprobante&&archivo&&!manual&&!ocupado&&<button type="button" onClick={()=>descargar(archivo)} className="rounded-lg border border-blue-800 px-4 py-2 font-bold text-blue-800">Descargar PDF para adjuntar</button>}
   {manual&&<a href={"https://wa.me/?text="+encodeURIComponent(mensaje)} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-700 px-4 py-2 font-bold text-white">Abrir WhatsApp con mensaje</a>}
  </div>
  {estado&&<p role="status" className="text-sm font-semibold text-slate-700">{estado}</p>}
 </div>
}
