import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { createHash } from "node:crypto"
import { db,TABLE,fecha,estadoPublico,iguales } from "@/lib/garantias"
import { AnularGarantia } from "./Acciones"
export const dynamic="force-dynamic"
export const metadata={title:"Administración de garantías | RENACLI",robots:{index:false,follow:false}}
export default async function AdminGarantias({searchParams}:{searchParams:Promise<{q?:string,page?:string}>}){
 const pw=process.env.RENACLI_ADMIN_PASSWORD, token=(await cookies()).get("renacli_admin_session")?.value
 if(!pw||!token||!iguales(token,createHash("sha256").update(pw).digest("hex")))redirect("/administrador")
 const {q,page}=await searchParams
 const term=String(q||"").trim().slice(0,100)
 const n=Math.max(1,Math.min(1000,Number(page)||1))
 let query=db().from(TABLE).select("id,codigo,token,matricula,tecnico,modalidad,estado,datos,fecha_instalacion,vence,creado_en,motivo_anulacion,detalle_anulacion,anulado_en,anulado_por",{count:"exact"}).order("creado_en",{ascending:false})
 if(term){const clean=term.replace(/[%_,().*]/g," ").trim();if(clean)query=query.or("codigo.ilike.%"+clean+"%,matricula.ilike.%"+clean+"%,tecnico->>nombre.ilike.%"+clean+"%,datos->>cliente.ilike.%"+clean+"%")}
 const {data,error,count}=await query.range((n-1)*50,n*50-1)
 const rows=data||[]
 return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-8"><div className="mx-auto max-w-6xl space-y-5"><a href="/administrador" className="text-sm font-semibold text-blue-800 underline">Volver a Administración</a><div className="rounded-xl bg-[#1b3a6b] p-6 text-white"><p className="text-sm">RENACLI · Administración</p><h1 className="text-2xl font-bold">Garantías de instalación</h1></div>
 <form className="flex flex-wrap gap-2 rounded-xl border bg-white p-4"><input name="q" defaultValue={term} placeholder="Matrícula, certificado, técnico o cliente" className="min-w-60 flex-1 rounded-lg border bg-slate-50 p-3"/><button className="rounded-lg bg-blue-900 px-5 py-3 font-semibold text-white">Buscar</button><a className="rounded-lg border px-4 py-3" href="/administrador/garantias">Limpiar</a></form>
 {error?<p className="text-red-700">No se pudieron cargar las garantías.</p>:<><p className="text-sm text-slate-600">{count??rows.length} certificados registrados o emitidos.</p>{rows.length===0&&<p className="rounded-lg border bg-white p-5">No se encontraron certificados.</p>}{rows.map((r:any)=><article key={r.id} className="rounded-xl border bg-white p-4 space-y-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold">{r.codigo}</p><p className="text-sm">{r.tecnico?.nombre} · {r.matricula}</p><p className="text-sm text-slate-600">{r.modalidad} · {r.datos?.cliente||"Sin cliente digitalizado"} · Emisión {fecha(r.creado_en)}</p><p className="text-sm">Instalación: {fecha(r.fecha_instalacion)||"—"} · Vence: {fecha(r.vence)||"—"}</p></div><p className="font-semibold">{estadoPublico(r)}</p></div>{r.estado==="anulada"&&<div className="rounded-lg bg-slate-100 p-3 text-sm"><p>Motivo: {r.motivo_anulacion||"Anulación administrativa"}</p><p>Fecha: {fecha(r.anulado_en)||"—"} · {r.anulado_por==="tecnico"?"Técnico":"Administración"}</p>{r.detalle_anulacion&&<p className="whitespace-pre-wrap">{r.detalle_anulacion}</p>}</div>}<div className="flex flex-wrap gap-2"><a href={"/api/garantias?token="+r.token+"&pdf=original"} className="rounded-lg bg-blue-900 px-3 py-2 text-xs font-bold text-white">Descargar documento</a><a href={"/garantias/verificar/"+r.token} target="_blank" rel="noreferrer" className="rounded-lg border px-3 py-2 text-xs font-semibold">Ver QR</a>{r.estado!=="anulada"&&<AnularGarantia token={r.token}/>}</div></article>)}<div className="flex gap-3">{n>1&&<a className="underline" href={"?q="+encodeURIComponent(term)+"&page="+(n-1)}>Anterior</a>}{(count||0)>n*50&&<a className="underline" href={"?q="+encodeURIComponent(term)+"&page="+(n+1)}>Siguiente</a>}</div></>}</div></main>
}
