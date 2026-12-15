import Link from "next/link"
import { CalificacionTecnico } from "@/components/calificacion-tecnico"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { obtenerMatriculado } from "@/lib/matriculados"
import { obtenerReputacion } from "@/lib/reputacion-tecnico"

export const dynamic = "force-dynamic"
export const metadata = { title: "Valoración del técnico | RENACLI", robots: { index: false, follow: false } }

export default async function ValoracionTecnicoPage({params}: {params: Promise<{matricula:string}>}) {
  const {matricula: valor}=await params
  const numero=valor.trim().toUpperCase()
  const tecnico=/^RNC-\d{6}$/.test(numero)?await obtenerMatriculado(numero):null
  const reputacion=tecnico?.estado==="vigente"?await obtenerReputacion(tecnico.matricula):undefined
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-foreground">Valorá a este técnico</h1>
        {tecnico?(
          <>
            <div className="mt-4 rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center gap-4">
                {tecnico.autoriza_publicacion&&tecnico.foto_url&&<img src={tecnico.foto_url} alt="Foto del técnico" className="h-20 w-16 rounded-lg border border-border object-cover"/>}
                <div>
                  {tecnico.autoriza_publicacion&&<p className="text-lg font-bold">{tecnico.apellido} {tecnico.nombre}</p>}
                  <p className="font-semibold text-primary">Matrícula: {tecnico.matricula}</p>
                </div>
              </div>
            </div>
            {tecnico.estado==="vigente"?<CalificacionTecnico matricula={tecnico.matricula} reputacionInicial={reputacion}/>:<p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">La valoración no está habilitada para esta matrícula.</p>}
            <Link href={"/matriculado/"+encodeURIComponent(tecnico.matricula)} className="mt-5 inline-block text-sm font-semibold text-primary underline">Consultar la matrícula</Link>
          </>
        ):<p className="mt-5 rounded-lg border border-border p-5">No se encontró una matrícula válida para valorar.</p>}
        <p className="mt-5"><Link href="/" className="text-sm font-semibold text-primary underline">Volver a RENACLI</Link></p>
      </main>
      <SiteFooter />
    </div>
  )
}
