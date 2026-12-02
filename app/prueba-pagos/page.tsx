import { cookies } from "next/headers"
import { redirect,notFound } from "next/navigation"
import { randomUUID,createHmac,timingSafeEqual } from "node:crypto"
export const dynamic="force-dynamic"
export const metadata={title:"Prueba de pagos RENACLI",robots:{index:false,follow:false}}
const BASE="/prueba-pagos"
const COOKIE="renacli_prueba_pagos"
const origin="https://renacli-web-git-integracion-pagos-renacli-renacli.vercel.app"
function preview(){return process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="integracion-pagos-renacli"}
function secret(){return process.env.MP_TEST_PASSWORD||""}
function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
function mac(value:string){return createHmac("sha256",secret()).update(value).digest("hex")}
async function session(){
 if(!preview()||secret().length<16)return false
 const [exp,sig]=(await cookies()).get(COOKIE)?.value.split(".")||[]
 return !!exp&&!!sig&&Number(exp)>Date.now()&&equal(mac(exp),sig)
}
async function login(form:FormData){
 "use server"
 if(!preview()||secret().length<16||!equal(String(form.get("password")||""),secret()))redirect(BASE+"?error=clave")
 const exp=String(Date.now()+3600000)
 ;(await cookies()).set(COOKIE,exp+"."+mac(exp),{httpOnly:true,secure:true,sameSite:"strict",path:BASE,maxAge:3600})
 redirect(BASE)
}
async function crear(form:FormData){
 "use server"
 if(!await session()||!process.env.MP_ACCESS_TOKEN)redirect(BASE+"?error=clave")
 const id=String(form.get("nonce")||"")
 if(!/^[0-9a-f-]{36}$/.test(id))redirect(BASE+"?error=orden")
 let order:any
 try{
 const res=await fetch("https://api.mercadopago.com/v1/orders",{method:"POST",headers:{Authorization:"Bearer "+process.env.MP_ACCESS_TOKEN,"Content-Type":"application/json","X-Idempotency-Key":id},body:JSON.stringify({type:"online",processing_mode:"manual",total_amount:"1000.00",external_reference:"renacli_test_"+id,description:"RENACLI - Prueba sin matrícula real",capture_mode:"automatic_async",items:[{title:"RENACLI - Prueba",quantity:1,unit_price:"1000.00"}],config:{online:{success_url:origin+BASE,failure_url:origin+BASE,pending_url:origin+BASE,auto_return:"all"}}}),cache:"no-store",signal:AbortSignal.timeout(10000)})
 if(res.ok)order=await res.json();else {let code="";try{const e=await res.json();code=String(e.errors?.[0]?.code||e.code||e.error||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,100)}catch{} console.error("[RENACLI TEST] Crear order: HTTP",res.status,code)}
 }catch{}
 if(!order||typeof order.id!=="string"||!/^ORDTST[A-Z0-9]{20,40}$/.test(order.id)||order.external_reference!=="renacli_test_"+id||order.currency!=="ARS")redirect(BASE+"?error=orden")
 redirect(BASE+"?orden="+encodeURIComponent(order.id))
}
export default async function Page({searchParams}:{searchParams:Promise<{orden?:string,error?:string}>}){
 if(!preview())notFound()
 const params=await searchParams,logged=await session(),ready=secret().length>=16&&!!process.env.MP_ACCESS_TOKEN&&!!process.env.MP_WEBHOOK_SECRET
 const id=String(params.orden||"")
 let order:any=null,link=""
 if(logged&&/^ORDTST[A-Z0-9]{20,40}$/.test(id)){
 try{
 const res=await fetch("https://api.mercadopago.com/v1/orders/"+id,{headers:{Authorization:"Bearer "+process.env.MP_ACCESS_TOKEN},cache:"no-store",signal:AbortSignal.timeout(10000)})
 if(res.ok){const o=await res.json();if(o.id===id&&String(o.external_reference||"").startsWith("renacli_test_")&&o.currency==="ARS"&&o.country_code==="ARG"){order=o;const u=new URL(o.checkout_url);if(u.protocol==="https:"&&u.hostname==="www.mercadopago.com.ar"&&!u.username&&!u.password)link=u.href}}
 }catch{}
 }
 return <main className="min-h-screen bg-slate-100 p-6 text-slate-900"><div className="mx-auto max-w-xl space-y-5">
 <header className="rounded-xl bg-blue-950 p-6 text-white"><h1 className="text-2xl font-bold">RENACLI · Prueba de pagos</h1><p className="mt-2">Entorno aislado. No utiliza ni modifica matrículas reales.</p></header>
 {!ready?<p className="rounded-xl border bg-amber-50 p-4">Configuración pendiente. Se requieren las credenciales de prueba y MP_TEST_PASSWORD de al menos 16 caracteres.</p>:!logged?<form action={login} className="space-y-4 rounded-xl bg-white p-5"><label className="block font-semibold">Clave exclusiva de prueba<input name="password" type="password" required className="mt-2 block w-full rounded-lg border bg-slate-100 p-3"/></label><button className="rounded-lg bg-blue-900 px-4 py-3 text-white">Ingresar</button></form>:<>
 <form action={crear} className="space-y-3 rounded-xl bg-white p-5"><p>Orden ficticia de ARS 1.000,00. Usar exclusivamente las tarjetas de prueba de Mercado Pago, en una ventana de incógnito sin sesión de Mercado Pago.</p><input type="hidden" name="nonce" value={randomUUID()}/><button className="rounded-lg bg-blue-900 px-4 py-3 text-white">Crear orden de prueba</button></form>
 <form className="flex gap-2 rounded-xl bg-white p-4"><input name="orden" required defaultValue={id} placeholder="ID ORDTST..." className="min-w-0 flex-1 rounded-lg border p-2"/><button className="rounded-lg bg-slate-700 px-3 text-white">Consultar</button></form>
 {order&&<section className="space-y-3 rounded-xl border bg-white p-5"><p className="break-all font-mono text-sm">{order.id}</p><p>Estado consultado en Mercado Pago: <strong>{order.status} / {order.status_detail}</strong></p><p>Importe: {order.total_amount} ARS · Pagado: {order.total_paid_amount} ARS</p>{link&&order.status!=="processed"&&<a href={link} target="_blank" rel="noreferrer" className="block rounded-lg bg-emerald-700 p-3 text-center font-bold text-white">Abrir checkout de prueba</a>}<a className="text-blue-800 underline" href={BASE+"?orden="+encodeURIComponent(id)}>Actualizar estado</a><p className="text-sm text-slate-600">Este estado es una consulta directa a Orders; la recepción del webhook se verifica por separado en Mercado Pago y los registros de Vercel.</p></section>}
 {id&&!order&&<p>No se pudo verificar una orden de prueba propia.</p>}</>}
 {params.error&&<p className="rounded-lg border bg-white p-4 text-red-700">{params.error==="clave"?"Clave incorrecta o entorno sin configurar.":"No se pudo crear una orden de prueba válida. Revisar registros de Vercel."}</p>}
 </div></main>
}
