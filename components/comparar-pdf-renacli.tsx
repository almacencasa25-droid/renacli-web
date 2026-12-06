"use client"

import { useState } from "react"

type Resultado = "coincide" | "diferente" | "no_disponible"
export function CompararPdfRenacli({ comprobarAction }: { comprobarAction: (huella: string) => Promise<Resultado> }) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [mensaje, setMensaje] = useState("")
  const [coincide, setCoincide] = useState(false)
  async function comparar() {
    if (!archivo || ocupado) return
    setOcupado(true)
    setMensaje("")
    setCoincide(false)
    try {
      if (archivo.size === 0 || archivo.size > 10 * 1024 * 1024) {
        setMensaje("Seleccioná un PDF de hasta 10 MB.")
        return
      }
      if (await archivo.slice(0, 5).text() !== "%PDF-") {
        setMensaje("El archivo no tiene formato PDF.")
        return
      }
      const bytes = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer())
      const huella = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("")
      const r = await comprobarAction(huella)
      setCoincide(r === "coincide")
      setMensaje(r === "coincide" ? "El archivo coincide byte por byte con el PDF original registrado. Esto no confirma por sí solo la vigencia actual." : r === "diferente" ? "El archivo no coincide con el PDF original. Puede haber sido editado, reexportado o alterado. No lo aceptes sin consultar a RENACLI." : "No fue posible recuperar el original para comparar. La integridad no está verificada.")
    } catch {
      setMensaje("No se pudo realizar la comparación. Intentá nuevamente desde el sitio oficial HTTPS.")
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="mt-6 space-y-3 rounded-xl border border-blue-200 bg-white p-4 text-slate-900">
      <h3 className="font-bold text-[#173b65]">Comprobar integridad del PDF</h3>
      <p className="text-sm leading-relaxed">Seleccioná el PDF que recibiste. Se compara su huella SHA-256 con el original de RENACLI. El archivo permanece en tu dispositivo: únicamente se envía su huella digital. No sirve para comparar fotografías ni capturas.</p>
      <label className="block text-sm font-semibold">Archivo PDF recibido
        <input disabled={ocupado} type="file" accept=".pdf,application/pdf" className="mt-2 block w-full rounded-lg border border-slate-300 bg-slate-100 p-2 text-sm" onChange={e => {setArchivo(e.target.files?.[0] ?? null);setMensaje("");setCoincide(false)}} />
      </label>
      <button type="button" disabled={!archivo || ocupado} onClick={comparar} className="rounded-lg bg-[#173b65] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{ocupado ? "Comparando…" : "Comparar con el original"}</button>
      {mensaje && <p role="status" className={coincide ? "rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-900" : "rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-950"}>{mensaje}</p>}
    </section>
  )
}
