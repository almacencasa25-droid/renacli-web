"use client"

import { useActionState, useState } from "react"

type EstadoClave = {
  ok: boolean
  mensaje: string
}

type Props = {
  matriculadoId: number
  numeroMatricula: string
  estadoAcceso: "error" | "sin_clave" | "deshabilitada" | "vinculado" | "sin_vincular"
  soloInicial?: boolean
  action: (
    estadoAnterior: EstadoClave,
    formData: FormData
  ) => Promise<EstadoClave>
}

const estadoInicial: EstadoClave = {
  ok: false,
  mensaje: "",
}

function generarClaveSegura() {
  const caracteres =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"

  const valores = new Uint32Array(10)
  crypto.getRandomValues(valores)

  return Array.from(
    valores,
    (valor) => caracteres[valor % caracteres.length]
  ).join("")
}

export default function ClaveAppTecnico({
  matriculadoId,
  numeroMatricula,
  estadoAcceso,
  action,
  soloInicial = false,
}: Props) {
  const [clave, setClave] = useState("")
  const [copiado, setCopiado] = useState(false)
  const [guardada,setGuardada]=useState(false)
  const [yaGuardada,setYaGuardada]=useState(false)
  const [confirmar,setConfirmar]=useState(false)
  const [estado, formAction, pendiente] = useActionState(async (prev:EstadoClave,form:FormData)=>{
    const resultado=await action(prev,form)
    setGuardada(resultado.ok)
    if(resultado.ok){setYaGuardada(true);setConfirmar(false)}
    return resultado
  },estadoInicial)
  const estadoActual=yaGuardada?"sin_vincular":estadoAcceso
  const reemplazo=!["sin_clave","error"].includes(estadoActual)
  const noGenerar=soloInicial&&reemplazo
  const textoEstado={error:"No se pudo consultar el acceso",sin_clave:"Sin clave registrada",deshabilitada:"Acceso deshabilitado",vinculado:"Teléfono vinculado",sin_vincular:"Clave registrada · pendiente de vinculación"}[estadoActual]

  function nuevaClave() {
    if(noGenerar)return
    setGuardada(false)
    setConfirmar(false)
    setClave(generarClaveSegura())
    setCopiado(false)
  }

  async function copiarClave() {
    if (!clave || !guardada || pendiente) return

    try {
      await navigator.clipboard.writeText(clave)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 1800)
    } catch {
      setCopiado(false)
    }
  }

  async function copiarMensajeInicial(){
    if(!clave||!guardada||pendiente)return
    try{await navigator.clipboard.writeText(["*RENACLI | Activación de credencial digital*","","Tu matrícula: "+numeroMatricula,"Código de vinculación: "+clave,"","Instalá la aplicación desde:","https://renacli-credencial.vercel.app/instalar","","Ingresá tu matrícula y código de vinculación. Este código es personal; no lo compartas con terceros."].join("\n"));setCopiado(true);window.setTimeout(()=>setCopiado(false),1800)}catch{setCopiado(false)}
  }

  return (
    <div
      style={{
        margin: "0 0 22px",
        padding: "16px",
        border: "1px solid #bfdbfe",
        borderRadius: "12px",
        background: "#eff6ff",
      }}
    >
      <p
        style={{
          margin: 0,
          color: "#1e40af",
          fontSize: "12px",
          fontWeight: "bold",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
        }}
      >
        Acceso a la app del técnico
      </p>

      <p
        style={{
          margin: "6px 0 0",
          color: "#172033",
          fontWeight: "bold",
        }}
      >
        {soloInicial&&reemplazo ? "Clave inicial registrada" : reemplazo ? "Reemplazar clave" : "Generar clave inicial"}
      </p>

      <p
        style={{
          margin: "7px 0 14px",
          color: "#475569",
          fontSize: "13px",
          lineHeight: 1.45,
        }}
      >
        Matrícula: <strong>{numeroMatricula}</strong>. Al guardar una
        nueva clave se desvincula el teléfono anterior y el técnico podrá
        vincular un nuevo dispositivo.
      </p>

      <p role="status" style={{fontWeight:700,padding:"8px 10px",borderRadius:8,background:estadoActual==="vinculado"?"#dcfce7":"#fff7ed",color:estadoActual==="vinculado"?"#166534":"#9a3412"}}>{textoEstado}</p>
      <form action={formAction}>
        <input
          type="hidden"
          name="matriculado_id"
          value={matriculadoId}
        />

        <input
          type="hidden"
          name="clave"
          value={clave}
        />

        <div
          style={{
            display: "flex",
            gap: "8px",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <input
            value={clave}
            readOnly
            placeholder="Primero generá una clave"
            aria-label="Nueva clave de acceso"
            style={{
              flex: "1 1 210px",
              minWidth: 0,
              border: "1px solid #cbd5e1",
              borderRadius: "9px",
              padding: "10px 12px",
              background: "white",
              color: "#172033",
              fontSize: "15px",
              fontWeight: "bold",
              letterSpacing: "0.04em",
            }}
          />

          <button
            type="button"
            onClick={nuevaClave}
            disabled={pendiente || estadoAcceso==="error" || noGenerar}
            style={{
              border: "1px solid #2563eb",
              borderRadius: "9px",
              padding: "10px 13px",
              background: "white",
              color: "#1d4ed8",
              fontWeight: "bold",
              cursor: "pointer",
            }}
          >
            Generar nueva clave
          </button>

          <button
            type="button"
            onClick={copiarClave}
            disabled={!clave || !guardada || pendiente}
            style={{
              border: "1px solid #cbd5e1",
              borderRadius: "9px",
              padding: "10px 13px",
              background: "white",
              color: guardada ? "#334155" : "#94a3b8",
              fontWeight: "bold",
              cursor: guardada ? "pointer" : "not-allowed",
            }}
          >
            {copiado ? "Copiada" : "Copiar"}
          </button>
        </div>

        {soloInicial&&guardada&&<button type="button" onClick={copiarMensajeInicial} style={{marginTop:10,padding:"10px 14px",background:"#0f766e",color:"white",border:0,borderRadius:8,fontWeight:700}}>Copiar mensaje de activación para WhatsApp</button>}
        {reemplazo && clave && !guardada && <label style={{display:"flex",alignItems:"center",gap:8,marginTop:12,fontWeight:700,color:"#9a3412",fontSize:13}}><input name="confirmar_reemplazo" type="checkbox" checked={confirmar} onChange={e=>setConfirmar(e.target.checked)} disabled={pendiente} required/>Confirmo el reemplazo de la clave y la desvinculación del teléfono anterior.</label>}
        <button
          type="submit"
          disabled={!clave || pendiente || guardada || estadoAcceso==="error" || noGenerar || (reemplazo&&!confirmar)}
          style={{
            marginTop: "12px",
            border: 0,
            borderRadius: "9px",
            padding: "10px 14px",
            background:
              !clave || pendiente ? "#94a3b8" : "#2563eb",
            color: "white",
            fontWeight: "bold",
            cursor:
              !clave || pendiente ? "not-allowed" : "pointer",
          }}
        >
          {pendiente
            ? "Guardando..."
            : guardada ? "Clave guardada" : reemplazo ? "Confirmar y reemplazar clave" : "Guardar clave"}
        </button>

        {estado.mensaje && (guardada || !estado.ok) && (
          <p
            style={{
              margin: "12px 0 0",
              padding: "10px 12px",
              borderRadius: "9px",
              background: estado.ok ? "#dcfce7" : "#fee2e2",
              color: estado.ok ? "#166534" : "#991b1b",
              fontSize: "13px",
              fontWeight: "bold",
            }}
          >
            {estado.mensaje}
          </p>
        )}

        <p
          style={{
            margin: "10px 0 0",
            color: "#64748b",
            fontSize: "12px",
            lineHeight: 1.45,
          }}
        >
          Primero guardá la clave y esperá la confirmación. Después copiála y entregásela al técnico por un canal privado. RENACLI guarda solamente su versión protegida y no puede mostrarla nuevamente.
        </p>
      </form>
    </div>
  )
}
