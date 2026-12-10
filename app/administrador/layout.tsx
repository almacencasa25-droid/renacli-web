import AlertaVencimientoDominio from "@/components/alerta-vencimiento-dominio"
import { Suspense, type ReactNode } from "react"
import { cookies } from "next/headers"
import { createHash, timingSafeEqual } from "node:crypto"
import SolapasAdmin from "./solapas-admin"
import AccesoRespuestas from "../../components/acceso-respuestas"
import {dbEconomia} from "./economia"
import type {RespuestaRapida} from "../../components/respuestas-rapidas"

export default async function AdministradorLayout({children}:{children:ReactNode}){
  const password=process.env.RENACLI_ADMIN_PASSWORD
  const token=(await cookies()).get("renacli_admin_session")?.value||""
  const esperado=Buffer.from(createHash("sha256").update(password||"").digest("hex"))
  const recibido=Buffer.from(token)
  const autorizado=!!password&&recibido.length===esperado.length&&timingSafeEqual(recibido,esperado)
  return <>{autorizado&&<><div style={{padding:"0 12px"}}><Suspense fallback={<p style={{fontSize:12}}>Consultando vencimiento del dominio…</p>}><AvisoDominio/></Suspense></div><Suspense fallback={null}><SolapasAdmin/></Suspense></>}{children}{autorizado&&<Suspense fallback={null}><BancoContextualAdmin/></Suspense>}</>
}

async function BancoContextualAdmin(){
 let items:RespuestaRapida[]=[],error="";
 try{
  const db=dbEconomia()
  const q=await db.from("renacli_respuestas_manuales").select("codigo,categoria,titulo,texto").order("categoria").order("titulo")
  if(q.error)throw Error("Banco no disponible")
  items=await Promise.all((q.data||[]).map(async item=>{
   let renderizado=item.texto;
   if(item.texto.includes("{{")){
    const r=await db.rpc("renacli_renderizar_respuesta",{p_plantilla:item.texto})
    renderizado=r.error||typeof r.data!=="string"?"No se pudo consultar el valor vigente. Administración debe confirmar el importe antes de realizar el pago.":r.data
   }
   return {codigo:item.codigo,categoria:item.categoria,titulo:item.titulo,renderizado}
  }))
 }catch{error="No se pudo consultar el banco de respuestas."}
 return <AccesoRespuestas items={items} error={error}/>
}

type EventoDominio = { eventAction?: string; eventDate?: string }
function fechaDominio(valor: unknown): string | null {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(valor)) return null
  const dia = valor.slice(0, 10)
  const fecha = new Date(dia + "T00:00:00Z")
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === dia ? dia : null
}
function mostrarFechaDominio(fecha: string | null) {
  return fecha ? fecha.split("-").reverse().join("/") : "Sin confirmar"
}
async function consultarRenovacionDominio(): Promise<{fecha:string|null}> {
  "use server"
  const password=process.env.RENACLI_ADMIN_PASSWORD
  const token=(await cookies()).get("renacli_admin_session")?.value||""
  const esperado=Buffer.from(createHash("sha256").update(password||"").digest("hex"))
  const recibido=Buffer.from(token)
  if(!password||recibido.length!==esperado.length||!timingSafeEqual(recibido,esperado))return {fecha:null}
  const dominio = "renacli.com.ar"
  try {
    const respuesta = await fetch("https://rdap.nic.ar/domain/" + dominio,{
      headers:{Accept:"application/rdap+json, application/json","Cache-Control":"no-cache"},
      cache:"no-store",
      signal:AbortSignal.timeout(8000)
    })
    if(!respuesta.ok)return {fecha:null}
    const datos=await respuesta.json()
    if(typeof datos.ldhName!=="string"||datos.ldhName.toLowerCase().replace(/\.$/,"")!==dominio||!Array.isArray(datos.events))return {fecha:null}
    const eventos=datos.events as EventoDominio[]
    return {fecha:fechaDominio(eventos.find(e=>e.eventAction==="expiration")?.eventDate)}
  } catch {return {fecha:null}}
}

