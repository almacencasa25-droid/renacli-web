import {NextRequest,NextResponse} from "next/server"
import {operador} from "../sesion"
import {dbEconomia} from "../../administrador/economia"
export const dynamic="force-dynamic"
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}})
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");if(!["https://www.renacli.com.ar","https://renacli.com.ar"].includes(origin||"")||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false,error:"Solicitud no autorizada."},403)
 const u=await operador();if(!u||u.modo_prueba!==false)return reply({ok:false,error:"Sesión o permiso inválido."},403)
 let x;try{x=await req.json()}catch{return reply({ok:false,error:"Solicitud inválida."},400)}
 if(x?.dni!==null&&(typeof x?.dni!=="string"||!/^\d{7,9}$/.test(x.dni)))return reply({ok:false,error:"DNI inválido."},400)
 const r=await dbEconomia().rpc("renacli_operador_reservar",{p_token:u.token,p_dni:x.dni})
 if(r.error)return reply({ok:false,error:"No se pudo comprobar la reserva. Volvé a intentar."},503)
 return reply(r.data,r.data?.ok?200:409)
}
