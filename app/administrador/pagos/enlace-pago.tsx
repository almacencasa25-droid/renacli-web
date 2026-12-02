"use client"

import { useRef, useState } from "react"

export default function EnlacePago({ enlace }: { enlace: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle")

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace)
      setStatus("copied")
    } catch {
      input.current?.focus()
      input.current?.select()
      try {
        if (document.execCommand("copy")) {
          setStatus("copied")
          return
        }
      } catch {}
      setStatus("manual")
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold">
        Enlace para enviar al solicitante
        <input ref={input} readOnly value={enlace} className="mt-1 w-full rounded border bg-slate-100 p-2 font-normal" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copiar} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${status === "copied" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-blue-900 hover:bg-blue-800"}`}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {status === "copied" ? <path d="m5 12 4 4L19 6" /> : <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>}
          </svg>
          {status === "copied" ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <a href={enlace} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 underline">Abrir enlace</a>
        <span role="status" aria-live="polite" className="text-sm text-slate-600">{status === "copied" ? "Listo para pegar en WhatsApp o correo." : status === "manual" ? "Enlace seleccionado. Presioná Ctrl+C o elegí Copiar." : ""}</span>
      </div>
    </div>
  )
}
