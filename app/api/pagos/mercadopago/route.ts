import { NextRequest, NextResponse } from "next/server"
import { createHmac, timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply=(status:number)=>NextResponse.json({ok:status===200},{status})
export async function POST(req:NextRequest){
 const key=process.env.MP_WEBHOOK_SECRET, token=process.env.MP_ACCESS_TOKEN, collector=process.env.MP_COLLECTOR_ID
 if(process.env.RENACLI_PAGOS_ENABLED!=="true"||!key||!token||!collector||!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.SUPABASE_SECRET_KEY)return reply(503)
 const id=req.nextUrl.searchParams.get("data.id")||"", requestId=req.headers.get("x-request-id")||""
 const parts=Object.fromEntries((req.headers.get("x-signature")||"").split(",").map(x=>x.trim().split("=")))
 if(!/^\d+$/.test(id)||!requestId||!/^\d+$/.test(parts.ts||"")||!(/^[a-f0-9]{64}$/i.test(parts.v1||"")))return reply(401)
 const expected=createHmac("sha256",key).update("id:"+id+";request-id:"+requestId+";ts:"+parts.ts+";").digest()
 if(!timingSafeEqual(expected,Buffer.from(parts.v1,"hex")))return reply(401)
 try{
   const body=await req.json()
   if(body.type!=="payment")return reply(200)
   if(String(body.data?.id)!==id)return reply(400)
   const res=await fetch("https://api.mercadopago.com/v1/payments/"+id,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(10000)})
   if(!res.ok)return reply(502)
   const payment=await res.json()
   if(String(payment.id)!==id||String(payment.collector_id)!==collector||payment.currency_id!=="ARS"||payment.live_mode!==true)return reply(200)
   const ref=String(payment.external_reference||"")
   if(!/^renacli:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref))return reply(200)
   if(typeof payment.transaction_amount!=="number"||!Number.isFinite(payment.transaction_amount)||typeof payment.status!=="string")return reply(502)
   const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
   const {error}=await db.rpc("renacli_aplicar_pago",{p_orden:ref.slice(8),p_pago:id,p_importe:payment.transaction_amount,p_estado:payment.status})
   if(error){console.error("[RENACLI pagos] Error aplicando pago",error.code);return reply(500)}
   return reply(200)
 }catch{ return reply(502) }
}
