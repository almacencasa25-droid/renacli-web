import { notFound, redirect } from "next/navigation"
import { createClient } from "@supabase/supabase-js"
import { Star } from "lucide-react"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { crearUrlFirmadaFoto } from "@/lib/fotos"

type PageProps = {
  params: Promise<{ codigo: string }>
}

export const dynamic = "force-dynamic"
export const metadata = { title: "Verificación de credencial | RENACLI", robots: { index: false, follow: false }, referrer: "no-referrer" as const }

type EstadoPublico =
  | "no_verificada"
  | "provisoria"
  | "vigente"
  | "vencida"
  | "suspendida"
  | "baja"

type CredencialQr = {
  numero_matricula: string | null
  apellido_nombre: string | null
  localidad: string | null
  provincia: string | null
  especialidad: string | null
  telefono: string | null
  foto_url: string | null
  fecha_emision: string | null
  fecha_vencimiento: string | null
  estado_matriculado: string | null
  estado_historial: string | null
  fecha_liberacion: string | null
  acreditacion_actual: boolean | null
  autoriza_publicacion: boolean | null
}

type ReputacionQr = {
  totalCalificaciones: number
  promedioEstrellas: number | null
  porcentajeValoracion: number | null
  mostrarPublicamente: boolean
  estrellasManuales: number | null
}

async function obtenerReputacionQr(
  supabase: ReturnType<typeof obtenerSupabaseAdmin>,
  numeroMatricula: string | null
): Promise<ReputacionQr | null> {
  if (!numeroMatricula) return null

  const { data: matriculado, error: errorMatriculado } =
    await supabase
      .from("matriculados")
      .select("id, estrellas_manuales")
      .eq("numero_matricula", numeroMatricula)
      .maybeSingle()

  if (errorMatriculado || !matriculado) {
    console.error(
      "Error obteniendo matriculado para reputación QR:",
      errorMatriculado
    )
    return null
  }

  const { data: reputacion, error: errorReputacion } =
    await supabase
      .from("reputacion_matriculados")
      .select(
        "total_calificaciones, promedio_estrellas, porcentaje_valoracion, mostrar_publicamente"
      )
      .eq("matriculado_id", matriculado.id)
      .maybeSingle()

  if (errorReputacion) {
    console.error(
      "Error obteniendo reputación para verificación QR:",
      errorReputacion
    )
  }

  return {
    totalCalificaciones: Number(
      reputacion?.total_calificaciones ?? 0
    ),
    promedioEstrellas:
      reputacion?.promedio_estrellas == null
        ? null
        : Number(reputacion.promedio_estrellas),
    porcentajeValoracion:
      reputacion?.porcentaje_valoracion == null
        ? null
        : Number(reputacion.porcentaje_valoracion),
    mostrarPublicamente:
      reputacion?.mostrar_publicamente === true,
    estrellasManuales:
      matriculado.estrellas_manuales == null
        ? null
        : Number(matriculado.estrellas_manuales),
  }
}

function fechaHoyArgentina() {
  return new Intl.DateTimeFormat(
    "sv-SE",
    {
      timeZone:
        "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).format(new Date())
}

function calcularEstado(
  estado: string | null,
  fechaVencimiento: string | null,
  acreditacionActual: boolean
): EstadoPublico {
  if (!acreditacionActual) return "baja"
  const valor = (estado ?? "").trim().toLowerCase()
  if (valor === "provisoria") return "provisoria"
  if (["baja", "liberada", "liberado", "dada de baja"].includes(valor)) return "baja"
  if (["suspendida", "suspendido"].includes(valor)) return "suspendida"
  if (["vencida", "vencido"].includes(valor)) return "vencida"
  if (valor !== "vigente" || !fechaVencimiento || !/^\d{4}-\d{2}-\d{2}$/.test(fechaVencimiento)) return "no_verificada"
  const fecha = new Date(fechaVencimiento + "T00:00:00Z")
  if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0,10) !== fechaVencimiento) return "no_verificada"
  return fechaVencimiento < fechaHoyArgentina() ? "vencida" : "vigente"
}

function textoEstado(
  estado: EstadoPublico
) {
  switch (estado) {
    case "provisoria":
      return "MATRÍCULA NO VÁLIDA"
    case "vigente":
      return "MATRÍCULA VIGENTE"

    case "no_verificada":
      return "VIGENCIA NO VERIFICADA"

    case "vencida":
      return "MATRÍCULA VENCIDA"

    case "suspendida":
      return "MATRÍCULA SUSPENDIDA"

    case "baja":
      return "MATRÍCULA DADA DE BAJA"
  }
}

