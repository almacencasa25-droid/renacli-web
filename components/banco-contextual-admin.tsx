import AccesoRespuestas,{type EtapaRespuesta} from "./acceso-respuestas"
import {dbEconomia} from "../app/administrador/economia"
import type {RespuestaRapida} from "./respuestas-rapidas"

export default async function BancoContextualAdmin({etapa,contexto="",barra=false,omitirPendientes=false}:{etapa?:EtapaRespuesta;contexto?:string;barra?:boolean;omitirPendientes?:boolean}){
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
 return <AccesoRespuestas items={items} error={error} etapa={etapa} contexto={contexto} barra={barra} omitirPendientes={omitirPendientes}/>
}
