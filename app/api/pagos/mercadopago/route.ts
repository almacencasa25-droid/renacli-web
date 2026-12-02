import { NextRequest, NextResponse } from "next/server"
import { createHmac, timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(status:number,extra:Record<string,unknown>={})=>NextResponse.json({ok:status===200,...extra},{status})
const isTest=()=>process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="integracion-pagos-renacli"
export async function GET(){
 if(!isTest())return reply(405)
 return reply(200,{modo:"prueba",receptor:"activo",version:"orders-diagnostico-2",matriculas_modificadas:0})
}
export async function POST(req:NextRequest){
 const key=process.env.MP_WEBHOOK_SECRET,token=process.env.MP_ACCESS_TOKEN
 const test=isTest()
 const prod=process.env.VERCEL_ENV==="production"&&process.env.RENACLI_PAGOS_ENABLED==="true"
 const reject=(status:number,reason:string)=>{
   console.warn("[RENACLI WEBHOOK] Rechazo",status,reason)
   return reply(status,test?{modo:"prueba",motivo:reason}:{})
 }
 console.info("[RENACLI WEBHOOK] POST recibido",test?"preview":prod?"production":"disabled")
 if(!key||!token||(!test&&!prod))return reject(503,"configuracion_incompleta")
 const queryId=req.nextUrl.searchParams.get("data.id")||""
 const requestId=req.headers.get("x-request-id")||""
 const parts=Object.fromEntries((req.headers.get("x-signature")||"").split(",").map(x=>x.trim().split("=").map(v=>v.trim())))
 if(!requestId||!/^\d+$/.test(parts.ts||"")||!(/^[a-f0-9]{64}$/i.test(parts.v1||"")))return reject(401,"encabezados_firma_incompletos")
 let body:any
 try{body=await req.json()}catch{return reject(400,"json_invalido")}
 const bodyId=String(body?.data?.id||"")
 // In preview only, permit the simulator to send the signed ID in the body.
 const rawId=queryId||bodyId
 const id=rawId.toUpperCase()
 if(!/^ORD[A-Z0-9]{20,45}$/.test(id))return reject(400,"identificador_orden_invalido")
 if(body?.type!=="order"||bodyId.toUpperCase()!==id)return reject(400,"evento_o_identificador_no_coincide")
 const candidates=Array.from(new Set([rawId.toLowerCase(),rawId]))
 const signature=Buffer.from(parts.v1,"hex")
 const valid=candidates.some(candidate=>{
   const manifest="id:"+candidate+";request-id:"+requestId+";ts:"+parts.ts+";"
   const expected=createHmac("sha256",key).update(manifest).digest()
   return timingSafeEqual(expected,signature)
 })
 if(!valid)return reject(401,"firma_no_coincide")
 console.info("[RENACLI WEBHOOK] Firma valida",test?"preview":"production")
 if(test&&(body.live_mode===true||!id.startsWith("ORDTST")))return reject(400,"orden_no_es_de_prueba")
 if(prod&&(body.live_mode!==true||id.startsWith("ORDTST")))return reject(400,"orden_no_es_de_produccion")
 try{
   const res=await fetch("https://api.mercadopago.com/v1/orders/"+id,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(8000)})
   if(!res.ok){
     console.warn("[RENACLI WEBHOOK] Consulta Orders",res.status)
     if(test)return reply(200,{modo:"prueba",firma:"valida",recepcion:"confirmada",orden:"no_verificada",estado_api:res.status,acreditado:false,matriculas_modificadas:0})
     return reject(502,"consulta_orders_fallida")
   }
   const order=await res.json()
   if(order.id!==id||order.type!=="online"||order.currency!=="ARS"||order.country_code!=="ARG")return reject(400,"datos_orden_no_coinciden")
   const status=String(order.status||""),detail=String(order.status_detail||"")
   const amount=String(order.total_amount??""),paid=String(order.total_paid_amount??"")
   const exact=/^\d{1,10}(\.\d{1,2})?$/
   const accredited=status==="processed"&&detail==="accredited"&&exact.test(amount)&&exact.test(paid)&&Number(amount)>0&&Number(amount)===Number(paid)
   if(test){
     console.info("[RENACLI WEBHOOK] Orden de prueba verificada",id,status,detail,accredited?"acreditada":"no acreditada")
     return reply(200,{modo:"prueba",firma:"valida",recepcion:"confirmada",estado:status,detalle:detail,acreditado:accredited,matriculas_modificadas:0})
   }
   const ref=String(order.external_reference||"")
   if(!/^renacli_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref))return reply(200)
   if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.SUPABASE_SECRET_KEY)return reply(503)
   const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
   const {data:local,error:readError}=await db.from("renacli_ordenes_pago").select("orden_mp_id,vendedor_mp_id").eq("id",ref.slice(8)).maybeSingle()
   if(readError)return reply(500)
   if(!local)return reply(200)
   if(!local.orden_mp_id)return reply(503)
   if(local.orden_mp_id!==id||!local.vendedor_mp_id||String(order.user_id)!==local.vendedor_mp_id||String(body.user_id)!==local.vendedor_mp_id)return reject(400,"orden_o_vendedor_no_coincide")
   const mapped=accredited?"approved":detail==="partially_refunded"?"partially_refunded":status
   const {data:resultado,error}=await db.rpc("renacli_aplicar_pago",{p_orden:ref.slice(8),p_pago:id,p_importe:exact.test(amount)?Number(amount):null,p_estado:mapped})
   if(error){console.error("[RENACLI pagos] Error aplicando pago",error.code);return reply(500)}
   console.info("[RENACLI PAGOS] Resultado",id,resultado)
   return reply(200)
 }catch{if(test){console.warn("[RENACLI WEBHOOK] Consulta de prueba interrumpida");return reply(200,{modo:"prueba",firma:"valida",recepcion:"confirmada",orden:"no_verificada",acreditado:false,matriculas_modificadas:0})}return reject(502,"consulta_o_procesamiento_fallido")}
}
