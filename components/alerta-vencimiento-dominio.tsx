"use client"
import { useEffect, useRef } from "react"

export default function AlertaVencimientoDominio({ dominio, fecha, dias, oficial }: {dominio:string;fecha:string;dias:number|null;oficial:boolean}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (dias !== null && dias <= 30 && dialogo.current && !dialogo.current.open) dialogo.current.showModal()
  }, [dominio, fecha, dias, oficial])
  if (dias === null || dias > 30) return null
  const critico = dias <= 7
  const color = critico ? "#991b1b" : "#9a3412"
  return <dialog ref={dialogo} aria-labelledby="alerta-dominio-titulo" style={{position:"fixed",inset:0,margin:"auto",width:"calc(100% - 32px)",maxWidth:510,boxSizing:"border-box",padding:0,border:"2px solid "+color,borderRadius:16,background:"#fff",color:"#172033",boxShadow:"0 15px 80px #0008"}}>
    <style>{'dialog:has(#alerta-dominio-titulo)::backdrop { background: rgba(15,23,42,.72); }'}</style>
    <header style={{background:color,color:"#fff",padding:18}}><p style={{margin:0,fontSize:12,fontWeight:800,letterSpacing:1}}>NIC ARGENTINA · AVISO ADMINISTRATIVO</p><h2 id="alerta-dominio-titulo" style={{margin:"8px 0 0",fontSize:23}}>{!oficial ? "Confirmar vencimiento del dominio" : dias < 0 ? "DOMINIO VENCIDO" : dias===0 ? "EL DOMINIO VENCE HOY" : "RENOVACIÓN DEL DOMINIO"}</h2></header>
    <div style={{padding:22,textAlign:"center"}}>
      <p style={{margin:0,fontWeight:800,fontSize:20,overflowWrap:"anywhere"}}>{dominio}</p>
      <p style={{margin:"10px 0"}}>{oficial ? "Fecha de vencimiento" : "Fecha estimada, pendiente de confirmar"}: <strong>{fecha}</strong></p>
      <p style={{fontSize:30,fontWeight:900,color,margin:"14px 0"}}>{dias<0 ? "Vencido hace "+Math.abs(dias)+" días" : dias===0 ? "Vence hoy" : "Faltan "+dias+(dias===1?" día":" días")}</p>
      <p style={{lineHeight:1.5}}>Verificá el estado y pagá la renovación antes del vencimiento para evitar interrupciones en la página, sus aplicaciones y verificadores.</p>
      <a href="https://tramitesadistancia.gob.ar/" target="_blank" rel="noopener noreferrer" style={{display:"block",background:color,color:"#fff",padding:13,borderRadius:9,textDecoration:"none",fontWeight:800}}>Ir a NIC Argentina / TAD</a>
      <form method="dialog"><button style={{marginTop:12,width:"100%",padding:11,background:"#f1f5f9",color:"#172033",border:"1px solid #cbd5e1",borderRadius:9,fontWeight:700,cursor:"pointer"}}>Entendido · continuar al administrador</button></form>
      <p style={{fontSize:12,color:"#475569",marginBottom:0}}>Cerrar este cartel no significa que el dominio se haya renovado.</p>
    </div>
  </dialog>
}
