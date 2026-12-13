"use client"

import { useRef, useState } from "react"

type Resultado = "coincide" | "diferente" | "no_disponible"
export function CompararPdfRenacli({ comprobarAction }: { comprobarAction: (huella: string) => Promise<Resultado> }) {
  const selector = useRef<HTMLInputElement>(null)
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
      setMensaje(r === "coincide" ? "Documento auténtico: coincide con una versión oficial de RENACLI. Consultá también la vigencia de la matrícula." : r === "diferente" ? "El archivo no coincide con una versión oficial. Puede haber sido modificado o guardado nuevamente. Consultá a RENACLI antes de aceptarlo." : "No se pudo verificar el documento. Intentá nuevamente.")
    } catch {
      setMensaje("No se pudo realizar la comparación. Intentá nuevamente desde el sitio oficial HTTPS.")
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="mt-5 space-y-3 rounded-xl border border-blue-200 bg-white p-4 text-slate-900" aria-label="Comprobación de autenticidad del PDF">
      <div className="flex items-start gap-3">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="mt-0.5 h-7 w-7 shrink-0 text-[#173b65]"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>
        <div className="min-w-0"><h3 className="font-bold leading-snug text-[#173b65]">Comprobar autenticidad del certificado</h3><p className="mt-1 text-xs text-slate-500">Verificación adicional y opcional</p></div>
      </div>
      <p className="text-sm leading-relaxed">Seleccioná el PDF que recibiste para comprobar si coincide con una versión oficial de RENACLI.</p>
      <input ref={selector} hidden disabled={ocupado} type="file" accept=".pdf,application/pdf" onChange={e=>{setArchivo(e.target.files?.[0]??null);setMensaje("");setCoincide(false);e.target.value=""}}/>
      <button type="button" disabled={ocupado} onClick={()=>selector.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-[#173b65] bg-slate-50 px-3 py-3 text-sm font-bold text-[#173b65] hover:bg-blue-50 disabled:opacity-50">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg>
        {archivo?"Cambiar archivo PDF":"Seleccionar archivo PDF"}
      </button>
      <p aria-live="polite" className="break-all text-center text-xs text-slate-600">{archivo?archivo.name:"Ningún archivo seleccionado"}</p>
      <button type="button" disabled={!archivo||ocupado} onClick={comparar} className="w-full rounded-lg bg-[#173b65] px-4 py-3 text-sm font-bold text-white hover:bg-[#102b4a] disabled:opacity-50">{ocupado?"Verificando…":"Comprobar autenticidad"}</button>
      {mensaje&&<p role="status" className={coincide?"rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-900":"rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-950"}>{mensaje}</p>}
      <p className="text-xs leading-relaxed text-slate-500">Tu archivo permanece en tu dispositivo. Solo se compara su huella digital. PDF de hasta 10 MB; no admite fotos ni capturas.</p>
    </section>
  )
}
