import "server-only"
import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {createHash,randomBytes,scryptSync,timingSafeEqual} from "node:crypto"
import {dbEconomia} from "../administrador/economia"
export const COOKIE="renacli_operador_session"
export const digest=(value:string)=>createHash("sha256").update(value).digest("hex")
export function hashClave(clave:string){const salt=randomBytes(16).toString("hex");return salt+":"+scryptSync(clave,salt,64).toString("hex")}
export function compararClave(clave:string,stored:string){try{const [salt,hash]=stored.split(":");if(!/^[a-f0-9]{32}$/.test(salt)||! /^[a-f0-9]{128}$/.test(hash))return false;return timingSafeEqual(scryptSync(clave,salt,64),Buffer.from(hash,"hex"))}catch{return false}}
export async function operador(){if(process.env.VERCEL_ENV==="preview")return null;const raw=(await cookies()).get(COOKIE)?.value||"";if(!/^[a-f0-9]{64}$/.test(raw))return null;const token=digest(raw),db=dbEconomia();const s=await db.from("renacli_operador_sesiones").select("operador_id").eq("token_hash",token).gt("vence_en",new Date().toISOString()).maybeSingle();if(s.error||!s.data)return null;const u=await db.from("renacli_operadores").select("id,usuario,nombre,color_tema,activo,modo_prueba,permiso_alta,permiso_editar,permiso_acreditar,permiso_suspender").eq("id",s.data.operador_id).eq("activo",true).maybeSingle();return u.error||!u.data||typeof u.data.modo_prueba!=="boolean"?null:{...u.data,token}}
export async function exigirOperador(){const u=await operador();if(!u)redirect("/operador");return u}
