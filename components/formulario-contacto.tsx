"use client"

import { useState } from "react"
import { Mail, Send, MessageCircle } from "lucide-react"
import { createClient } from "@supabase/supabase-js"

async function obtenerWhatsApp() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return ""
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.from("configuracion_publica").select("whatsapp").eq("id", 1).maybeSingle()
  if (error) return ""
  let n = String(data?.whatsapp || "").replace(/\D/g, "")
  if (n.startsWith("00")) n = n.slice(2)
  if (n.startsWith("0")) n = n.slice(1)
  if (n.length === 10) n = "549" + n
  return /^[1-9]\d{9,14}$/.test(n) ? n : ""
}

const motivos: Record<string, string> = { matricula: "Matrícula RENACLI", renovacion: "Renovación", documentacion: "Documentación", evaluacion: "Evaluación", reclamo: "Reclamo o inconveniente", instituciones: "Instituciones", otro: "Otro" }

const tiposMatricula: Record<string, string> = { sin_certificado: "Primera matrícula sin certificado ni matrícula anterior", con_certificado: "Primera matrícula con certificado de curso", matricula_vencida: "Primera matrícula RENACLI con matrícula anterior vencida" }

type EstadoEnvio =
  | "idle"
  | "enviando"
  | "ok"
  | "error"