function descripcionEstado(
  estado: EstadoPublico
) {
  switch (estado) {
    case "provisoria":
      return "Registro provisorio. Acreditación pendiente."
    case "vigente":
      return "La matrícula se encuentra registrada y vigente dentro del sistema RENACLI."

    case "no_verificada":
      return "No se pudo comprobar la vigencia de esta matrícula. No la aceptes como vigente y consultá a RENACLI."

    case "vencida":
      return "La matrícula se encuentra vencida y pendiente de renovación."

    case "suspendida":
      return "La matrícula se encuentra suspendida por administración del registro."

    case "baja":
      return "Esta acreditación fue dada de baja o reemplazada y ya no se encuentra vigente."
  }
}

function estiloEstado(
  estado: EstadoPublico
) {
  switch (estado) {
    case "provisoria":
      return {contenedor:"border-red-200 bg-red-50 text-red-800",punto:"bg-red-600",texto:"SIN VALIDEZ · ACREDITACIÓN PENDIENTE"}
    case "vigente":
      return {
        contenedor:
          "border-emerald-200 bg-emerald-50 text-emerald-800",
        punto: "bg-emerald-500",
        texto: "VIGENTE",
      }

    case "vencida":
      return {
        contenedor:
          "border-red-200 bg-red-50 text-red-800",
        punto: "bg-red-500",
        texto: "VENCIDA",
      }

    case "suspendida":
      return {
        contenedor:
          "border-amber-200 bg-amber-50 text-amber-800",
        punto: "bg-amber-500",
        texto: "SUSPENDIDA",
      }

    case "no_verificada":
      return {
        contenedor: "border-amber-200 bg-amber-50 text-amber-800",
        punto: "bg-amber-500",
        texto: "NO VERIFICADA",
      }

    case "baja":
      return {
        contenedor:
          "border-slate-300 bg-slate-100 text-slate-800",
        punto: "bg-slate-500",
        texto: "DADA DE BAJA",
      }
  }
}

function formatearFecha(
  fecha: string | null
) {
  if (!fecha) {
    return "No informada"
  }

  const [anio, mes, dia] =
    fecha.split("-")

  if (!anio || !mes || !dia) {
    return fecha
  }

  return `${dia}/${mes}/${anio}`
}

function obtenerSupabaseAdmin() {
  const url =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL

  const secretKey =
    process.env.SUPABASE_SECRET_KEY

  if (!url || !secretKey) {
    throw new Error(
      "Faltan las variables de entorno de Supabase."
    )
  }

  return createClient(
    url,
    secretKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  )
}

