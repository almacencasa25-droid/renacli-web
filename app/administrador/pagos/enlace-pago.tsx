"use client"

import { useRef, useState } from "react"

type CopyKind = "link" | "message"

export default function EnlacePago({ enlace, matricula, importe, titular, concepto = "Pago de matriculación" }: { enlace: string; matricula?: string; importe?: string; titular?: string; concepto?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState<{ kind: CopyKind; result: "copied" | "manual" } | null>(null)
  const mensaje = [
    "*RENACLI | " + concepto + "*",
    "",
    "Registro Nacional de Climatización y Refrigeración",
    "",
    "Hola, te compartimos el enlace para abonar el trámite de RENACLI.",
    "",
    ...(titular ? ["*Titular:* " + titular] : []),
    "*Matrícula:* " + (matricula || ""),
    "*Importe a abonar:* " + (importe || ""),
    "",
    "*Realizá tu pago de forma segura a través de Mercado Pago:*",
    enlace,
    "",
    "Gracias por formar parte de RENACLI.",
    "www.renacli.com.ar",
  ].join("\n")

  async function copiar(kind: CopyKind) {
    const value = kind === "message" ? mensaje : enlace
    const field = kind === "message" ? preview.current : input.current
    try {
      await navigator.clipboard.writeText(value)
      setStatus({ kind, result: "copied" })
    } catch {
      field?.focus()
      field?.select()
      try {
        if (field && document.execCommand("copy")) {
          setStatus({ kind, result: "copied" })
          return
        }
      } catch {}
      setStatus({ kind, result: "manual" })
    }
  }

  const copied = (kind: CopyKind) => status?.kind === kind && status.result === "copied"
  const style = (kind: CopyKind) => "inline-flex items-center gap-2 rounded-lg px-4 py-2 font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 " + (copied(kind) ? "bg-emerald-700 hover:bg-emerald-800" : kind === "message" ? "bg-teal-700 hover:bg-teal-800" : "bg-blue-900 hover:bg-blue-800")

  return (
    <div className="space-y-3">
      <label className="block text-sm font-semibold">
        Enlace para enviar al solicitante
        <input ref={input} readOnly value={enlace} className="mt-1 w-full rounded border bg-slate-100 p-2 font-normal" />
      </label>
      {matricula && importe && <label className="block text-sm font-semibold">
        Mensaje listo para WhatsApp
        <textarea ref={preview} readOnly value={mensaje} rows={10} className="mt-1 w-full rounded border bg-slate-100 p-3 font-normal leading-relaxed" />
      </label>}
      <div className="flex flex-wrap items-center gap-3">
        {matricula && importe && <button type="button" onClick={() => copiar("message")} className={style("message")}>
          {copied("message") ? "Mensaje copiado" : "Copiar mensaje de pago"}
        </button>}
        <button type="button" onClick={() => copiar("link")} className={style("link")}>
          {copied("link") ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <a href={enlace} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 underline">Abrir enlace</a>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-slate-600">{status?.result === "copied" ? "Listo para pegar en WhatsApp o correo." : status?.result === "manual" ? "Texto seleccionado. Presioná Ctrl+C o elegí Copiar." : ""}</p>
    </div>
  )
}
