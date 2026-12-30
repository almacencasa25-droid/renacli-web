"use client"

import { useRef, useState } from "react"

type CopyKind = "link" | "message"
type Comercial={procedencia_tramite?:string|null;arancel_snapshot?:number|string|null;descuento_snapshot?:number|string|null;beneficio_snapshot?:string|null;promocion_snapshot?:string|null;solicitud_vence_en?:string|null;desvinculacion_vence_en?:string|null}
const pesos=(n:unknown)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(Number(n))

export default function EnlacePago({ enlace, matricula, importe, titular, concepto = "Pago de matriculación", transferencia = false, comercial, prueba }: { enlace: string; matricula?: string; importe?: string; titular?: string; concepto?: string; transferencia?: boolean; comercial?: Comercial; prueba?:{abrir:()=>void} }) {
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState<{ kind: CopyKind; result: "copied" | "manual" } | null>(null)
  const mensaje = [
    ...(prueba?["[PRUEBA — NO PAGAR]",""]:[]),
    "*RENACLI | " + concepto + "*",
    "",
    "Registro Nacional de Climatización y Refrigeración",
    "",
    transferencia ? "Te compartimos tu solicitud de transferencia directa para abonar el trámite de RENACLI." : "Te compartimos el enlace para abonar el trámite de RENACLI.",
    "",
    ...(titular ? ["*Titular:* " + titular] : []),
    "*Matrícula:* " + (matricula || ""),
    ...(transferencia&&comercial?.procedencia_tramite==="enfriar"?["*Gestión del trámite:* A través de ENFRI.AR"]:[]),
    ...(transferencia&&comercial?.arancel_snapshot!=null?["*Arancel original:* "+pesos(comercial.arancel_snapshot),"*"+(comercial.promocion_snapshot||(comercial.beneficio_snapshot==="enfriar"?"Beneficio ENFRI.AR":comercial.beneficio_snapshot==="especial"?"Bonificación especial":"Descuento aplicado"))+":* "+Number(comercial.descuento_snapshot||0)+"% · "+pesos(Number(comercial.arancel_snapshot)*Number(comercial.descuento_snapshot||0)/100)]:[]),
    "*Importe a abonar:* " + (importe || ""),
    ...(comercial?.solicitud_vence_en?["*Válido hasta:* "+new Date(comercial.solicitud_vence_en).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})]:[]),
    ...(comercial?.desvinculacion_vence_en?["*IMPORTANTE: plazo máximo de 3 horas desde la generación de esta solicitud para abonar e informar el pago.* Vencido el plazo sin registro de pago, se deshabilitará el acceso y se desvinculará tu teléfono. Si ya abonaste, envíanos el comprobante y no vuelvas a pagar."]:[]),
    ...(transferencia&&comercial?.procedencia_tramite==="enfriar"?["El beneficio ENFRI.AR solo aplica a primeras matriculaciones y no es acumulable con promociones de RENACLI."]:[]),
    "",
    transferencia ? "*Ingresá al enlace para consultar los datos de la cuenta, realizar la transferencia desde tu banco o billetera y avisarnos cuando hayas abonado:*" : "*Realizá tu pago de forma segura a través de Mercado Pago:*",
    enlace,
    "",
    ...(transferencia ? ["Una vez efectuada la transferencia, compartí el comprobante con Administración por WhatsApp. Si ya abonaste, no vuelvas a pagar.", "La acreditación se confirmará una vez verificado el ingreso en nuestra cuenta.", ""] : ["Compartí el comprobante con Administración por WhatsApp. Si ya abonaste, no vuelvas a pagar.", ""]),
    "Gracias por formar parte de RENACLI.",
    prueba?"RENACLI · demostración":"www.renacli.com.ar",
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

  const compartir = matricula && importe && !prueba ? <a href={"https://wa.me/?text="+encodeURIComponent(mensaje)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg bg-green-700 px-4 py-2 font-bold text-white hover:bg-green-800">Compartir por WhatsApp</a> : null
  const contenido = (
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
        {!transferencia && compartir}
        {matricula && importe && <button type="button" onClick={() => copiar("message")} className={style("message")}>
          {copied("message") ? "Mensaje copiado" : "Copiar mensaje de pago"}
        </button>}
        <button type="button" onClick={() => copiar("link")} className={style("link")}>
          {copied("link") ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <a href={prueba?"#":enlace} onClick={prueba?e=>{e.preventDefault();prueba.abrir()}:undefined} target={prueba?undefined:"_blank"} rel="noreferrer" className="font-semibold text-blue-800 underline">Abrir enlace</a>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-slate-600">{status?.result === "copied" ? "Listo para pegar en WhatsApp o correo." : status?.result === "manual" ? "Texto seleccionado. Presioná Ctrl+C o elegí Copiar." : ""}</p>
    </div>
  )
  return transferencia ? (
    <div className="space-y-3">
      {compartir}
      <details className="rounded-lg border border-slate-300 bg-slate-50 p-3">
        <summary className="cursor-pointer font-semibold text-slate-800">Ver o copiar enlace y mensaje de pago</summary>
        <div className="mt-3 space-y-3">{contenido}</div>
      </details>
    </div>
  ) : contenido
}
