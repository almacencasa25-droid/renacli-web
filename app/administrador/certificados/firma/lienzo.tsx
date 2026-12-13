"use client"
import {useRef,useState} from "react"
export default function Lienzo(){
 const ref=useRef<HTMLCanvasElement>(null),dibujando=useRef(false)
 const [png,setPng]=useState(""),[aviso,setAviso]=useState("")
 function punto(e:React.PointerEvent<HTMLCanvasElement>){
  const r=e.currentTarget.getBoundingClientRect()
  return [(e.clientX-r.left)*e.currentTarget.width/r.width,(e.clientY-r.top)*e.currentTarget.height/r.height] as const
 }
 function iniciar(e:React.PointerEvent<HTMLCanvasElement>){
  const c=ref.current!,ctx=c.getContext("2d")!
  e.currentTarget.setPointerCapture(e.pointerId);dibujando.current=true
  ctx.strokeStyle="#173b65";ctx.lineWidth=4;ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();ctx.moveTo(...punto(e))
 }
 function mover(e:React.PointerEvent<HTMLCanvasElement>){
  if(!dibujando.current)return
  const ctx=ref.current!.getContext("2d")!;ctx.lineTo(...punto(e));ctx.stroke()
 }
 function terminar(){if(!dibujando.current)return;dibujando.current=false;setPng(ref.current!.toDataURL("image/png"))}
 function limpiar(){ref.current?.getContext("2d")?.clearRect(0,0,700,240);setPng("");setAviso("")}
 async function cargar(file?:File){
  if(!file)return
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024){setAviso("Usá PNG, JPG o WebP de hasta 5 MB.");return}
  const url=URL.createObjectURL(file)
  try{
   const im=new Image();im.src=url;await im.decode()
   const c=ref.current!,ctx=c.getContext("2d")!,s=Math.min(c.width/im.width,c.height/im.height)
   ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(im,(c.width-im.width*s)/2,(c.height-im.height*s)/2,im.width*s,im.height*s)
   setPng(c.toDataURL("image/png"));setAviso("")
  }catch{setAviso("No se pudo cargar la imagen.")}finally{URL.revokeObjectURL(url)}
 }
 return <div className="space-y-2"><label className="block font-bold">Dibujá la firma o cargá una imagen autorizada</label><canvas ref={ref} width={700} height={240} className="w-full max-w-[700px] rounded-lg border-2 border-slate-400 bg-white" style={{touchAction:"none",height:"auto"}} onPointerDown={iniciar} onPointerMove={mover} onPointerUp={terminar} onPointerCancel={terminar}/><div className="flex flex-wrap items-center gap-3"><button type="button" onClick={limpiar} className="rounded-lg bg-slate-600 px-4 py-2 font-bold text-white">Limpiar dibujo</button><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void cargar(e.target.files?.[0])}/></div><input type="hidden" name="firma" value={png}/><p className="text-sm text-slate-600">{aviso|| (png?"Firma preparada. Guardá los cambios para aplicarla.":"Si no dibujás ni cargás una nueva imagen, se conserva la anterior cuando coinciden nombre y cargo.")}</p></div>
}
