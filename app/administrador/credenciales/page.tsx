import { redirect } from "next/navigation"
import { adminCredenciales } from "@/lib/admin-credenciales"
import { PanelDisenoCredenciales } from "@/components/panel-diseno-credenciales"
export const dynamic="force-dynamic"
export default async function CredencialesAdmin(){
 if(!await adminCredenciales())redirect("/administrador")
 return <main className="min-h-screen bg-slate-100 p-4 text-slate-950 sm:p-8"><div className="mx-auto max-w-6xl"><a className="inline-block rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold" href="/administrador?seccion=configuracion">Volver a configuración</a><PanelDisenoCredenciales/></div></main>
}
