import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {createHash,timingSafeEqual} from "node:crypto"
import {createClient} from "@supabase/supabase-js"

export async function autorizadoEconomia(){
 const pw=process.env.RENACLI_ADMIN_PASSWORD,t=(await cookies()).get("renacli_admin_session")?.value||""
 const a=Buffer.from(t),b=Buffer.from(createHash("sha256").update(pw||"").digest("hex"))
 return !!pw&&a.length===b.length&&timingSafeEqual(a,b)
}
export async function authEconomia(){if(!await autorizadoEconomia())redirect("/administrador")}
export function dbEconomia(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY
 if(!url||!key)throw Error("Supabase sin configurar")
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
}
export function dinero(n:unknown){return n==null?"Sin informar":new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(Number(n))}
export function hoy(){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}
export function dia(v:string|null|undefined){if(!v)return "Sin informar";return v.length===10?v:new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v))}
export function fechaCorta(v:string|null|undefined){const d=dia(v);return /^\d{4}-\d{2}-\d{2}$/.test(d)?d.split("-").reverse().join("/"):d}
export function importe(v:unknown){const raw=String(v??"").trim().replace(",",".");return /^\d{1,10}(\.\d{1,2})?$/.test(raw)&&Number(raw)>0?Number(raw):null}
export function fechaValida(s:string){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s}
export const conceptos:Record<string,string>={alta:"Alta",renovacion:"Renovación",base_inverter:"Ampliación Base → Inverter",base_superior:"Ampliación Base → Superior",inverter_superior:"Ampliación Inverter → Superior"}
export const campo="w-full rounded-md border border-slate-300 bg-slate-100 p-2.5 text-slate-900"
export const boton="rounded-lg bg-blue-800 px-4 py-2.5 font-bold text-white hover:bg-blue-900 disabled:opacity-50"
export const th="whitespace-nowrap border-b border-slate-300 bg-slate-200 px-3 py-3 text-left text-xs font-bold uppercase text-slate-700"
export const td="whitespace-nowrap border-b border-slate-200 px-3 py-3 text-sm"
export function centavos(v:unknown){return Math.round(Number(v||0)*100)}
