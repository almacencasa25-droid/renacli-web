import {autorizadoEconomia} from "../../../economia"
import {certificadoParaDescargar,respuestaCertificado} from "@/lib/certificado-acreditacion-descarga"
export const dynamic="force-dynamic"
export const runtime="nodejs"
export async function GET(_r:Request,{params}:{params:Promise<{id:string}>}){
 if(!await autorizadoEconomia())return new Response(null,{status:403})
 const {id}=await params
 if(!/^[0-9a-f-]{36}$/i.test(id))return new Response(null,{status:404})
 try{return respuestaCertificado(await certificadoParaDescargar(id))}
 catch{return Response.json({error:"No se pudo actualizar el certificado. Reintentá."},{status:503,headers:{"Cache-Control":"private, no-store"}})}
}
