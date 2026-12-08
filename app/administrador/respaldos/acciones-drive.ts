"use server"
import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {randomUUID} from "node:crypto"
import {authEconomia,dbEconomia} from "../economia"
import {BASE,CALLBACK,STATE_COOKIE,CODE_COOKIE,cookieOptions,habilitado,cifrar,descifrar,random,challenge,driveScope,intercambiar,renovar,identidad,probarDrive,diagnosticoDrive,ErrorDrive,type Codigo} from "./drive"
const go=(r:string,diagnostico?:string)=>redirect(BASE+"?resultado="+r+(diagnostico?"&diagnostico="+encodeURIComponent(diagnostico):""))
const text=(f:FormData,k:string)=>String(f.get(k)||"").trim()
async function autorizado(){await authEconomia();if(!habilitado())go("prueba")}
export async function guardarGoogle(f:FormData){
 await autorizado();const id=text(f,"cliente_id"),secret=text(f,"cliente_secreto");
 if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)||id.length>250||!secret||secret.length>512||f.get("confirmar")!=="si")go("credenciales");
 const r=await dbEconomia().from("renacli_drive_conexion").update({cliente_id:id,cliente_secreto_cifrado:cifrar(secret,"cliente"),configuracion_id:randomUUID(),actualizado_en:new Date().toISOString()}).eq("id",1).select("id");
 go(r.error||!r.data?.length?"error":"google_guardado")
}
export async function conectarDrive(f:FormData){
 await autorizado();const email=text(f,"email").toLowerCase();
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))go("email");
 const r=await dbEconomia().from("renacli_drive_conexion").select("cliente_id,configuracion_id").eq("id",1).maybeSingle();
 if(r.error||!r.data?.cliente_id)go("sin_cliente");
 const state=random(),verifier=random(),jar=await cookies();
 jar.set(STATE_COOKIE,cifrar(JSON.stringify({state,verifier,email,config:r.data.configuracion_id,exp:Date.now()+600000}),"oauth-state"),cookieOptions);
 jar.set(CODE_COOKIE,"",{...cookieOptions,maxAge:0});
 const params=new URLSearchParams({client_id:r.data.cliente_id,redirect_uri:CALLBACK,response_type:"code",scope:"openid email "+driveScope,access_type:"offline",prompt:"consent select_account",login_hint:email,state,code_challenge:challenge(verifier),code_challenge_method:"S256"});
 redirect("https://accounts.google.com/o/oauth2/v2/auth?"+params)
}
export async function confirmarDrive(){
 await autorizado();const jar=await cookies(),raw=jar.get(CODE_COOKIE)?.value||"";
 jar.set(CODE_COOKIE,"",{...cookieOptions,maxAge:0});
 let result="drive_error",etapa="autorizacion",diagnostico="";
 try{
  if(!raw)throw new ErrorDrive("sin_codigo");const x:Codigo=JSON.parse(descifrar(raw,"oauth-code"));if(!x.code||x.exp<Date.now())throw new ErrorDrive("vencido");etapa="configuracion";
  const db=dbEconomia(),r=await db.from("renacli_drive_conexion").select("*").eq("id",1).maybeSingle(),d=r.data;
  if(r.error||!d||d.configuracion_id!==x.config||!d.cliente_id||!d.cliente_secreto_cifrado)throw Error("Configuración modificada");
  const secret=descifrar(d.cliente_secreto_cifrado,"cliente");etapa="intercambio";const refresh=await intercambiar(d.cliente_id,secret,x.code,x.verifier);etapa="renovacion";const access=await renovar(d.cliente_id,secret,refresh);etapa="identidad";const user=await identidad(access);
  if(user.email!==x.email){result="cuenta_distinta"}else{
   etapa="archivo";const t=await probarDrive(access,d.cuenta_sub===user.sub&&d.cliente_activo_id===d.cliente_id?d.carpeta_id:null);etapa="guardado";
   const saved=await db.from("renacli_drive_conexion").update({cuenta_email:user.email,cuenta_sub:user.sub,cliente_activo_id:d.cliente_id,cliente_activo_secreto_cifrado:cifrar(secret,"activo"),refresh_cifrado:cifrar(refresh,"refresh"),carpeta_id:t.carpeta,archivo_prueba_id:t.archivo,verificado_en:new Date().toISOString(),actualizado_en:new Date().toISOString(),configuracion_id:randomUUID()}).eq("id",1).eq("configuracion_id",x.config).select("id");
   if(saved.error||!saved.data?.length)throw Error("No se confirmó conexión");
   result="drive_ok"
  }
 }catch(e){diagnostico=etapa+"_"+diagnosticoDrive(e);console.warn("[RENACLI Drive] prueba fallida:",diagnostico)}
 go(result,diagnostico)
}
export async function comprobarDrive(){
 await autorizado();let result="drive_error",etapa="configuracion",diagnostico="";
 try{const db=dbEconomia(),r=await db.from("renacli_drive_conexion").select("*").eq("id",1).maybeSingle(),d=r.data;
 if(r.error||!d?.refresh_cifrado||!d.cliente_activo_id||!d.cliente_activo_secreto_cifrado||!d.carpeta_id)throw Error("Sin conexión");
 etapa="renovacion";const access=await renovar(d.cliente_activo_id,descifrar(d.cliente_activo_secreto_cifrado,"activo"),descifrar(d.refresh_cifrado,"refresh"));etapa="identidad";const u=await identidad(access);
 if(u.sub!==d.cuenta_sub||u.email!==d.cuenta_email)throw Error("Cuenta distinta");
 etapa="archivo";const t=await probarDrive(access,d.carpeta_id);etapa="guardado";
 const saved=await db.from("renacli_drive_conexion").update({archivo_prueba_id:t.archivo,verificado_en:new Date().toISOString(),actualizado_en:new Date().toISOString()}).eq("id",1).eq("configuracion_id",d.configuracion_id).eq("cuenta_sub",d.cuenta_sub).select("id");
 if(saved.error||!saved.data?.length)throw Error("No se confirmó prueba");result="drive_ok";
 }catch(e){diagnostico=etapa+"_"+diagnosticoDrive(e);console.warn("[RENACLI Drive] comprobación fallida:",diagnostico)}
 go(result,diagnostico)
}
