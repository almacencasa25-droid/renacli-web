"use client"
import {useState,type ReactNode} from "react"
export default function OtroMedio({children,inicial=false,etiqueta="Otro medio de pago"}:{children:ReactNode;inicial?:boolean;etiqueta?:string}){
 const [visible,setVisible]=useState(inicial)
 return <section className="space-y-3 rounded-xl border border-slate-300 bg-white p-4"><label className="flex cursor-pointer items-center gap-3 font-bold text-slate-800"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)} className="h-5 w-5 accent-blue-800"/>{etiqueta}</label>{visible&&<div className="space-y-3 border-t pt-3">{children}</div>}</section>
}
