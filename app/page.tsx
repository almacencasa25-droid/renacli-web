import { leerDisenoPublico } from "@/lib/diseno-publico"
import NovedadesPopup from "@/components/NovedadesPopup"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  QrCode,
  ShieldCheck,
  Thermometer,
  UserPlus,
  PauseCircle,
  UserX,
  RefreshCw,
  Smartphone,
  Search,
  Mail,
  Info,
  BookOpen,
  ArrowRight,
} from "lucide-react"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { ConveniosInstitucionales } from "@/components/convenios-institucionales"
import { Verificador } from "@/components/verificador"
import { FormularioContacto } from "@/components/formulario-contacto"
import { WhatsAppFlotante } from "@/components/whatsapp-flotante"

const INFORMACION = [
  {
    icono: ShieldCheck,
    titulo: "Consulta de matrícula RENACLI",
    texto:
      "Verifique si un técnico posee una matrícula RENACLI registrada y vigente.",
  },
  {
    icono: Thermometer,
    titulo: "Refrigeración y climatización",
    texto:
      "Matrículas de técnicos en refrigeración, aire acondicionado y climatización.",
  },
  {
    icono: QrCode,
    titulo: "Carnet con código QR",
    texto:
      "Cada carnet posee un código QR que abre directamente la ficha del matriculado.",
  },
]

const REGLAMENTO = [
  {
    icono: UserPlus,
    titulo: "¿Cómo obtener la matrícula RENACLI?",
    contenido: [
      "Ser mayor de edad y acreditar identidad con documentación válida.",
      "Presentar la documentación y los datos personales solicitados por RENACLI.",
      "Acreditar formación, conocimientos o experiencia vinculados con refrigeración, aire acondicionado y climatización, según la categoría solicitada.",
      "Aprobar la evaluación teórica y/o práctica establecida por RENACLI para comprobar conocimientos técnicos y buenas prácticas.",
      "Demostrar conocimientos básicos de seguridad eléctrica, manipulación responsable de refrigerantes, vacío, estanqueidad, detección de fugas e instalación segura.",
      "Aceptar el reglamento, las condiciones de uso de la matrícula y el código de conducta de RENACLI.",
      "Presentar una fotografía actual para la identificación del matriculado y la emisión de su carnet.",
      "Cumplir con los requisitos administrativos vigentes al momento de solicitar el alta.",
    ],
    nota:
      "La aprobación de la matrícula queda sujeta a la verificación de la documentación y al cumplimiento de los requisitos establecidos por RENACLI.",
  },
  {
    icono: PauseCircle,
    titulo: "¿Por qué puede suspenderse una matrícula?",
    contenido: [
      "Incumplimientos técnicos o administrativos que requieran revisión.",
      "Realización de trabajos con prácticas inseguras o que puedan poner en riesgo a personas, instalaciones o equipos.",
      "Reclamos graves o reiterados que requieran una evaluación por parte de RENACLI.",
      "Incumplimiento de normas de seguridad o de buenas prácticas profesionales.",
      "Uso indebido de la matrícula, del carnet o de los elementos identificatorios de RENACLI.",
      "Falta de actualización o regularización de documentación requerida.",
      "Incumplimiento de obligaciones previstas en el reglamento de RENACLI.",
    ],
    nota:
      "La suspensión es una medida temporal. El matriculado podrá presentar su descargo y, cuando corresponda, regularizar la situación para solicitar la rehabilitación de su matrícula.",
  },
  {
    icono: UserX,
    titulo: "¿Por qué puede darse de baja una matrícula?",
    contenido: [
      "Presentación de documentación falsa o adulterada para obtener o mantener la matrícula.",
      "Cesión, préstamo o utilización de la matrícula por una persona distinta de su titular.",
      "Uso deliberado de datos falsos o engañosos vinculados con la acreditación RENACLI.",
      "Reincidencia en incumplimientos graves luego de suspensiones o advertencias anteriores.",
      "Prácticas profesionales graves que generen un riesgo comprobado para personas o instalaciones.",
      "Continuar utilizando la matrícula o presentarse como habilitado mientras exista una suspensión vigente.",
      "Incumplimientos graves del reglamento que justifiquen la pérdida de la acreditación RENACLI.",
    ],
    nota:
      "Antes de una baja definitiva deberá existir una revisión del caso y la posibilidad de que el matriculado presente su descargo. Una denuncia o reclamo, por sí solo, no implica automáticamente la baja.",
  },
  {
    icono: RefreshCw,
    titulo: "Renovación y mantenimiento de la matrícula",
    contenido: [
      "La matrícula debe encontrarse dentro de su período de vigencia.",
      "El matriculado deberá solicitar la renovación antes o después del vencimiento, según las condiciones establecidas por RENACLI.",
      "Los datos de contacto y demás información relevante deberán mantenerse actualizados.",
      "RENACLI podrá solicitar actualización de documentación o conocimientos cuando resulte necesario.",
      "El técnico deberá continuar cumpliendo las buenas prácticas, normas de seguridad y condiciones del registro durante toda la vigencia de su matrícula.",
    ],
    nota:
      "Una matrícula vencida no se muestra como vigente hasta que la renovación sea aprobada y registrada.",
  },
]

