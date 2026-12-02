import { NextRequest, NextResponse } from "next/server"
import { createHmac, timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(status:number,extra:Record<string,unknown>={})=>NextResponse.json({ok:status===200,...extra},{status})
export async function POST(req:NextRequest){
 const key=process.env.MP_WEBHOOK_SECRET,token=process.env.MP_ACCESS_TOKEN,collector=process.env.MP_COLLECTOR_ID
 const test=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="integracion-pagos-renacli"
 const prod=process.env.VERCEL_ENV==="production"&&process.env.RENACLI_PAGOS_ENABLED==="true"
 if(!key||!token||(!test&&!prod))return reply(503)
 const id=(req.nextUrl.searchParams.get("data.id")||"").toUpperCase(),requestId=req.headers.get("x-request-id")||""
 const parts=Object.fromEntries((req.headers.get("x-signature")||"").split(",").map(x=>x.trim().split("=")))
 if(!/^ORD[A-Z0-9]{20,45}$/.test(id)||!requestId||!/^\d+$/.test(parts.ts||"")||!(/^[a-f0-9]{64}$/i.test(parts.v1||"")))return reply(401)
 const manifest="id:"+id.toLowerCase()+";request-id:"+requestId+";ts:"+parts.ts+";"
 const expected=createHmac("sha256",key).update(manifest).digest()
 if(!timingSafeEqual(expected,Buffer.from(parts.v1,"hex")))return reply(401)
 try{
   const body=await req.json()
   if(body.type!=="order"||String(body.data?.id).toUpperCase()!==id)return reply(400)
   if(test&&(body.live_mode!==false||!id.startsWith("ORDTST")))return reply(400)
   if(prod&&(body.live_mode!==true||id.startsWith("ORDTST")||!collector||String(body.user_id)!==collector))return reply(400)
   const res=await fetch("https://api.mercadopago.com/v1/orders/"+id,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(10000)})
   if(!res.ok){
     if(test&&res.status===404){console.info("[RENACLI TEST] Firma válida; orden de simulación no encontrada",id);return reply(200,{modo:"prueba",firma:"valida",orden:"no_encontrada"})}
     return reply(502)
   }
   const order=await res.json()
   if(order.id!==id||order.type!=="online"||order.currency!=="ARS"||order.country_code!=="ARG")return reply(400)
   const status=String(order.status||""),detail=String(order.status_detail||"")
   const amount=String(order.total_amount??""),paid=String(order.total_paid_amount??"")
   const exact=/^\d{1,10}(\.\d{1,2})?$/
   const accredited=status==="processed"&&detail==="accredited"&&exact.test(amount)&&exact.test(paid)&&Number(amount)>0&&Number(amount)===Number(paid)
   if(test){
     console.info("[RENACLI TEST] Orden verificada",id,status,detail,accredited?"acreditada":"no acreditada")
     return reply(200,{modo:"prueba",firma:"valida",estado:status,detalle:detail,acreditado:accredited,matriculas_modificadas:0})
   }
   if(String(order.user_id)!==collector)return reply(400)
   const ref=String(order.external_reference||"")
   if(!/^renacli:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref))return reply(200)
   if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.SUPABASE_SECRET_KEY)return reply(503)
   const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
   const {data:local,error:readError}=await db.from("renacli_ordenes_pago").select("orden_mp_id").eq("id",ref.slice(8)).maybeSingle()
   if(readError)return reply(500)
   if(!local)return reply(200)
   if(!local.orden_mp_id)return reply(503)
   if(local.orden_mp_id!==id)return reply(400)
   const mapped=accredited?"approved":detail==="partially_refunded"?"partially_refunded":status
   const {error}=await db.rpc("renacli_aplicar_pago",{p_orden:ref.slice(8),p_pago:id,p_importe:exact.test(amount)?Number(amount):null,p_estado:mapped})
   if(error){console.error("[RENACLI pagos] Error aplicando pago",error.code);return reply(500)}
   return reply(200)
 }catch{return reply(502)}
}