export function FormularioContacto() {
  const [estado, setEstado] =
    useState<EstadoEnvio>("idle")
  const [motivoSeleccionado, setMotivoSeleccionado] = useState("")

  const [
    mensajeEstado,
    setMensajeEstado,
  ] = useState("")

  const [
    numeroTramite,
    setNumeroTramite,
  ] = useState("")

  const [whatsapp, setWhatsapp] = useState("")
  const [mensajeWhatsApp, setMensajeWhatsApp] = useState("")
  const [buscandoWhatsApp, setBuscandoWhatsApp] = useState(false)

  async function cargarWhatsApp() {
    setBuscandoWhatsApp(true)
    try { setWhatsapp(await obtenerWhatsApp()) }
    catch { setWhatsapp("") }
    finally { setBuscandoWhatsApp(false) }
  }

  async function enviarFormulario(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    if (estado === "enviando" || estado === "ok") return

    const formulario =
      event.currentTarget

    const datos =
      new FormData(formulario)

    const telefono = String(datos.get("telefono") || "").trim()
    const digitos = telefono.replace(/\D/g, "")
    if (!/^[+0-9().\s-]+$/.test(telefono) || digitos.length < 10 || digitos.length > 15 || /^(\d)\1+$/.test(digitos)) {
      setEstado("error")
      setMensajeEstado("Ingresá un número de celular con código de área (10 a 15 dígitos).")
      formulario.querySelector<HTMLInputElement>('input[name="telefono"]')?.focus()
      return
    }

    setEstado("enviando")
    setMensajeEstado("")
    setNumeroTramite("")

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 25000)

    try {
      const respuesta =
        await fetch(
          "/api/contacto",
          {
            method: "POST",
            body: datos,
            signal: controller.signal,
          },
        )

      const resultado =
        await respuesta.json()

      if (!respuesta.ok) {
        throw new Error(
          resultado?.error ||
            "No se pudo enviar la consulta.",
        )
      }

      if (!/^REN-\d{8}-\d{6}$/.test(String(resultado?.numeroTramite || ""))) {
        throw new Error("No se recibió un número de trámite válido. Consultá con RENACLI antes de reenviar.")
      }
      const valor = (campo: string) => String(datos.get(campo) || "").trim()
      setMensajeWhatsApp([
        "*NUEVA CONSULTA WEB | RENACLI*",
        "",
        "*N.º de trámite:* " + resultado.numeroTramite,
        "*Nombre y apellido:* " + valor("nombre"),
        "*Correo:* " + valor("email").toLowerCase(),
        "*Celular / WhatsApp:* " + valor("telefono"),
        "*Motivo:* " + (motivos[valor("motivo")] || valor("motivo")),
        ...(valor("tipo_matricula") && tiposMatricula[valor("tipo_matricula")] ? ["*Tipo de solicitud:* " + tiposMatricula[valor("tipo_matricula")]] : []),
        ...(valor("motivo") === "evaluacion" ? ["DNI de evaluación registrado en el trámite."] : []),
        "",
        "*Consulta:*",
        valor("mensaje"),
        "",
        "Consulta registrada desde www.renacli.com.ar"
      ].join("\n"))
      formulario.reset()
      setMotivoSeleccionado("")

      setEstado("ok")

      setNumeroTramite(
        resultado?.numeroTramite ||
          "",
      )

      setMensajeEstado(
        "Tu consulta quedó registrada. RENACLI podrá contactarte al celular informado. Si querés, también podés iniciar el chat por WhatsApp.",
      )
      void cargarWhatsApp()
    } catch (error) {
      setEstado("error")

      setMensajeEstado(
        controller.signal.aborted
          ? "El servidor tardó demasiado en responder. No vuelvas a enviar sin verificar si RENACLI recibió tu consulta."
          : error instanceof Error
          ? error.message
          : "No se pudo enviar la consulta.",
      )
    } finally {
      window.clearTimeout(timeout)
    }
  }

  return (
    <section
      id="contacto"
      className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14"
    >
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Mail
              className="size-5"
              aria-hidden="true"
              strokeWidth={1.75}
            />
          </span>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Contacto
            </p>

            <h2 className="mt-1 text-2xl font-bold text-foreground">
              Contacto con RENACLI
            </h2>

            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Completá el formulario para generar tu número de trámite. RENACLI podrá contactarte por WhatsApp usando el celular que registres.
            </p>
          </div>
        </div>

        <form
          onSubmit={enviarFormulario}
          className="mt-6 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">
                Nombre y apellido
              </span>

              <input
                type="text"
                name="nombre"
                required
                maxLength={120}
                autoComplete="name"
                className="w-full rounded-lg border border-input bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
                placeholder="Nombre y apellido"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">
                Correo electrónico
              </span>

              <input
                type="email"
                name="email"
                required
                maxLength={160}
                autoComplete="email"
                className="w-full rounded-lg border border-input bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
                placeholder="correo@ejemplo.com"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">
                Celular / WhatsApp (obligatorio)
              </span>

              <input
                type="tel"
                name="telefono"
                required
                minLength={10}
                maxLength={40}
                autoComplete="tel"
                className="w-full rounded-lg border border-input bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
                placeholder="Ej.: 11 2345-6789"
              />
              <span className="mt-1 block text-xs text-muted-foreground">Ingresá tu celular con código de área para que RENACLI pueda contactarte por WhatsApp.</span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">
                Motivo de la consulta
              </span>

              <select
                name="motivo"
                required
                value={motivoSeleccionado}
                onChange={(event) => setMotivoSeleccionado(event.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
              >
                <option
                  value=""
                  disabled
                >
                  Seleccioná una opción
                </option>

                <option value="matricula">
                  Primera matrícula RENACLI
                </option>

                <option value="renovacion">
                  Renovación de matrícula RENACLI
                </option>

                <option value="documentacion">
                  Documentación
                </option>

                <option value="evaluacion">
                  Evaluación
                </option>

                <option value="reclamo">
                  Reclamo o inconveniente
                </option>

                <option value="instituciones">
                  Instituciones
                </option>

                <option value="otro">
                  Otro
                </option>
              </select>
            </label>
          </div>

          {motivoSeleccionado === "matricula" && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">¿Cuál es tu situación?</span>
              <select name="tipo_matricula" required defaultValue="" className="w-full rounded-lg border border-input bg-slate-100 px-3 py-3 text-sm text-foreground">
                <option value="" disabled>Seleccioná una opción</option>
                {Object.entries(tiposMatricula).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
              </select>
            </label>
          )}

          {motivoSeleccionado === "evaluacion" && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">
                Número de DNI (obligatorio para la evaluación)
              </span>
              <input
                type="text"
                name="dni_evaluacion"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{7,9}"
                minLength={7}
                maxLength={9}
                required
                title="Ingresá el DNI sin puntos, de 7 a 9 números"
                placeholder="DNI sin puntos, por ejemplo 30123456"
                className="w-full rounded-lg border border-input bg-slate-100 px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
              />
              <span className="mt-1 block text-xs text-muted-foreground">Se utilizará para identificarte y habilitar tu evaluación. No se mostrará públicamente.</span>
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-foreground">
              Mensaje
            </span>

            <textarea
              name="mensaje"
              required
              minLength={5}
              maxLength={2000}
              rows={6}
              className="w-full resize-y rounded-lg border border-input bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
              placeholder="Escribí tu consulta..."
            />
          </label>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="submit"
              disabled={
                estado ===
                "enviando" || estado === "ok"
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Send
                className="size-4"
                aria-hidden="true"
              />

              {estado ===
              "enviando"
                ? "Enviando..."
                : estado === "ok" ? "Trámite registrado" : "Generar número de trámite"}
            </button>

            {mensajeEstado &&
            estado !== "ok" ? (
              <p className="text-sm text-red-700">
                {mensajeEstado}
              </p>
            ) : null}
          </div>

          {estado === "ok" ? (
            <div className="rounded-xl border border-green-200 bg-green-50 p-4">
              <p className="text-sm font-semibold text-green-800">
                {mensajeEstado}
              </p>

              {numeroTramite ? (
                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
                    Número de trámite
                  </p>

                  <p className="mt-1 break-all text-xl font-black text-green-950">
                    {numeroTramite}
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-green-800">
                    Guardalo. Lo vas a
                    necesitar para consultar
                    el estado del trámite y
                    continuar el seguimiento.
                  </p>
                  <div className="mt-4 space-y-3 rounded-lg border border-green-300 bg-white p-4">
                    <p className="font-bold text-green-950">Contacto opcional por WhatsApp</p>
                    <p className="text-sm text-green-900">Tu trámite ya está registrado. Si preferís iniciar vos la conversación, abrí WhatsApp y presioná Enviar.</p>
                    {whatsapp ? <a href={"https://wa.me/" + whatsapp + "?text=" + encodeURIComponent(mensajeWhatsApp)} target="_blank" rel="noopener noreferrer" className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-3 text-sm font-bold text-white hover:bg-green-800"><MessageCircle className="size-5" aria-hidden="true"/> Enviar consulta por WhatsApp</a> : buscandoWhatsApp ? <p role="status" className="text-sm">Cargando contacto oficial…</p> : <><p role="alert" className="text-sm text-amber-800">El trámite ya está guardado. No se pudo cargar el WhatsApp oficial. Podés reintentar sin generar otro trámite.</p><button type="button" onClick={()=>void cargarWhatsApp()} className="rounded-lg border px-4 py-2 text-sm font-bold">Reintentar WhatsApp</button></>}
                    <details className="text-sm"><summary className="cursor-pointer font-semibold text-green-900">Ver mensaje preparado</summary><textarea readOnly value={mensajeWhatsApp} rows={9} className="mt-2 w-full rounded border bg-slate-100 p-3 text-slate-900" aria-label="Mensaje para WhatsApp"/></details>
                  </div>
                  <a href={"/tramite?numero=" + encodeURIComponent(numeroTramite)} className="mt-3 inline-flex rounded-lg border border-green-800 px-4 py-3 text-sm font-bold text-green-900">Consultar estado del trámite</a>
                </div>
              ) : null}
            </div>
          ) : null}

          <p className="text-xs leading-relaxed text-muted-foreground">
            Los datos ingresados serán
            utilizados únicamente para
            gestionar y responder la consulta enviada a RENACLI. Al continuar por WhatsApp, compartirás los datos de contacto y el mensaje con el número oficial; el DNI de evaluación permanece en el registro.
          </p>
        </form>
      </div>
    </section>
  )
}
