import { ArrowRight, BookOpen } from "lucide-react"

import { dbEconomia } from "@/app/administrador/economia"
import { TABLA_INSTITUCIONES, urlLogo, sitioValido, type Institucion } from "@/lib/instituciones"

type Publica = Pick<Institucion,"id"|"nombre"|"logo_ruta"|"sitio"|"descripcion"|"provincia"|"localidad">
export async function ConveniosInstitucionales() {
  let instituciones: Publica[] = []
  try {
    const {data,error}=await dbEconomia().from(TABLA_INSTITUCIONES).select("id,nombre,logo_ruta,sitio,descripcion,provincia,localidad").eq("publicada",true).eq("estado","vigente").order("nombre").abortSignal(AbortSignal.timeout(2500))
    if(!error) instituciones=(data||[]) as Publica[]
  } catch { /* No bloquear la página pública ni publicar datos no confirmados. */ }

  return (
    <section id="convenios" aria-labelledby="titulo-convenios" className="mx-auto w-full max-w-5xl scroll-mt-24 px-4 py-8 sm:px-6 sm:py-10">
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen className="size-6" aria-hidden="true" />
          </span>
          <h2 id="titulo-convenios" className="text-2xl font-bold text-foreground sm:text-3xl">Convenios y alianzas institucionales</h2>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          RENACLI promueve la colaboración con academias e instituciones de formación para fortalecer los conocimientos y las buenas prácticas de los técnicos en climatización y refrigeración.
        </p>

        <div className="mt-6 grid gap-4">
          {instituciones.map((institucion) => { const logo=urlLogo(institucion); const sitio=sitioValido(institucion.sitio); return (
            <article key={institucion.id} className="overflow-hidden rounded-2xl border border-border bg-background sm:grid sm:grid-cols-[minmax(0,35%)_1fr]">
              <div className="flex min-h-36 items-center justify-center border-b border-border bg-white p-6 sm:border-b-0 sm:border-r sm:p-8">
                {logo ? <img src={logo} alt={institucion.nombre} loading="lazy" className="max-h-36 h-auto w-full max-w-[280px] object-contain" /> : <BookOpen className="size-16 text-blue-800" aria-hidden="true" />}
              </div>
              <div className="p-5 sm:p-7">
                <p className="text-xs font-bold uppercase tracking-wide text-primary">Institución colaboradora</p>
                <h3 className="mt-2 text-xl font-bold text-foreground">{institucion.nombre}</h3>
                {[institucion.localidad,institucion.provincia].some(Boolean)&&<p className="mt-1 text-sm font-medium text-muted-foreground">{[institucion.localidad,institucion.provincia].filter(Boolean).join(", ")}</p>}
                {institucion.descripcion&&<p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">{institucion.descripcion}</p>}
                {sitio&&<a href={sitio} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
                  Visitar sitio web <ArrowRight className="size-4" aria-hidden="true" />
                </a>}
              </div>
            </article>
          )})}
        </div>

        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h3 className="font-bold text-foreground">¿Representás una academia o institución?</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Contactanos para conocer las posibilidades de colaboración con RENACLI.</p>
          </div>
          <a href="#contacto" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-primary px-4 py-3 text-sm font-bold text-primary transition-colors hover:bg-primary/10">
            Consultar por un convenio <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}
