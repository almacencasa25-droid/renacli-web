"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

type BotonPdfCarnetProps = {
  matriculadoId: number
  numeroMatricula: string
  codigoPdfVigente?: string | null
}

export function BotonPdfCarnet({
  matriculadoId,
  numeroMatricula,
  codigoPdfVigente = null,
}: BotonPdfCarnetProps) {
  const router = useRouter()

  const [generando, setGenerando] =
    useState(false)

  const [pdfUrl, setPdfUrl] =
    useState<string | null>(null)

  const [error, setError] =
    useState("")
  const [descargando,setDescargando]=useState(false)
  const [formato,setFormato]=useState<"jpg"|"png">("jpg")
  const [codigoGenerado,setCodigoGenerado]=useState<string|null>(null)
  async function descargarImagen(cara:"frente"|"dorso"){
    setDescargando(true)
    setError("")
    try{
      const r=await fetch(`/api/carnet-pdf/${matriculadoId}/vigente?formato=${formato}&cara=${cara}`,{cache:"no-store"})
      if(!r.ok){const datos=await r.json().catch(()=>null);throw new Error(datos?.error||"No se pudo descargar la imagen.")}
      const url=URL.createObjectURL(await r.blob())
      const a=document.createElement("a")
      a.href=url
      a.download=`Credencial-RENACLI-${numeroMatricula}-${cara}.${formato}`
      document.body.appendChild(a);a.click();a.remove()
      window.setTimeout(()=>URL.revokeObjectURL(url),10000)
    }catch(e){setError(e instanceof Error?e.message:"No se pudo descargar la imagen.")}
    finally{setDescargando(false)}
  }

  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl)
      }
    }
  }, [pdfUrl])

  async function generarPdf() {
    if (codigoPdfVigente) {
      const confirmar = window.confirm(
        "Ya existe un PDF vigente para este técnico.\n\n" +
          "Si genera uno nuevo, el PDF vigente actual será anulado.\n\n" +
          "¿Desea generar un nuevo PDF?",
      )

      if (!confirmar) {
        return
      }
    }

    setGenerando(true)
    setError("")

    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl)
      setPdfUrl(null)
    }

    try {
      const respuesta = await fetch(
        `/api/carnet-pdf/${matriculadoId}?imagenes=1`,
        {
          method: "GET",
          cache: "no-store",
        },
      )

      if (!respuesta.ok) {
        let mensaje =
          "No se pudo generar el PDF de la credencial."

        try {
          const datos =
            await respuesta.json()

          if (datos?.error) {
            mensaje = datos.error
          }
        } catch {
          // Se mantiene el mensaje general.
        }

        throw new Error(mensaje)
      }

      const blob = await respuesta.blob()

      const url =
        URL.createObjectURL(blob)

      setPdfUrl(url)
      setCodigoGenerado(respuesta.headers.get("X-RENACLI-Document-Code"))
      if(respuesta.headers.get("X-RENACLI-Images")!=="listas")setError("El PDF se generó, pero no se guardaron todas las imágenes de impresión.")
      router.refresh()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo generar el PDF.",
      )
    } finally {
      setGenerando(false)
    }
  }

  const nombreArchivo =
    `Credencial-RENACLI-${numeroMatricula}.pdf`

  return (
    <div className="flex flex-wrap items-center justify-start gap-2">
      {codigoPdfVigente ? (
        <a
          href={`/api/carnet-pdf/${matriculadoId}/vigente`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg border border-blue-950 bg-white px-4 py-2 text-sm font-bold text-blue-950 transition hover:bg-blue-50"
        >
          Ver / descargar PDF vigente
        </a>
      ) : null}

      <button
        type="button"
        onClick={generarPdf}
        disabled={generando}
        className="rounded-lg bg-blue-950 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {generando
          ? "Generando PDF e imágenes..."
          : "Generar PDF + imágenes PVC"}
      </button>

      {pdfUrl ? (
        <a
          href={pdfUrl}
          download={nombreArchivo}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
        >
          Descargar PDF frente y dorso
        </a>
      ) : null}

      {(codigoPdfVigente||codigoGenerado)&&(
        <div className="basis-full flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 p-3">
          <span className="text-sm font-bold text-blue-950">Impresión PVC · 300 DPI</span>
          <select aria-label="Formato de imagen" value={formato} onChange={e=>setFormato(e.target.value==="png"?"png":"jpg")} className="rounded border border-slate-300 bg-white px-2 py-2 text-sm">
            <option value="jpg">JPG</option>
            <option value="png">PNG</option>
          </select>
          <button type="button" disabled={generando||descargando} onClick={()=>descargarImagen("frente")} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Descargar frente {formato.toUpperCase()}</button>
          <button type="button" disabled={generando||descargando} onClick={()=>descargarImagen("dorso")} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Descargar dorso {formato.toUpperCase()}</button>
          <p className="basis-full text-xs text-slate-600">1011 × 638 px · CR80 · Sin reducción. Si las imágenes son de una emisión anterior a la corrección de tipografía, generá PDF + imágenes PVC nuevamente una sola vez.</p>
        </div>
      )}
      {error ? (
        <p className="basis-full text-right text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  )
}
