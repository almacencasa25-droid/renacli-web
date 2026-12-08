"use server"
import {redirect} from "next/navigation"
import {randomBytes,randomUUID} from "node:crypto"
import {authEconomia,dbEconomia} from "../economia"
import {BASE,habilitado,descifrar,renovar,identidad,diagnosticoDrive} from "./drive"
import {sellar,abrir,sha256,comparar,muestra} from "./formato-respaldo"
export async function probarRespaldo(f:FormData){
 await authEconomia();if(!habilitado()||f.get("confirmar")!=="si")redirect(BASE+"?resultado=prueba")
 let resultado="cifrado_error",diagnostico="interno",etapa="conexion"
 const db=dbEconomia()
 try{
  const r=await db.from("renacli_drive_conexion").select("*").eq("id",1).maybeSingle(),d=r.data
  if(r.error||!d?.refresh_cifrado||!d.carpeta_id||!d.verificado_en)throw Error("sin_conexion")
  const access=await renovar(d.cliente_activo_id,descifrar(d.cliente_activo_secreto_cifrado,"activo"),descifrar(d.refresh_cifrado,"refresh"))
  const u=await identidad(access)
  if(u.sub!==d.cuenta_sub||u.email!==d.cuenta_email)throw Error("cuenta_distinta")
  const headers={Authorization:"Bearer "+access}
  if(!/^[A-Za-z0-9_-]{5,200}$/.test(d.carpeta_id))throw Error("carpeta_invalida")
  const folder=await fetch("https://www.googleapis.com/drive/v3/files/"+d.carpeta_id+"?fields=id,mimeType,trashed,appProperties",{headers,cache:"no-store",signal:AbortSignal.timeout(15000)})
  if(!folder.ok)throw Error("carpeta_inaccesible")
  const info=await folder.json();if(info.trashed||info.mimeType!=="application/vnd.google-apps.folder"||info.appProperties?.renacli!=="respaldo-prueba-v1")throw Error("carpeta_no_prueba")
  etapa="cifrado";const original=muestra(),key=randomBytes(32),encrypted=sellar(original,key),hash=sha256(encrypted)
  if(!comparar(abrir(encrypted,key),original))throw Error("recuperacion_local")
  const altered=Buffer.from(encrypted);altered[altered.length-1]^=1;let rejected=false;try{abrir(altered,key)}catch{rejected=true}if(!rejected)throw Error("integridad_no_validada")
  etapa="subida";const id=randomUUID()
  const create=await fetch("https://www.googleapis.com/drive/v3/files?fields=id",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({name:"RENACLI-PRUEBA-CIFRADA-"+id+".rncb",parents:[d.carpeta_id],mimeType:"application/octet-stream",appProperties:{renacli:"respaldo-cifrado-prueba-v1",prueba:id}}),cache:"no-store",signal:AbortSignal.timeout(15000)})
  if(!create.ok)throw Error("crear_archivo");const file=await create.json();if(typeof file.id!=="string"||! /^[A-Za-z0-9_-]{5,200}$/.test(file.id))throw Error("archivo_invalido")
  const upload=await fetch("https://www.googleapis.com/upload/drive/v3/files/"+file.id+"?uploadType=media&fields=id",{method:"PATCH",headers:{...headers,"Content-Type":"application/octet-stream"},body:new Uint8Array(encrypted),cache:"no-store",signal:AbortSignal.timeout(15000)})
  if(!upload.ok)throw Error("subida_fallida")
  etapa="recuperacion";const read=await fetch("https://www.googleapis.com/drive/v3/files/"+file.id+"?alt=media",{headers,cache:"no-store",signal:AbortSignal.timeout(15000)})
  if(!read.ok)throw Error("lectura_fallida")
  const downloaded=Buffer.from(await read.arrayBuffer())
  if(sha256(downloaded)!==hash||!comparar(downloaded,encrypted)||!comparar(abrir(downloaded,key),original))throw Error("integridad_remota")
  etapa="registro";const saved=await db.from("renacli_respaldo_pruebas").insert({id,cuenta_sub:d.cuenta_sub,archivo_id:file.id,bytes:encrypted.length,sha256:hash,estado:"verificada"});if(saved.error)throw Error("registro_fallido")
  resultado="cifrado_ok";diagnostico=""
 }catch(e){diagnostico=etapa+"_"+diagnosticoDrive(e);console.warn("[RENACLI respaldo prueba]",diagnostico)}
 redirect(BASE+"?resultado="+resultado+(diagnostico?"&diagnostico="+encodeURIComponent(diagnostico):""))
}