export default async function VerificarCodigoPage({
  params,
}: PageProps) {
  const { codigo } = await params

  const codigoLimpio =
    codigo.trim()

  if (!codigoLimpio) {
    notFound()
  }

  const supabase =
    obtenerSupabaseAdmin()

  // El código RPDF del QR frontal identifica una emisión concreta. Se usa
  // su código histórico, nunca una búsqueda por el número reutilizable.
  // Así los carnets ya impresos muestran al titular correcto y no se
  // confunden con una nueva asignación de la misma matrícula.
  let documentoImpreso: {
    codigo_documento: string
    numero_matricula: string
    codigo_qr: string | null
    activo: boolean
  } | null = null
  let codigoCredencial = codigoLimpio
  if (/^RPDF-[A-F0-9]{16}$/.test(codigoLimpio)) {
    const { data: documento, error: errorDocumento } = await supabase
      .from("documentos_pdf_renacli")
      .select("codigo_documento, numero_matricula, codigo_qr, activo")
      .eq("codigo_documento", codigoLimpio)
      .maybeSingle()

    // Los códigos de certificados u otros documentos no se convierten
    // en una acreditación por el solo hecho de usar el prefijo RPDF.
    if (errorDocumento || !documento?.codigo_qr ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documento.codigo_qr)) {
      redirect("/verificar-documento/" + encodeURIComponent(codigoLimpio))
    }

    documentoImpreso = documento
    codigoCredencial = documento.codigo_qr
  }

  const {
    data,
    error,
  } = await supabase.rpc(
    "verificar_credencial_qr",
    {
      p_codigo: codigoCredencial,
    }
  )

  if (
    error ||
    !data ||
    data.length === 0
  ) {
    if (documentoImpreso) {
      redirect("/verificar-documento/" + encodeURIComponent(documentoImpreso.codigo_documento))
    }
    notFound()
  }

  const credencial =
    data[0] as CredencialQr

  if (documentoImpreso && credencial.numero_matricula !== documentoImpreso.numero_matricula) {
    redirect("/verificar-documento/" + encodeURIComponent(documentoImpreso.codigo_documento))
  }

  const reputacion = await obtenerReputacionQr(
    supabase,
    credencial.numero_matricula
  )

  const valorEstrellas = reputacion?.mostrarPublicamente
    ? reputacion.promedioEstrellas
    : reputacion?.estrellasManuales

  const mostrarEstrellas =
    credencial.acreditacion_actual===true&&credencial.estado_matriculado==="vigente"&&valorEstrellas != null && valorEstrellas > 0

  const acreditacionActual =
    credencial.acreditacion_actual === true

  const autorizaPublicacion =
    credencial
      .autoriza_publicacion ===
    true

  const fotoUrlFirmada =
    autorizaPublicacion &&
    credencial.estado_matriculado !== "provisoria" &&
    credencial.foto_url
      ? await crearUrlFirmadaFoto(
          credencial.foto_url,
          300
        )
      : null

  const estado =
    calcularEstado(
      credencial
        .estado_matriculado,
      credencial
        .fecha_vencimiento,
      acreditacionActual
    )

  const visualEstado =
    estiloEstado(estado)

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border bg-secondary/40">
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Verificación RENACLI
            </p>

            <h1 className="mt-2 text-3xl font-bold text-foreground">
              {documentoImpreso ? "Ficha del matriculado" : "Verificación de credencial"}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {documentoImpreso
                ? "Consulta del estado actual de la matrícula asociada a esta credencial RENACLI."
                : "Esta página fue abierta mediante el código único de verificación de una acreditación RENACLI."}
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="border-b border-border p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Estado de la matrícula
              </p>

              <div
                className={`mt-3 inline-flex items-center gap-3 rounded-full border px-4 py-2 ${visualEstado.contenedor}`}
              >
                <span
                  className={`h-3 w-3 rounded-full ${visualEstado.punto}`}
                  aria-hidden="true"
                />

                <span className="text-base font-extrabold tracking-wide">
                  {
                    visualEstado.texto
                  }
                </span>
              </div>

              <h2 className="mt-4 text-2xl font-bold text-foreground">
                {
                  textoEstado(
                    estado
                  )
                }
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {
                  descripcionEstado(
                    estado
                  )
                }
              </p>
            </div>

            <div className="p-6 sm:p-8">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Matrícula
                  </p>

                  <p className="mt-1 text-xl font-bold text-foreground">
                    {
                      credencial
                        .numero_matricula ||
                      "No informada"
                    }
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Vencimiento
                  </p>

                  <p className="mt-1 text-sm text-foreground">
                    {
                      formatearFecha(
                        credencial
                          .fecha_vencimiento
                      )
                    }
                  </p>
                </div>
              </div>

              {mostrarEstrellas ? (
                <div className="mt-6 border-t border-border pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Valoración del técnico
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`${valorEstrellas} de 5 estrellas`}
                    >
                      {[1, 2, 3, 4, 5].map(valor => (
                        <Star
                          key={valor}
                          className={`size-6 ${
                            valor <= Math.round(valorEstrellas)
                              ? reputacion?.mostrarPublicamente
                                ? "fill-amber-500 text-amber-600"
                                : "fill-yellow-400 text-yellow-400"
                              : "text-muted-foreground/35"
                          }`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      ))}
                    </div>

                    <span className="text-sm font-bold text-foreground">
                      {reputacion?.mostrarPublicamente
                        ? valorEstrellas.toFixed(2)
                        : valorEstrellas} / 5
                    </span>

                    {reputacion?.mostrarPublicamente ? (
                      <span className="text-sm font-semibold text-primary">
                        {reputacion.porcentajeValoracion}% positivo
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-2 text-xs text-muted-foreground">
                    {reputacion?.mostrarPublicamente
                      ? `Basado en ${reputacion.totalCalificaciones} calificaciones.`
                      : "Valoración asignada por RENACLI."}
                  </p>
                </div>
              ) : null}
            </div>

            {estado==="provisoria" ? (
              <div className="border-t border-red-200 bg-red-50 p-6 text-center sm:p-8"><div className="mx-auto flex min-h-[160px] w-full max-w-[280px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-red-600 bg-white p-4 text-red-800"><span aria-hidden="true" className="text-3xl font-bold">!</span><strong className="text-xl font-extrabold">SIN VALIDEZ</strong><span className="text-sm font-bold uppercase">Acreditación pendiente</span></div></div>
            ) : autorizaPublicacion ? (
              <div className="grid gap-6 border-t border-border p-6 sm:grid-cols-[180px_1fr] sm:p-8">
                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Foto del técnico
                  </p>

                  {
                    fotoUrlFirmada ? (
                      <img
                        src={
                          fotoUrlFirmada
                        }
                        alt={`Foto de ${
                          credencial
                            .apellido_nombre ||
                          "técnico matriculado"
                        }`}
                        className="h-[210px] w-[170px] rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-[210px] w-[170px] items-center justify-center rounded-xl border border-dashed border-border bg-muted/50 p-4 text-center text-sm text-muted-foreground">
                        Foto no disponible
                      </div>
                    )
                  }
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Apellido y nombre
                    </p>

                    <p className="mt-1 font-semibold text-foreground">
                      {
                        credencial
                          .apellido_nombre ||
                        "No informado"
                      }
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Especialidad
                    </p>

                    <p className="mt-1 text-sm text-foreground">
                      {
                        credencial
                          .especialidad ||
                        "No informada"
                      }
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Localidad / Provincia
                    </p>

                    <p className="mt-1 text-sm text-foreground">
                      {
                        [
                          credencial
                            .localidad,
                          credencial
                            .provincia,
                        ]
                          .filter(
                            Boolean
                          )
                          .join(", ") ||
                        "No informado"
                      }
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Fecha de emisión
                    </p>

                    <p className="mt-1 text-sm text-foreground">
                      {
                        formatearFecha(
                          credencial
                            .fecha_emision
                        )
                      }
                    </p>
                  </div>

                  {
                    credencial
                      .telefono ? (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Teléfono profesional
                        </p>

                        <p className="mt-1 text-sm text-foreground">
                          {
                            credencial
                              .telefono
                          }
                        </p>
                      </div>
                    ) : null
                  }
                </div>
              </div>
            ) : (
              <div className="border-t border-border bg-slate-50 px-6 py-6 sm:px-8">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="font-semibold text-slate-900">
                    Datos personales no publicados
                  </p>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    El titular no autorizó
                    la publicación pública
                    de sus datos
                    personales. RENACLI
                    mantiene disponible
                    únicamente la
                    información necesaria
                    para verificar el
                    número de matrícula,
                    su estado y su
                    vigencia.
                  </p>
                </div>
              </div>
            )}

            {!acreditacionActual ? (
              <div className="border-t border-border bg-muted/60 px-6 py-4 sm:px-8">
                <p className="text-sm font-semibold text-foreground">
                  Atención: este código
                  pertenece a una
                  acreditación anterior
                  que fue liberada o
                  reemplazada.
                </p>
              </div>
            ) : null}
          </div>

          {documentoImpreso && (
            <aside className={`mt-5 rounded-xl border p-4 text-sm ${documentoImpreso.activo ? "border-border bg-card text-foreground" : "border-red-200 bg-red-50 text-red-900"}`}>
              {!documentoImpreso.activo && (
                <p className="mb-2 font-bold">Esta emisión de la credencial ya no está activa. El estado de la matrícula no certifica la validez de esta credencial anterior.</p>
              )}
              <p>Esta consulta verifica la inscripción del matriculado. Para verificar la autenticidad y el estado de la credencial PDF, consultá su registro documental.</p>
              <a className="mt-3 inline-block font-semibold underline" href={`/verificar-documento/${encodeURIComponent(documentoImpreso.codigo_documento)}`}>Verificar documento de esta credencial</a>
            </aside>
          )}

          <aside className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <strong>Verificación antifraude:</strong> un QR auténtico puede copiarse a otra credencial. Compará matrícula, identidad y vigencia con esta página oficial. No aceptes discrepancias ni compartas claves de validación. <a className="font-semibold underline" href="/#contacto">Informar una irregularidad a RENACLI.</a>
          </aside>
          <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
            RENACLI es un sistema
            privado de evaluación,
            acreditación y registro.
            La matrícula RENACLI no
            sustituye habilitaciones,
            licencias, matrículas o
            registros exigidos por
            autoridades competentes
            cuando correspondan.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
