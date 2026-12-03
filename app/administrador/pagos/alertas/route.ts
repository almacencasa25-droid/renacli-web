import {autorizadoEconomia,dbEconomia} from "../../economia"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store"}
export async function GET(){
 if(!await autorizadoEconomia())return Response.json({ok:false},{status:401,headers})
 try{
 const db=dbEconomia(),limite=new Date(Date.now()-24*60*60*1000).toISOString()
 const [avisos,demorados]=await Promise.all([
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).eq("canal_pago","transferencia").eq("estado","pendiente").not("transferencia_aviso_en","is",null),
 db.from("renacli_ordenes_pago").select("id",{count:"exact",head:true}).eq("estado","pendiente").or("transferencia_aviso_en.lt."+limite+",and(transferencia_aviso_en.is.null,creado_en.lt."+limite+")")
 ])
 if(avisos.error||demorados.error)return Response.json({ok:false},{status:503,headers})
 return Response.json({ok:true,avisos:avisos.count??0,demorados:demorados.count??0},{headers})
 }catch{return Response.json({ok:false},{status:503,headers})}
}