async function consultarDocumento(formData: FormData) {
  "use server"
  const codigo = String(formData.get("codigo") || "").trim().toUpperCase()
  if (!/^RPDF-[A-F0-9]{16}$/.test(codigo)) redirect("/#autenticidad")
  redirect("/verificar-documento/" + encodeURIComponent(codigo))
}

export const dynamic = "force-dynamic"

export default async function Home() {
  const tema = await leerDisenoPublico()
  const institucional = tema === "institucional" || (tema === null && process.env.VERCEL_ENV === "preview")
  const garantias = (
    <section className="rnc-public-garantias mx-auto max-w-5xl px-4 pt-6 sm:px-6">
          <div className="flex flex-col gap-4 rounded-2xl border border-[#1b3a6b]/20 bg-[#1b3a6b] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-200">Exclusivo para matriculados vigentes</p>
              <h2 className="mt-1 text-xl font-bold">Certificados de garantía de instalación</h2>
              <p className="mt-1 text-sm text-blue-100">Emití garantías manuales o digitales de 12 meses, verificables por QR. Instalá el acceso directo en tu teléfono.</p>
            </div>
            <Link href="/garantias" className="shrink-0 rounded-xl bg-white px-5 py-3 text-center text-sm font-bold text-[#1b3a6b] hover:bg-blue-50">Ingresar al sector de garantías</Link>
          </div>
        </section>
  )
  const accesos = (
    <section className="rnc-public-accesos border-b border-border bg-background">
          <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
            <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Accesos rápidos
            </p>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <a
                href="#verificar"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <Search
                  className="size-5 text-primary"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />

                <span className="text-sm font-semibold text-foreground">
                  Verificar matrícula
                </span>
              </a>

              <a
                href="#credencial"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <Smartphone
                  className="size-5 text-primary"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />

                <span className="text-sm font-semibold text-foreground">
                  Credencial digital
                </span>
              </a>

              <Link
                href="/tramite"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <RefreshCw
                  className="size-5 text-primary"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />

                <span className="text-sm font-semibold text-foreground">
                  Consultar trámite
                </span>
              </Link>

              <a
                href="#contacto"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <Mail
                  className="size-5 text-primary"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />

                <span className="text-sm font-semibold text-foreground">
                  Contactar
                </span>
              </a>

              <a
                href="#informacion"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <Info
                  className="size-5 text-primary"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />

                <span className="text-sm font-semibold text-foreground">
                  Información
                </span>
              </a>
              <a
                href="#normativas"
                className="flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-center transition hover:border-primary/40 hover:bg-primary/5"
              >
                <BookOpen className="size-5 text-primary" aria-hidden="true" strokeWidth={1.75} />
                <span className="text-sm font-semibold text-foreground">Normativas técnicas</span>
              </a>
            </div>
          </div>
        </section>
  )
  return (
    <div className={`flex min-h-dvh flex-col bg-background${institucional ? " renacli-institucional" : ""}`}>

      <SiteHeader institucional={institucional} />
      <NovedadesPopup destino="web" />

      <main className="flex-1">
        {/* ENCABEZADO */}
        {institucional ? (
          <section className="rnc-portada" aria-labelledby="rnc-titulo">
            <div className="rnc-portada-media">
              <img src="/identidad/hero-tecnicos.webp" width={1400} height={933} fetchPriority="high" alt="Imagen ilustrativa de técnicos trabajando en una instalación de climatización" />
            </div>
            <div className="rnc-portada-inner">
              <div className="rnc-portada-copy">
                <div className="rnc-identidad-pais">
                  <img src="/identidad/bandera-argentina.png" width={58} height={36} alt="Bandera argentina" />
                  <span>Argentina</span>
                  <span className="rnc-identidad-separador" aria-hidden="true">·</span>
                  <span>Registro privado de técnicos</span>
                </div>
                <p className="rnc-portada-eyebrow">Consulta pública de matrículas</p>
                <h1 id="rnc-titulo">Verificación <span>de Matrícula</span></h1>
                <p className="rnc-portada-description">Verificá el estado de un técnico o, si trabajás en climatización y refrigeración, consultá cómo obtener tu matrícula RENACLI.</p>
                <div className="rnc-portada-actions">
                  <a href="#contacto" className="rnc-cta-main"><UserPlus size={21} aria-hidden="true"/> Solicitá tu matrícula <ArrowRight size={19} aria-hidden="true"/></a>
                  <a href="#verificar" className="rnc-cta-secondary"><Search size={21} aria-hidden="true"/> Verificar matrícula <ArrowRight size={19} aria-hidden="true"/></a>
                  <Link href="/tramite" className="rnc-cta-secondary">Consultar trámite <ArrowRight size={18} aria-hidden="true"/></Link>
                </div>
              </div>
            </div>
            <span className="rnc-portada-acento" aria-hidden="true" />
          </section>
        ) : (
        <section className="rnc-public-hero border-b border-border bg-secondary/40">
          <div className="rnc-hero-inner mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Consulta pública de matrículas
            </p>

            <h1 className="mt-2 text-3xl font-bold leading-tight text-foreground text-balance sm:text-4xl">
              Verificación de Matrícula
            </h1>

            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
              Verificá el estado de un técnico o consultá cómo obtener tu matrícula RENACLI.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href="#contacto" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 font-bold text-primary-foreground hover:opacity-90"><UserPlus size={20} aria-hidden="true"/> Solicitá tu matrícula <ArrowRight size={18} aria-hidden="true"/></a>
              <a href="#verificar" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-primary/30 bg-card px-5 py-3 font-bold text-primary hover:bg-primary/5"><Search size={20} aria-hidden="true"/> Verificar matrícula</a>
            </div>
          </div>
        </section>
        )}
        
        {/* Los accesos y las garantías mantienen sus enlaces y su contenido. */}
        {institucional ? <>{accesos}{garantias}</> : <>{garantias}{accesos}</>}

        {/* VERIFICADOR */}
        <section
          id="verificar"
          className="scroll-mt-24"
        >
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
            <Verificador />

            <section id="autenticidad" aria-labelledby="titulo-autenticidad" className="mt-6 scroll-mt-24 rounded-xl border border-amber-300 bg-amber-50 p-5 text-slate-900 sm:p-6">
              <h2 id="titulo-autenticidad" className="flex items-center gap-2 text-lg font-bold text-[#1b3a6b]">
                <ShieldCheck className="size-6 shrink-0" aria-hidden="true" />
                Autenticidad de documentos RENACLI
              </h2>
              <p className="mt-3 text-sm leading-relaxed"><strong>Una matrícula vigente no garantiza que un certificado, imagen o publicación sea auténtico.</strong> Los documentos PDF de acreditación emitidos por nuestro sistema llevan un código único RPDF y un QR de verificación.</p>
              <p className="mt-2 text-sm leading-relaxed">Comprobá que el QR abra www.renacli.com.ar y que los datos, fechas y código del documento coincidan con el registro. Un QR válido también puede copiarse a una imagen alterada. No aceptes documentos con discrepancias ni acreditaciones confeccionadas o modificadas sin autorización de RENACLI.</p>
              <form action={consultarDocumento} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="flex-1 text-sm font-semibold">Código único del documento
                  <input name="codigo" required pattern="[Rr][Pp][Dd][Ff]-[A-Fa-f0-9]{16}" maxLength={21} placeholder="RPDF-…" autoComplete="off" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm uppercase text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-[#1b3a6b] px-4 py-3 text-sm font-bold text-white hover:bg-[#254b85]">Verificar documento</button>
              </form>
              <p className="mt-3 text-sm">Si el documento no coincide o no posee código verificable, solicitá el PDF original y <a href="#contacto" className="font-bold text-[#1b3a6b] underline">informá la situación a RENACLI</a> mediante el motivo «Reclamo o inconveniente», incluyendo el número de matrícula y el enlace de la publicación, si existe.</p>
            </section>

            {/* CREDENCIAL DIGITAL */}
            <div
              id="credencial"
              className="mt-6 scroll-mt-24 rounded-xl border border-primary/20 bg-primary/5 p-5 sm:p-6"
            >
              <div className="flex flex-col items-center text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Smartphone
                    className="size-6"
                    aria-hidden="true"
                    strokeWidth={1.75}
                  />
                </span>

                <h2 className="mt-3 text-lg font-bold text-foreground">
                  Credencial Digital RENACLI
                </h2>

                <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
                  Si sos técnico matriculado, instalá la Credencial Digital
                  RENACLI en tu teléfono para acceder a tu identificación.
                </p>

                <a
                  href="https://renacli-credencial.vercel.app/instalar"
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3.5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 sm:w-auto"
                >
                  <Smartphone
                    className="size-5"
                    aria-hidden="true"
                  />
                  Instalar Credencial Digital
                </a>

                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Disponible para teléfonos Android y iPhone.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* INFORMACIÓN GENERAL */}
        <section className="rnc-public-info mx-auto max-w-5xl px-4 pb-4 sm:px-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {INFORMACION.map((item) => {
              const Icono = item.icono

              return (
                <div
                  key={item.titulo}
                  className="rounded-xl border border-border bg-card p-5"
                >
                  <Icono
                    className="size-5 text-primary"
                    aria-hidden="true"
                    strokeWidth={1.75}
                  />

                  <h2 className="mt-3 text-sm font-bold text-foreground">
                    {item.titulo}
                  </h2>

                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground text-pretty">
                    {item.texto}
                  </p>
                </div>
              )
            })}
          </div>

          <div className="mt-6 space-y-3">
            <p className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground text-pretty">
              Aviso: la información exhibida proviene del registro de RENACLI.
              Por razones de privacidad no se publican el DNI, el domicilio
              particular, el correo electrónico ni las observaciones
              administrativas del matriculado.
            </p>

            <p className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground text-pretty">
              RENACLI es un sistema privado de evaluación, acreditación y
              registro. Su matrícula no sustituye habilitaciones, licencias,
              matrículas o registros exigidos por autoridades competentes
              cuando correspondan.
            </p>
          </div>
        </section>

        <ConveniosInstitucionales />

        {/* FORMULARIO DE CONTACTO */}
        <FormularioContacto />

        {/* INFORMACIÓN DE MATRÍCULA */}
        <section
          id="informacion"
          className="mx-auto max-w-5xl scroll-mt-24 px-4 py-10 sm:px-6 sm:py-14"
        >
          <div className="mb-6">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Información para técnicos y público
            </p>

            <h2 className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">
              Información sobre la Matrícula RENACLI
            </h2>

            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Consulte los requisitos para obtener la matrícula y las
              condiciones relacionadas con su vigencia, suspensión, baja y
              renovación.
            </p>
          </div>

          <div className="space-y-3">
            {REGLAMENTO.map((item) => {
              const Icono = item.icono

              return (
                <details
                  key={item.titulo}
                  className="group overflow-hidden rounded-xl border border-border bg-card"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-semibold text-foreground transition-colors hover:bg-muted/50 sm:px-6">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icono
                        className="size-5"
                        aria-hidden="true"
                        strokeWidth={1.75}
                      />
                    </span>

                    <span className="flex-1">
                      {item.titulo}
                    </span>

                    <span
                      className="text-xl font-normal text-muted-foreground transition-transform group-open:rotate-45"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </summary>

                  <div className="border-t border-border px-5 py-5 sm:px-6">
                    <ul className="space-y-3">
                      {item.contenido.map((punto) => (
                        <li
                          key={punto}
                          className="flex gap-3 text-sm leading-relaxed text-muted-foreground sm:text-base"
                        >
                          <span
                            className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                            aria-hidden="true"
                          />

                          <span>
                            {punto}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-5 rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm leading-relaxed text-foreground">
                      <strong>
                        Importante:
                      </strong>{" "}
                      {item.nota}
                    </div>
                  </div>
                </details>
              )
            })}
          </div>

          <div className="mt-6">
            <Link
              href="/reglamento"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Ver Reglamento General RENACLI
            </Link>
          </div>
        </section>
        {/* REFERENCIAS NORMATIVAS */}
        <section id="normativas" aria-labelledby="titulo-normativas" className="mx-auto max-w-5xl scroll-mt-24 px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <BookOpen className="size-6" aria-hidden="true" />
              </span>
              <h2 id="titulo-normativas" className="text-xl font-bold text-foreground sm:text-2xl">
                Normativas técnicas y buenas prácticas profesionales
              </h2>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              RENACLI promueve la profesionalización de los técnicos en climatización y refrigeración, con criterios propios de evaluación y un enfoque orientado a la seguridad, la calidad y el cuidado ambiental. Las normas IRAM e ISO constituyen fuentes de referencia para el desarrollo y la actualización progresiva de nuestros criterios técnicos e institucionales.
            </p>
            <h3 className="mt-6 text-base font-bold text-foreground">Referencias técnicas del sector</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                {
                  codigo: "IRAM 62406:2019",
                  titulo: "Eficiencia energética de acondicionadores de aire",
                  texto: "Referencia para conocer el desempeño energético y el etiquetado de los equipos comprendidos en su alcance. Edición citada en normativa argentina.",
                  url: "https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-814-2013-221800/actualizacion",
                  fuente: "Consultar normativa argentina",
                },
                {
                  codigo: "IRAM 2092-2-40",
                  titulo: "Seguridad de equipos eléctricos",
                  texto: "Referencia de seguridad de producto para bombas de calor, acondicionadores de aire y deshumidificadores, citada en la reglamentación argentina.",
                  url: "https://www.argentina.gob.ar/normativa/410052_res16-2_pdf/archivo#page=8",
                  fuente: "Consultar referencia reglamentaria",
                },
                {
                  codigo: "ISO 5149-2 y 5149-3:2026",
                  titulo: "Seguridad de sistemas de refrigeración",
                  texto: "Referencias relativas al diseño, construcción, ensayos, documentación y condiciones de los lugares de instalación de los sistemas comprendidos.",
                  url: "https://www.iso.org/standard/86071.html",
                  fuente: "Consultar ISO 5149-2",
                  extraUrl: "https://www.iso.org/standard/86072.html",
                  extraFuente: "Consultar ISO 5149-3",
                },
                {
                  codigo: "ISO 817:2024",
                  titulo: "Identificación y clasificación de refrigerantes",
                  texto: "Referencia para identificar refrigerantes y conocer su clasificación de seguridad según toxicidad e inflamabilidad.",
                  url: "https://www.iso.org/standard/83452.html",
                  fuente: "Consultar norma ISO",
                },
              ].map((norma) => (
                <article key={norma.codigo} className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-bold text-primary">{norma.codigo}</p>
                  <h4 className="mt-1 font-semibold text-foreground">{norma.titulo}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{norma.texto}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                    <a href={norma.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary underline underline-offset-4">{norma.fuente}</a>
                    {norma.extraUrl && <a href={norma.extraUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary underline underline-offset-4">{norma.extraFuente}</a>}
                  </div>
                </article>
              ))}
            </div>
            <h3 className="mt-6 text-base font-bold text-foreground">Referencias para el desarrollo institucional</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <article className="rounded-xl border border-border bg-background p-4">
                <p className="text-xs font-bold text-primary">ISO 9001:2026</p>
                <h4 className="mt-1 font-semibold text-foreground">Gestión de la calidad</h4>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Referencia para estudiar la mejora de procesos, documentación, atención de consultas y seguimiento de la calidad institucional.</p>
                <a href="https://www.iso.org/9001-2026" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary underline underline-offset-4">Consultar ISO</a>
              </article>
              <article className="rounded-xl border border-border bg-background p-4">
                <p className="text-xs font-bold text-primary">ISO/IEC 17024:2026</p>
                <h4 className="mt-1 font-semibold text-foreground">Evaluación de competencias de personas</h4>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Referencia para estudiar los requisitos de los organismos que certifican personas y orientar el desarrollo de procesos imparciales y consistentes.</p>
                <a href="https://www.iso.org/standard/17024" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary underline underline-offset-4">Consultar ISO</a>
              </article>
            </div>
            <div className="mt-6 rounded-lg border border-border bg-muted/50 p-4 text-sm leading-relaxed text-muted-foreground">
              <p><strong className="text-foreground">Alcance de las referencias:</strong> esta selección es informativa y no constituye una declaración de conformidad, certificación, acreditación ni aval de IRAM o ISO. La matrícula RENACLI es una acreditación privada y no sustituye habilitaciones exigidas por las autoridades competentes. Para cada trabajo deben considerarse la edición vigente, el alcance de la norma, las instrucciones del fabricante y las exigencias legales aplicables.</p>
              <p className="mt-3">Consultá las ediciones de las normas nacionales en el <a href="https://www.iram.org.ar/busqueda-avanzada-de-normas-iram/" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">buscador oficial de IRAM</a>. Referencias públicas revisadas: 16/12/2026.</p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
      <WhatsAppFlotante />
    </div>
  )
}
