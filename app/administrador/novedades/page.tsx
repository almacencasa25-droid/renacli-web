import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {createHash} from "node:crypto"
import {iguales,db} from "@/lib/garantias"
import EditorNovedades from "./EditorNovedades"
export const dynamic="force-dynamic"
async function autorizado(){
 const pw=process.env.RENACLI_ADMIN_PASSWORD,t=(await cookies()).get("renacli_admin_session")?.value
 if(!pw||!t||!iguales(t,createHash("sha256").update(pw).digest("hex")))redirect("/administrador")
}
const ruta="/administrador/novedades"
async function enviarMensaje(form:FormData){
 "use server"
 await autorizado()
 const alcance=String(form.get("alcance")||"")
 const titulo=String(form.get("titulo")||"").trim(),mensaje=String(form.get("mensaje")||"").trim()
 if(!["individual","todos"].includes(alcance)||!titulo||titulo.length>140||!mensaje||mensaje.length>1500||form.get("confirmar")!=="on")redirect(ruta+"?resultado=datos#mensajes")
 const d=db()
 let destinatario:{matriculado_id:number|null;matricula:string|null}={matriculado_id:null,matricula:null}
 if(alcance==="individual"){
  const matricula=String(form.get("matricula")||"").trim().toUpperCase()
  const id=Number(form.get("id"))
  if(!/^RNC-\d{6}$/.test(matricula)||!Number.isSafeInteger(id)||id<1)redirect(ruta+"?resultado=datos#mensajes")
  const {data,error}=await d.from("matriculados").select("id,numero_matricula").eq("id",id).eq("numero_matricula",matricula).maybeSingle()
  if(error||!data)redirect(ruta+"?resultado=datos#mensajes")
  destinatario={matriculado_id:data.id,matricula:data.numero_matricula}
 }else if(form.get("confirmar_todos")!=="TODOS")redirect(ruta+"?resultado=datos#mensajes")
 const {error}=await d.from("renacli_mensajes_privados").insert({...destinatario,alcance,titulo,mensaje})
 redirect(ruta+"?resultado="+(error?"error":"enviado")+"#mensajes")
}
async function retirarMensaje(form:FormData){
 "use server"
 await autorizado()
 const id=String(form.get("id")||"")
 if(!/^[0-9a-f-]{36}$/i.test(id))redirect(ruta+"?resultado=datos#mensajes")
 const {error}=await db().from("renacli_mensajes_privados").update({activo:false}).eq("id",id)
 redirect(ruta+"?resultado="+(error?"error":"retirado")+"#mensajes")
}
const campo="w-full rounded-lg border border-slate-300 bg-slate-100 p-3 text-slate-900"
const boton="rounded-lg bg-blue-900 px-4 py-3 font-bold text-white"
export default async function Page({searchParams}:{searchParams:Promise<{matricula?:string;resultado?:string}>}){
 await autorizado()
 const q=await searchParams
 const matricula=String(q.matricula||"").trim().toUpperCase()
 const d=db()
 const busqueda=/^RNC-\d{6}$/.test(matricula)?await d.from("matriculados").select("id,numero_matricula,apellido_nombre").eq("numero_matricula",matricula).maybeSingle():null
 const historial=await d.from("renacli_mensajes_privados").select("id,matricula,alcance,titulo,mensaje,creado_en,activo").order("creado_en",{ascending:false}).limit(100)
 const avisos:Record<string,string>={enviado:"Mensaje registrado para el destinatario seleccionado. Se mostrará al consultar la credencial; no implica lectura.",retirado:"Mensaje retirado.",datos:"Revisá el destinatario y la confirmación.",error:"No se pudo guardar el mensaje."}
 return <main className="min-h-screen bg-slate-100 p-4 sm:p-8"><div className="mx-auto max-w-5xl space-y-5"><a href="/administrador" className="text-sm font-semibold text-blue-800 underline">Volver a Administración</a><header className="rounded-xl bg-[#1b3a6b] p-6 text-white"><h1 className="text-2xl font-bold">Mensajes y novedades</h1><p className="mt-2 text-sm">Administrá los mensajes privados y los avisos generales.</p></header>
 <section id="mensajes" className="space-y-4 rounded-xl border bg-white p-5"><h2 className="text-xl font-bold">Mensajes a matriculados</h2>
 {q.resultado&&avisos[q.resultado]&&<p role="status" className="rounded-lg bg-slate-100 p-3">{avisos[q.resultado]}</p>}
 <form action={ruta+"#mensajes"} method="get" className="flex flex-wrap items-end gap-2"><label className="flex-1 font-semibold">Buscar matrícula<input name="matricula" placeholder="RNC-000000" defaultValue={matricula} required className={campo}/></label><button className={boton}>Buscar</button></form>
 {matricula&&!busqueda?.data&&<p role="status">{busqueda?.error?"No se pudo consultar.":"No se encontró una matrícula exacta."}</p>}
 {busqueda?.data&&<form action={enviarMensaje} className="space-y-3 rounded-lg border border-blue-300 bg-blue-50 p-4"><h3 className="font-bold">{busqueda.data.numero_matricula} · {busqueda.data.apellido_nombre}</h3><input type="hidden" name="alcance" value="individual"/><input type="hidden" name="id" value={busqueda.data.id}/><input type="hidden" name="matricula" value={busqueda.data.numero_matricula}/><label className="block">Título<input name="titulo" required maxLength={140} className={campo}/></label><label className="block">Mensaje<textarea name="mensaje" required maxLength={1500} rows={5} className={campo}/></label><label className="block"><input type="checkbox" name="confirmar" required/> Confirmo el envío solo a esta matrícula.</label><button className={boton}>Enviar mensaje individual</button></form>}
 <details className="rounded-lg border p-4"><summary className="cursor-pointer font-bold">Enviar a todos los matriculados</summary><form action={enviarMensaje} className="mt-3 space-y-3"><input type="hidden" name="alcance" value="todos"/><label className="block">Título<input name="titulo" required maxLength={140} className={campo}/></label><label className="block">Mensaje<textarea name="mensaje" required maxLength={1500} rows={5} className={campo}/></label><label className="block">Escribí TODOS para confirmar<input name="confirmar_todos" required pattern="TODOS" className={campo}/></label><label className="block"><input type="checkbox" name="confirmar" required/> Confirmo el envío general.</label><button className="rounded-lg bg-red-800 px-4 py-3 font-bold text-white">Enviar a todos</button></form></details>
 <h3 className="font-bold">Historial de mensajes</h3>{historial.error?<p>No se pudo cargar el historial.</p>:!(historial.data||[]).length?<p>No hay mensajes.</p>:(historial.data||[]).map(m=><article key={m.id} className="space-y-2 rounded-lg border p-3"><p className="font-bold">{m.alcance==="todos"?"Todos":m.matricula} · {m.titulo}</p><p className="whitespace-pre-wrap">{m.mensaje}</p><p className="text-sm text-slate-600">{new Date(m.creado_en).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})} · {m.activo?"Publicado":"Retirado"}</p>{m.activo&&<form action={retirarMensaje}><input type="hidden" name="id" value={m.id}/><button className="rounded border px-3 py-2 text-red-800">Retirar mensaje</button></form>}</article>)}
 </section><h2 className="text-xl font-bold">Publicidad y novedades generales</h2><EditorNovedades/></div></main>
}
