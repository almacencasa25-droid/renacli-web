import { ArrowRight, BookOpen } from "lucide-react"

const INSTITUCIONES = [
  {
    nombre: "ENFRI.AR Refrigeración",
    logo: "/identidad/enfriar-logo.jpg",
    logoAncho: 1227,
    logoAlto: 545,
    tipo: "Institución colaboradora",
    descripcion: "Formación y capacitación técnica en refrigeración, aire acondicionado y climatización. Su colaboración con RENACLI busca impulsar la profesionalización del sector y facilitar el acceso a la acreditación de técnicos.",
    sitio: "https://www.enfriar.com.ar/",
  },
]

export function ConveniosInstitucionales() {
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
          {INSTITUCIONES.map((institucion) => (
            <article key={institucion.nombre} className="overflow-hidden rounded-2xl border border-border bg-background sm:grid sm:grid-cols-[minmax(0,35%)_1fr]">
              <div className="flex min-h-36 items-center justify-center border-b border-border bg-white p-6 sm:border-b-0 sm:border-r sm:p-8">
                <img
                  src={institucion.logo}
                  alt={institucion.nombre}
                  width={institucion.logoAncho}
                  height={institucion.logoAlto}
                  loading="lazy"
                  className="h-auto w-full max-w-[280px] object-contain"
                />
              </div>
              <div className="p-5 sm:p-7">
                <p className="text-xs font-bold uppercase tracking-wide text-primary">{institucion.tipo}</p>
                <h3 className="mt-2 text-xl font-bold text-foreground">{institucion.nombre}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">{institucion.descripcion}</p>
                <a href={institucion.sitio} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
                  Visitar sitio web <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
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