async function AvisoDominio() {
  const dominio = "renacli.com.ar"
  const referenciaAnterior: string | null = "2027-09-05"
  let registro: string | null = null
  let vencimiento: string | null = null
  try {
    const respuesta = await fetch("https://rdap.nic.ar/domain/" + dominio, {
      headers: { Accept: "application/rdap+json, application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    })
    if (respuesta.ok) {
      const datos = await respuesta.json()
      if (typeof datos.ldhName === "string" && datos.ldhName.toLowerCase().replace(/\.$/, "") === dominio && Array.isArray(datos.events)) {
        const eventos = datos.events as EventoDominio[]
        registro = fechaDominio(eventos.find(e => e.eventAction === "registration")?.eventDate)
        vencimiento = fechaDominio(eventos.find(e => e.eventAction === "expiration")?.eventDate)
      }
    }
  } catch { /* No bloquear el administrador si NIC no responde. */ }
  const oficial = vencimiento !== null
  const fecha = vencimiento ?? referenciaAnterior
  const hoy = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
  const dias = fecha ? Math.round((Date.parse(fecha + "T00:00:00Z") - Date.parse(hoy + "T00:00:00Z")) / 86400000) : null
  // Mantener el administrador despejado cuando el vencimiento oficial no es próximo.
  if (oficial && dias !== null && dias > 20) {
    return <div role="status" aria-label="Vencimiento del dominio" style={{display:"flex",justifyContent:"center",alignItems:"center",gap:6,margin:"6px auto",maxWidth:"1100px",padding:"5px 10px",borderRadius:8,background:"#f0fdf4",color:"#166534",fontSize:13,fontWeight:700,lineHeight:1.35}}>NIC Argentina · Faltan {dias} días</div>
  }
  const urgente = dias !== null && dias <= 7
  const cercano = dias !== null && dias <= 20
  const anticipado = dias !== null && dias <= 60
  const color = urgente ? "#991b1b" : !oficial ? "#92400e" : cercano ? "#9a3412" : anticipado ? "#92400e" : "#166534"
  const fondo = urgente ? "#fef2f2" : !oficial ? "#fffbeb" : cercano ? "#fff7ed" : anticipado ? "#fffbeb" : "#f0fdf4"
  const estado = !oficial ? "Vencimiento pendiente de confirmar en NIC Argentina" : dias === null ? "Sin fecha" : dias < 0 ? "Dominio vencido según el registro" : dias === 0 ? "VENCE HOY" : urgente ? "RENOVAR CON URGENCIA" : dias <= 15 ? "IMPORTANTE: renovar antes del vencimiento" : cercano ? "Ya podés renovar el dominio" : anticipado ? "Próximo a entrar en período de renovación" : "Dominio: vencimiento controlado"
  return (
    <section aria-label="Control de vencimiento del dominio" style={{margin:"12px auto 20px",maxWidth:"1100px",width:"100%",boxSizing:"border-box",border:"1px solid "+color,borderLeft:"5px solid "+color,borderRadius:12,padding:"14px 16px",background:fondo,color:"#172033",fontSize:"14px",lineHeight:1.5}}>
      <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12}}>
        <div>
          <strong style={{color,fontSize:16}}>{estado}</strong>
          <div style={{fontWeight:700}}>{dominio} · NIC Argentina</div>
          <div>Registro: {mostrarFechaDominio(registro)} · {oficial ? "Vencimiento informado por NIC" : "Vencimiento de referencia (no verificado)"}: <strong>{mostrarFechaDominio(fecha)}</strong></div>
          {dias !== null && <div style={{color,fontWeight:700}}>{!oficial ? "Estimación: " : ""}{dias < 0 ? "Vencido hace "+Math.abs(dias)+" días" : dias === 0 ? "Vence hoy" : "Faltan "+dias+" días"}</div>}
        </div>
        <a href="https://tramitesadistancia.gob.ar/" target="_blank" rel="noopener noreferrer" style={{display:"inline-block",padding:"10px 14px",borderRadius:8,background:color,color:"#fff",fontWeight:700,textDecoration:"none"}}>Consultar / renovar en TAD</a>
      </div>
      <p style={{margin:"8px 0 0",fontSize:12}}>{oficial ? "Consulta automática a RDAP de NIC Argentina al ingresar al panel. Confirmá el estado del trámite en TAD." : "No se pudo obtener la fecha oficial de vencimiento. Verificala en TAD; no se presupone que el dominio esté vigente."} Renovación habilitada desde 30 días antes del vencimiento. El aviso no realiza pagos automáticos.</p>
      <AlertaVencimientoDominio dominio={dominio} fecha={mostrarFechaDominio(fecha)} dias={dias} oficial={oficial} consultarAction={consultarRenovacionDominio}/>
    </section>
  )
}
