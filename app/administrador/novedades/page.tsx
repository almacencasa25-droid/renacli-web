import {cookies} from "next/headers"
import {redirect} from "next/navigation"
import {createHash} from "node:crypto"
import {iguales} from "@/lib/garantias"
import EditorNovedades from "./EditorNovedades"
export const dynamic="force-dynamic"
export default async function Page(){
 const pw=process.env.RENACLI_ADMIN_PASSWORD,t=(await cookies()).get("renacli_admin_session")?.value
 if(!pw||!t||!iguales(t,createHash("sha256").update(pw).digest("hex")))redirect("/administrador")
 return <main className="min-h-screen bg-slate-100 p-4 sm:p-8"><div className="mx-auto max-w-5xl space-y-5"><a href="/administrador" className="text-sm font-semibold text-blue-800 underline">Volver a Administración</a><header className="rounded-xl bg-[#1b3a6b] p-6 text-white"><h1 className="text-2xl font-bold">Publicidad y novedades</h1><p className="mt-2 text-sm">Administrá los mensajes emergentes de la web y la credencial digital.</p></header><EditorNovedades/></div></main>
}
