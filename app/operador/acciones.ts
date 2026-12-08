"use server"
import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {randomBytes,randomUUID} from "node:crypto"
import {dbEconomia} from "../administrador/economia"
import {COOKIE,digest,compararClave,exigirOperador} from "./sesion"
const base="/operador"
const field=(f:FormData,k:string)=>String(f.get(k)||"").trim()
const dest=(id:number,msg:string,step?:string)=>base+"?id="+id+(step?"&paso="+step:"")+"&resultado="+encodeURIComponent(msg)
export async function ingresar(f:FormData){
 if(process.env.VERCEL_ENV==="preview")redirect(base+"?error=preview");
 const usuario=field(f,"usuario").toLowerCase(),clave=String(f.get("clave")||"");
 if(!/^[a-z0-9._-]{3,40}$/.test(usuario)||clave.length<10||clave.length>128)redirect(base+"?error=acceso");
 const db=dbEconomia(),q=await db.from("renacli_operadores").select("id,clave_hash,activo,bloqueado_hasta").eq("usuario",usuario).maybeSingle(),u=q.data;
 if(q.error||!u||!u.activo||(u.bloqueado_hasta&&Date.parse(u.bloqueado_hasta)>Date.now()))redirect(base+"?error=acceso");
 const token=randomBytes(32).toString("hex"),correcta=compararClave(clave,u.clave_hash);
 const r=await db.rpc("renacli_operador_iniciar",{p_id:u.id,p_hash_observado:u.clave_hash,p_correcta:correcta,p_token:digest(token)});
 if(r.error||r.data!==true)redirect(base+"?error=acceso");
 (await cookies()).set(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/operador",maxAge:8*3600});
 redirect(base)
}
export async function salir(){const raw=(await cookies()).get(COOKIE)?.value;if(raw)await dbEconomia().from("renacli_operador_sesiones").delete().eq("token_hash",digest(raw));(await cookies()).set(COOKIE,"",{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/operador",maxAge:0});redirect(base)}
export async function mutar(f:FormData){const u=await exigirOperador(),accion=field(f,"accion"),id=Number(field(f,"id")||0);if(!Number.isSafeInteger(id)||id<0||!["alta","editar","suspender","disponibilidad","clave","solicitud","envio","acreditar","cierre"].includes(accion))redirect(base);const datos:Record<string,string>={};const keys:Record<string,string[]>={alta:["nombre","dni","telefono","email","domicilio","localidad","provincia"],editar:["nombre","dni","telefono","email","domicilio","localidad","provincia","motivo"],suspender:["motivo"],disponibilidad:["disponible"],clave:["clave"],solicitud:["enfriar"],envio:[],acreditar:["orden","operacion","importe","fecha","confirmar"],cierre:[]};for(const k of keys[accion])datos[k]=field(f,k);if(["alta","editar","suspender","solicitud","envio","acreditar","cierre"].includes(accion)&&field(f,"confirmar")!=="si")redirect(id?dest(id,"confirmar"):base+"?nuevo=1&error=confirmar");if(accion==="alta"&&(!/^[0-9]{7,8}$/.test(datos.dni)||!datos.nombre||!datos.localidad||!datos.provincia||!datos.telefono||!datos.email||!datos.domicilio))redirect(base+"?nuevo=1&error=datos");if(accion==="acreditar")datos.importe=datos.importe.replace(",",".");const r=await dbEconomia().rpc("renacli_operador_mutacion",{p_token:u.token,p_accion:accion,p_id:id||null,p_datos:datos});if(r.error||!r.data?.ok){const msg=r.error?.message||"";const reason=(msg.includes("DNI existente")||r.error?.code==="23505")?"dni":msg.includes("Permiso")?"permiso":msg.includes("Transferencia rechazada")?"pago":"error";redirect(id?dest(id,reason,accion==="editar"?"editar":undefined):base+"?nuevo=1&error="+reason)}const next=Number(r.data.id);redirect(dest(next,"guardado",accion==="editar"?"datos":undefined))}

export async function guardarFoto(f:FormData){
 const u=await exigirOperador(),id=Number(field(f,"id")),file=f.get("foto");
 if(!u.permiso_alta||!Number.isSafeInteger(id)||id<=0||field(f,"confirmar")!=="si"||!(file instanceof File)||file.size<32||file.size>3*1024*1024)redirect(dest(id,"foto"));
 const bytes=Buffer.from(await file.arrayBuffer());
 const tipo=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP"?"image/webp":"";
 if(!tipo||file.type!==tipo)redirect(dest(id,"foto"));
 const db=dbEconomia(),[m,a]=await Promise.all([db.from("matriculados").select("foto_url,estado").eq("id",id).maybeSingle(),db.from("renacli_operador_altas").select("matriculado_id").eq("matriculado_id",id).maybeSingle()]);
 if(m.error||a.error||!m.data||!a.data||m.data.estado!=="vigente"||m.data.foto_url)redirect(dest(id,"foto"));
 const ruta=id+"/operador-"+randomUUID()+"."+(tipo==="image/jpeg"?"jpg":tipo==="image/png"?"png":"webp");
 const up=await db.storage.from("fotos-matriculados").upload(ruta,bytes,{contentType:tipo,upsert:false});
 if(up.error)redirect(dest(id,"foto"));
 const url=db.storage.from("fotos-matriculados").getPublicUrl(ruta).data.publicUrl;
 const saved=await db.rpc("renacli_operador_mutacion",{p_token:u.token,p_accion:"foto",p_id:id,p_datos:{ruta,url}});
 if(saved.error||!saved.data?.ok){await db.storage.from("fotos-matriculados").remove([ruta]);redirect(dest(id,"foto"))}
 redirect(dest(id,"guardado"))
}

export async function generarClaveVinculacion(_prev:{clave?:string;error?:string},f:FormData):Promise<{clave?:string;error?:string}>{
 const u=await exigirOperador(),id=Number(field(f,"id"));
 if(!u.permiso_alta||!Number.isSafeInteger(id)||id<=0)return {error:"No tenés permiso para generar la vinculación."};
 if(field(f,"confirmar")!=="si")return {error:"Confirmá la identidad del titular."};
 const clave=randomBytes(9).toString("hex");
 const r=await dbEconomia().rpc("renacli_operador_clave_inicial",{p_token:u.token,p_id:id,p_clave:clave});
 if(!r.error&&r.data==="ok")return {clave};
 const mensajes:Record<string,string>={permiso:"Sesión o permiso no válido.",no_vigente:"La matrícula no está vigente.",foto:"Primero cargá la fotografía.",disponibilidad:"Primero confirmá la disponibilidad del técnico.",existente:"Ya existe una clave o vinculación. No se modificó. Actualizá el estado."};
 return {error:mensajes[String(r.data)]||"No se pudo generar la clave. Actualizá el estado antes de intentar nuevamente."}
}
