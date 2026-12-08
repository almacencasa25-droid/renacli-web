import {NextRequest,NextResponse} from "next/server"
import {operador} from "../sesion"
import {dbEconomia} from "../../administrador/economia"
export const dynamic="force-dynamic"
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}})
export async function GET(){const u=await operador();if(!u?.permiso_alta||u.modo_prueba!==false)return reply({error:"Sesión o permiso inválido."},403);const r=await dbEconomia().rpc("renacli_operador_evaluaciones",{p_token:u.token,p_dni:null});if(r.error||!Array.isArray(r.data?.registros))return reply({error:"No se pudieron consultar las evaluaciones."},503);return reply(r.data)}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");if(!["https://www.renacli.com.ar","https://renacli.com.ar"].includes(origin||"")||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Solicitud no autorizada."},403);
 const u=await operador();if(!u?.permiso_alta||u.modo_prueba!==false)return reply({error:"Sesión o permiso inválido."},403);
 let x;try{x=await req.json()}catch{return reply({error:"Solicitud inválida."},400)}
 if(!Number.isSafeInteger(x?.consulta_id)||x.consulta_id<=0||x.confirmar!==true)return reply({error:"Confirmá la identidad del aspirante."},400)
 const r=await dbEconomia().rpc("renacli_operador_habilitar_evaluacion",{p_token:u.token,p_consulta:x.consulta_id});
 if(r.error){const msg=r.error.message||"";return reply({error:/Banco|Distribución|Configuración/.test(msg)?"No se pudo generar el examen. Revisar banco de preguntas y configuración con Administración.":/suspendida|DNI|Trámite en gestión/.test(msg)?msg:"No se pudo habilitar la evaluación. Verificá el trámite."},409)}
 return reply({ok:true})
}
