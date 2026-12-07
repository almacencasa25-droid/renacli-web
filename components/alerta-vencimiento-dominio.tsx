"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

type Consulta = { fecha: string | null }
type Marca = { ciclo: string; hasta: number }
const PAUSA = 48 * 60 * 60 * 1000
function leerMarca(clave: string, ciclo: string): Marca | null {
  try {
    const m = JSON.parse(localStorage.getItem(clave) || "null")
    return m?.ciclo === ciclo && typeof m.hasta === "number" && m.hasta > Date.now() && m.hasta <= Date.now() + PAUSA ? m : null
  } catch { return null }
}
function fechaIso(fecha: string) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(fecha) ? fecha.split("/").reverse().join("-") : null
}
function diasHasta(fecha: string) {
  const hoy = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
  return Math.round((Date.parse(fecha+"T00:00:00Z")-Date.parse(hoy+"T00:00:00Z"))/86400000)
}
export default function AlertaVencimientoDominio({ dominio, fecha, dias, oficial, consultarAction }: {dominio:string;fecha:string;dias:number|null;oficial:boolean;consultarAction?:()=>Promise<Consulta>}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const clave = "nic-renovacion-manual-v1:"+dominio
  const ciclo = fecha
  const [marca,setMarca] = useState<Marca|null>(null)
  const [ocupado,setOcupado] = useState(false)
  const [resultado,setResultado] = useState<"ninguno"|"confirmado"|"pendiente"|"sin_datos"|"consultado">("ninguno")
  const [mensaje,setMensaje] = useState("")
  const [nuevaFecha,setNuevaFecha] = useState<string|null>(null)
  const [tilde,setTilde] = useState(false)
  const [errorMarca,setErrorMarca] = useState("")
  const alerta = dias !== null && dias <= 20
  useEffect(() => {
    const m = leerMarca(clave,ciclo)
    setMarca(m)
    if (alerta && !m && dialogo.current && !dialogo.current.open) dialogo.current.showModal()
    if (!alerta && dialogo.current?.open) dialogo.current.close()
    if (!m) return
    const timer = window.setTimeout(()=>{
      setMarca(null)
      if (alerta && dialogo.current && !dialogo.current.open) dialogo.current.showModal()
    },Math.max(0,m.hasta-Date.now()))
    return ()=>window.clearTimeout(timer)
  }, [clave,ciclo,alerta])
  async function verificar() {
    if (ocupado || !consultarAction) return
    setOcupado(true);setResultado("ninguno");setMensaje("");setTilde(false);setErrorMarca("");setNuevaFecha(null)
    try {
      const r = await consultarAction()
      const nueva = r.fecha
      if (!nueva) {
        setResultado("sin_datos");setMensaje("NIC Argentina no devolvió una fecha oficial. No se pudo verificar la renovación; esto no significa que el pago haya sido rechazado.")
        return
      }
      setNuevaFecha(nueva)
      const anterior = fechaIso(fecha)
      if (oficial && anterior && nueva > anterior && diasHasta(nueva) > 0) {
        setResultado("confirmado");setMensaje("RENOVACIÓN CONFIRMADA POR NIC ARGENTINA. Nueva fecha de vencimiento: "+nueva.split("-").reverse().join("/")+".")
        try {localStorage.removeItem(clave)} catch {}
        setMarca(null);router.refresh()
      } else if (!oficial || !anterior) {
        setResultado("consultado");setMensaje("Fecha oficial consultada: "+nueva.split("-").reverse().join("/")+". No hay una fecha oficial anterior para confirmar que el pago produjo una renovación.")
        router.refresh()
      } else {
        setResultado("pendiente");setMensaje("NIC Argentina todavía no informa una extensión del vencimiento. El pago puede estar pendiente de acreditación. Revisá el comprobante y el trámite en TAD.")
      }
    } catch {
      setResultado("sin_datos");setMensaje("No fue posible consultar NIC Argentina. El pago no pudo verificarse.")
    } finally {setOcupado(false)}
  }
  function acreditarManual() {
    if (!tilde || ocupado || !["pendiente","sin_datos","consultado"].includes(resultado)) return
    const m = {ciclo,hasta:Date.now()+PAUSA}
    try {localStorage.setItem(clave,JSON.stringify(m))} catch {setErrorMarca("No se pudo guardar la acreditación manual en este navegador.");return}
    setMarca(m);setTilde(false);dialogo.current?.close()
    window.setTimeout(()=>{setMarca(null);if(alerta && dialogo.current && !dialogo.current.open)dialogo.current.showModal()},PAUSA)
  }
  function quitarMarca() {
    try {localStorage.removeItem(clave)} catch {}
    setMarca(null)
    if(alerta && dialogo.current && !dialogo.current.open)dialogo.current.showModal()
  }
  const critico = dias !== null && dias <= 7
  const color = critico ? "#991b1b" : "#9a3412"
  const boton = {display:"block",width:"100%",boxSizing:"border-box" as const,padding:11,borderRadius:9,border:"1px solid #cbd5e1",fontWeight:800,cursor:"pointer",background:"#f1f5f9",color:"#172033"}
  const permiteManual = ["pendiente","sin_datos","consultado"].includes(resultado)
  const panel = (enDialogo:boolean) => <div style={{display:"grid",gap:10,marginTop:12}}>
    {marca && <div role="status" style={{background:"#fffbeb",color:"#92400e",padding:12,borderRadius:8,fontWeight:700}}>ACREDITADO MANUALMENTE · Pendiente de confirmación oficial. Aviso emergente pospuesto hasta {new Date(marca.hasta).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}.<button type="button" style={{...boton,marginTop:8}} onClick={quitarMarca}>Quitar acreditación manual</button></div>}
    <button type="button" disabled={ocupado || !consultarAction} onClick={verificar} style={{...boton,background:"#173b65",color:"#fff"}}>{ocupado?"Verificando en NIC Argentina…":"Ya pagué · verificar acreditación"}</button>
    {mensaje && <p role="status" style={{margin:0,textAlign:"left",padding:12,borderRadius:8,fontWeight:700,background:resultado==="confirmado"?"#f0fdf4":"#fffbeb",color:resultado==="confirmado"?"#166534":"#92400e"}}>{mensaje}</p>}
    {permiteManual && !marca && <div style={{border:"1px solid #e2b65d",background:"#fffbeb",padding:12,borderRadius:8,textAlign:"left",color:"#172033"}}>
      <label style={{display:"flex",gap:8,alignItems:"flex-start"}}><input type="checkbox" checked={tilde} onChange={e=>setTilde(e.target.checked)}/><span><strong>Acreditado manualmente</strong><br/>Confirmo que revisé el comprobante o el trámite en TAD. Entiendo que no es una confirmación oficial de NIC y que la alerta se reanudará en 48 horas si no se actualiza el registro.</span></label>
      <button type="button" disabled={!tilde} style={{...boton,marginTop:8,opacity:tilde?1:.5}} onClick={acreditarManual}>Guardar acreditación manual</button>
      {errorMarca && <p role="alert">{errorMarca}</p>}
    </div>}
    {!enDialogo && alerta && <button type="button" style={boton} onClick={()=>{if(dialogo.current && !dialogo.current.open)dialogo.current.showModal()}}>Ver aviso de renovación</button>}
  </div>
  return <>
    {panel(false)}
    <dialog ref={dialogo} aria-labelledby="alerta-dominio-titulo" style={{position:"fixed",inset:0,margin:"auto",width:"calc(100% - 32px)",maxWidth:510,maxHeight:"90dvh",overflowY:"auto",boxSizing:"border-box",padding:0,border:"2px solid "+color,borderRadius:16,background:"#fff",color:"#172033",boxShadow:"0 15px 80px #0008"}}>
      <style>{'dialog:has(#alerta-dominio-titulo)::backdrop { background: rgba(15,23,42,.72); }'}</style>
      <header style={{background:resultado==="confirmado"?"#166534":color,color:"#fff",padding:18}}><p style={{margin:0,fontSize:12,fontWeight:800,letterSpacing:1}}>NIC ARGENTINA · AVISO ADMINISTRATIVO</p><h2 id="alerta-dominio-titulo" style={{margin:"8px 0 0",fontSize:23}}>{resultado==="confirmado"?"RENOVACIÓN CONFIRMADA":!oficial?"Confirmar vencimiento del dominio":dias!==null&&dias<0?"DOMINIO VENCIDO":dias===0?"EL DOMINIO VENCE HOY":"RENOVACIÓN DEL DOMINIO"}</h2></header>
      <div style={{padding:22,textAlign:"center"}}>
        <p style={{margin:0,fontWeight:800,fontSize:20,overflowWrap:"anywhere"}}>{dominio}</p>
        <p>{nuevaFecha?"Última fecha oficial consultada":oficial?"Fecha de vencimiento":"Fecha de referencia"}: <strong>{nuevaFecha?nuevaFecha.split("-").reverse().join("/"):fecha}</strong></p>
        {resultado!=="confirmado" && dias!==null && <p style={{fontSize:26,fontWeight:900,color,margin:"14px 0"}}>{dias<0?"Vencido hace "+Math.abs(dias)+" días":dias===0?"Vence hoy":"Faltan "+dias+(dias===1?" día":" días")}</p>}
        <a href="https://tramitesadistancia.gob.ar/" target="_blank" rel="noopener noreferrer" style={{...boton,background:color,color:"#fff",textDecoration:"none"}}>Ir a NIC Argentina / TAD</a>
        {panel(true)}
        <form method="dialog"><button style={{...boton,marginTop:12}}>Entendido · continuar al administrador</button></form>
      </div>
    </dialog>
  </>
}
