import "server-only"
import {createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual} from "node:crypto"
import {gzipSync,gunzipSync} from "node:zlib"
const MAGIC=Buffer.from("RNCB01")
export function sha256(b:Buffer){return createHash("sha256").update(b).digest("hex")}
export function sellar(b:Buffer,key:Buffer){if(key.length!==32)throw Error("clave_invalida");const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);c.setAAD(MAGIC);const payload=Buffer.concat([c.update(gzipSync(b)),c.final()]);return Buffer.concat([MAGIC,iv,c.getAuthTag(),payload])}
export function abrir(b:Buffer,key:Buffer){if(b.length<35||key.length!==32||!b.subarray(0,6).equals(MAGIC))throw Error("formato_invalido");const d=createDecipheriv("aes-256-gcm",key,b.subarray(6,18));d.setAAD(MAGIC);d.setAuthTag(b.subarray(18,34));return gunzipSync(Buffer.concat([d.update(b.subarray(34)),d.final()]),{maxOutputLength:8*1024*1024})}
export function comparar(a:Buffer,b:Buffer){return a.length===b.length&&timingSafeEqual(a,b)}
export function muestra(){const archivo=Buffer.from("RENACLI: archivo ficticio de recuperación.\n","utf8");return Buffer.from(JSON.stringify({version:1,entorno:"prueba",creado_en:new Date().toISOString(),tablas:{matriculados:[{id:"DEMO-001",nombre:"Técnico ficticio",estado:"prueba"}],pagos:[{id:"DEMO-PAGO-001",importe:"52500.00",estado:"simulado"}]},archivos:[{ruta:"prueba/documento.txt",sha256:sha256(archivo),contenido:archivo.toString("base64")}]}),"utf8")}
