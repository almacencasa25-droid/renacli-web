import {NextRequest,NextResponse} from "next/server"
import {randomBytes} from "node:crypto"
import {operador} from "../sesion"
import {dbEconomia} from "../../administrador/economia"
export const dynamic="force-dynamic"
const result=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store, private","Pragma":"no-cache","Referrer-Policy":"no-referrer"}})
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");
 if(origin!=="https://www.renacli.com.ar"&&origin!=="https://renacli.com.ar")return result({error:"Origen no autorizado."},403)
 if(!req.headers.get("content-type")?.startsWith("application/json"))return result({error:"Solicitud inválida."},415)
 const u=await operador();if(!u?.permiso_alta||u.modo_prueba!==false)return result({error:"Sesión vencida o sin permiso de alta. Volvé a ingresar."},403)
 let x;try{x=await req.json()}catch{return result({error:"Solicitud inválida."},400)}
 if(!Number.isSafeInteger(x?.id)||x.id<=0||x.confirmar!==true||typeof x.reemitir!=="boolean")return result({error:"Confirmá los datos del titular."},400)
 const clave=randomBytes(9).toString("hex")
 const r=await dbEconomia().rpc("renacli_operador_emitir_clave",{p_token:u.token,p_id:x.id,p_clave:clave,p_reemitir:x.reemitir})
 if(!r.error&&r.data==="ok")return result({clave})
 const mensajes:Record<string,string>={permiso:"Sesión o permiso no válido.",no_vigente:"La matrícula no está vigente.",foto:"Primero cargá la fotografía.",disponibilidad:"Primero confirmá la disponibilidad del técnico.",existente:"Ya existe una clave. Actualizá el estado; si no está vinculada podrás generar otra.",vinculada:"El celular ya está vinculado o el acceso está deshabilitado. No se modificó la credencial."}
 if(r.error)console.warn("[operador clave] RPC",r.error.code)
 return result({error:(r.error?.message?.includes("Trámite en gestión")?"El trámite está siendo gestionado por otro operador.":mensajes[String(r.data)])||"No se pudo generar la clave. Actualizá el trámite antes de volver a intentar."},409)
}
