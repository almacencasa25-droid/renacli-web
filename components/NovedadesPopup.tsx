"use client"
import {useEffect,useRef,useState} from "react"
type Aviso={id:string;titulo:string;etiqueta:string;mensaje:string;boton:string;enlace:string;color:string;imagen:string|null;frecuencia:string}
export default function NovedadesPopup({destino}:{destino:"web"|"credencial"}){
 const [aviso,setAviso]=useState<Aviso|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const mostrado=useRef(false)
 const clave=(a:Aviso)=>"renacli-novedad-v1:"+destino+":"+a.id
 const dia=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
 function visto(a:Aviso){try{return a.frecuencia==="sesion"?sessionStorage.getItem(clave(a))==="1":a.frecuencia==="diaria"?localStorage.getItem(clave(a))===dia():localStorage.getItem(clave(a))==="1"}catch{return false}}
 function cerrar(){if(aviso){try{if(aviso.frecuencia==="sesion")sessionStorage.setItem(clave(aviso),"1");else localStorage.setItem(clave(aviso),aviso.frecuencia==="diaria"?dia():"1")}catch{}}dialog.current?.close();setAviso(null)}
 useEffect(()=>{
  if(mostrado.current)return
  const ctrl=new AbortController()
  const timer=window.setTimeout(async()=>{try{
   const base=destino==="web"?"":"https://www.renacli.com.ar"
   const r=await fetch(base+"/api/novedades?destino="+destino,{cache:"no-store",credentials:"omit",signal:ctrl.signal})
   if(!r.ok)return
   const d=await r.json()
   const a=(d.avisos as Aviso[]).find(v=>!visto(v))
   if(a&&!ctrl.signal.aborted){mostrado.current=true;setAviso(a)}
  }catch{}},900)
  return()=>{clearTimeout(timer);ctrl.abort()}
 },[destino])
 useEffect(()=>{if(aviso&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[aviso])
 if(!aviso)return null
 return <dialog ref={dialog} onCancel={e=>{e.preventDefault();cerrar()}} aria-labelledby="renacli-novedad-titulo" style={{position:"fixed",inset:0,margin:"auto",width:"min(92vw,440px)",maxHeight:"88dvh",padding:0,border:0,borderRadius:20,boxShadow:"0 25px 80px #0f172a80",background:"#fff",color:"#172033",overflow:"auto"}}>
 <div style={{position:"relative",background:aviso.color,padding:"24px 24px 20px",color:"#fff",textAlign:"center"}}>
 <button type="button" aria-label="Cerrar aviso" onClick={cerrar} style={{position:"absolute",right:12,top:12,border:"1px solid #ffffff88",borderRadius:"50%",background:"#0003",color:"white",width:40,height:40,fontSize:28,cursor:"pointer",lineHeight:1}}>×</button>
 <div style={{display:"inline-flex",background:"#fff",borderRadius:12,padding:6,marginBottom:12}}><img src="https://www.renacli.com.ar/garantias/icono-v2/192" alt="RENACLI" width={68} height={68} style={{borderRadius:8}}/></div>
 <div style={{fontSize:13,fontWeight:800,background:"#0008",padding:"5px 9px",borderRadius:8,display:"table",margin:"0 auto 10px"}}>{aviso.etiqueta}</div>
 <h2 id="renacli-novedad-titulo" style={{fontSize:25,lineHeight:1.2,margin:0,fontWeight:800,textShadow:"0 1px 4px #0009"}}>{aviso.titulo}</h2>
 </div>
 <div style={{padding:"22px",textAlign:"center"}}>
 {aviso.imagen&&<img src={aviso.imagen} alt="" style={{width:"100%",maxHeight:240,objectFit:"contain",borderRadius:10,marginBottom:12}}/>}
 <p style={{fontSize:15,lineHeight:1.6,whiteSpace:"pre-line",margin:"0 0 20px",textAlign:"left",overflowWrap:"anywhere"}}>{aviso.mensaje}</p>
 {aviso.enlace&&aviso.boton&&<a href={aviso.enlace} onClick={cerrar} style={{display:"block",padding:"14px 12px",background:"#1b3a6b",color:"#fff",fontWeight:800,borderRadius:10,textDecoration:"none",marginBottom:10}}>{aviso.boton}</a>}
 <button type="button" onClick={cerrar} style={{width:"100%",border:"1px solid #cbd5e1",borderRadius:10,padding:"12px",background:"#f8fafc",color:"#334155",fontWeight:600,cursor:"pointer"}}>Ahora no</button>
 </div>
 <style>{'dialog::backdrop{background:rgba(15,23,42,.65)}'}</style>
 </dialog>
}
