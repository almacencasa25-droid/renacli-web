import "server-only"
import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from "node:crypto"
export const BASE="/administrador/respaldos"
export const ORIGIN="https://www.renacli.com.ar"
export const CALLBACK=ORIGIN+BASE+"/drive/callback"
export const STATE_COOKIE="renacli_drive_estado"
export const CODE_COOKIE="renacli_drive_codigo"
export const COOKIE_PATH=BASE
export const driveScope="https://www.googleapis.com/auth/drive.file"
const tokenEndpoint="https://oauth2.googleapis.com/token"
const driveEndpoint="https://www.googleapis.com/drive/v3"
export function habilitado(){return process.env.VERCEL_ENV==="production"&&!!process.env.SUPABASE_SECRET_KEY}
function key(){const secret=process.env.SUPABASE_SECRET_KEY;if(!secret)throw Error("Configuración de servidor incompleta");return Buffer.from(hkdfSync("sha256",secret,"RENACLI/Drive/v1","cifrado independiente",32))}
export function cifrar(value:string,context:string){const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key(),iv);c.setAAD(Buffer.from(context));const data=Buffer.concat([c.update(value,"utf8"),c.final()]);return ["v1",iv.toString("base64url"),c.getAuthTag().toString("base64url"),data.toString("base64url")].join(".")}
export function descifrar(value:string,context:string){const [v,iv,tag,data]=value.split(".");if(v!=="v1"||!iv||!tag||!data)throw Error("Credencial inválida");const d=createDecipheriv("aes-256-gcm",key(),Buffer.from(iv,"base64url"));d.setAAD(Buffer.from(context));d.setAuthTag(Buffer.from(tag,"base64url"));return Buffer.concat([d.update(Buffer.from(data,"base64url")),d.final()]).toString("utf8")}
export function random(){return randomBytes(32).toString("base64url")}
export function challenge(verifier:string){return createHash("sha256").update(verifier).digest("base64url")}
export type Intento={state:string;verifier:string;email:string;config:string;exp:number}
export type Codigo=Intento&{code:string}
export const cookieOptions={httpOnly:true,secure:true,sameSite:"lax" as const,path:COOKIE_PATH,maxAge:600}
export function validarIntento(s:string):Intento{const x=JSON.parse(descifrar(s,"oauth-state"));if(typeof x.state!=="string"||typeof x.verifier!=="string"||typeof x.config!=="string"||typeof x.email!=="string"||!Number.isFinite(x.exp)||x.exp<Date.now())throw Error("Autorización vencida");return x}
const codigosGoogle=new Set(["invalid_client","invalid_grant","invalid_request","invalid_scope","unauthorized_client","access_denied","insufficientPermissions","insufficientFilePermissions","accessNotConfigured","storageQuotaExceeded","rateLimitExceeded","userRateLimitExceeded","SERVICE_DISABLED","ACCESS_TOKEN_SCOPE_INSUFFICIENT","PERMISSION_DENIED","UNAUTHENTICATED","notFound","quotaExceeded"])
export class ErrorDrive extends Error{constructor(public codigo:string){super(codigo)}}
async function verificarRespuesta(r:Response){if(r.ok)return;let code="";try{const x=await r.json();const candidatos=[typeof x.error==="string"?x.error:null,x.error?.errors?.[0]?.reason,x.error?.details?.[0]?.reason,x.error?.status];code=candidatos.find(v=>typeof v==="string"&&codigosGoogle.has(v))||""}catch{}throw new ErrorDrive("http_"+r.status+(code?"_"+code:""))}
async function json(url:string,init:RequestInit){const r=await fetch(url,{...init,cache:"no-store",signal:AbortSignal.timeout(15000)});await verificarRespuesta(r);return r.json()}
export function diagnosticoDrive(e:unknown){if(e instanceof ErrorDrive&&/^[a-zA-Z0-9_]{1,100}$/.test(e.codigo))return e.codigo;if(e instanceof Error&&(e.name==="TimeoutError"||e.name==="AbortError"))return "tiempo";return "interno"}
export async function intercambiar(id:string,secret:string,code:string,verifier:string){const x=await json(tokenEndpoint,{method:"POST",body:new URLSearchParams({client_id:id,client_secret:secret,code,code_verifier:verifier,redirect_uri:CALLBACK,grant_type:"authorization_code"})});if(typeof x.refresh_token!=="string"||!x.refresh_token)throw new ErrorDrive("sin_refresh");if(typeof x.scope==="string"&&!x.scope.split(/\s+/).includes(driveScope))throw new ErrorDrive("sin_permiso_drive");return x.refresh_token as string}
export async function renovar(id:string,secret:string,refresh:string){const x=await json(tokenEndpoint,{method:"POST",body:new URLSearchParams({client_id:id,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"})});if(typeof x.access_token!=="string"||!x.access_token)throw new ErrorDrive("sin_access");if(typeof x.scope==="string"&&!x.scope.split(/\s+/).includes(driveScope))throw new ErrorDrive("sin_permiso_drive");return x.access_token as string}
export async function identidad(access:string){const h={Authorization:"Bearer "+access};const x=await json("https://openidconnect.googleapis.com/v1/userinfo",{headers:h});if(x.email_verified!==true||typeof x.email!=="string"||typeof x.sub!=="string")throw new ErrorDrive("email_no_verificado");return {email:x.email.toLowerCase(),sub:x.sub}}
function idValido(id:unknown):id is string{return typeof id==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(id)}
export async function probarDrive(access:string,folder?:string|null){
 const headers={Authorization:"Bearer "+access};
 let carpeta=folder||"";
 if(carpeta){if(!idValido(carpeta))throw Error("Carpeta inválida");const info=await json(driveEndpoint+"/files/"+carpeta+"?fields=id,mimeType,trashed,appProperties",{headers});if(info.trashed||info.mimeType!=="application/vnd.google-apps.folder"||info.appProperties?.renacli!=="respaldo-prueba-v1")throw Error("Carpeta de prueba no disponible")}
 else {const x=await json(driveEndpoint+"/files?fields=id",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({name:"RENACLI — RESPALDOS DE PRUEBA",mimeType:"application/vnd.google-apps.folder",appProperties:{renacli:"respaldo-prueba-v1"}})});carpeta=x.id;if(!idValido(carpeta))throw Error("No se confirmó carpeta")}
 const contenido="RENACLI - PRUEBA DE CONEXIÓN\nSin datos de matriculados.\n"+new Date().toISOString()+"\nControl: "+random();
 // Crear metadatos y cargar los bytes por separado para evitar problemas de codificación multipart.
 const f=await json(driveEndpoint+"/files?fields=id",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({name:"RENACLI-prueba-"+new Date().toISOString().replace(/[:.]/g,"-")+".txt",parents:[carpeta],mimeType:"text/plain",appProperties:{renacli:"respaldo-prueba-v1"}})});
 if(!idValido(f.id))throw new ErrorDrive("archivo_sin_id");
 const carga=await fetch("https://www.googleapis.com/upload/drive/v3/files/"+f.id+"?uploadType=media&fields=id",{method:"PATCH",headers:{...headers,"Content-Type":"text/plain; charset=UTF-8"},body:contenido,cache:"no-store",signal:AbortSignal.timeout(15000)});
 await verificarRespuesta(carga);
 const read=await fetch(driveEndpoint+"/files/"+f.id+"?alt=media",{headers,cache:"no-store",signal:AbortSignal.timeout(15000)});
 await verificarRespuesta(read);if(await read.text()!==contenido)throw new ErrorDrive("lectura_distinta");
 return {carpeta,archivo:f.id}
}
