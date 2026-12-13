import Link from "next/link"
import { createHash } from "node:crypto"
import { CompararPdfRenacli } from "@/components/comparar-pdf-renacli"
import {redirect} from "next/navigation"
export const dynamic="force-dynamic"
export const metadata={title:"Verificación de documento RENACLI",robots:{index:false,follow:false},referrer:"no-referrer" as const}
import { createClient } from "@supabase/supabase-js"

type PageProps = {
  params: Promise<{
    codigo: string
  }>
  searchParams: Promise<{resultado?:string}>
}

type DocumentoVerificado = {
  codigo_documento: string
  numero_matricula: string
  estado_documento: string | null
  fecha_emision: string | null
  fecha_vencimiento: string | null
  generado_en: string
  activo: boolean
  categoria_tecnica: string | null
}

function obtenerSupabaseServidor() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY

  if (!url || !secretKey) {
    throw new Error(
      "Faltan las variables de entorno de Supabase.",
    )
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

function formatearFecha(fecha: string | null) {
  if (!fecha) return "-"

  const partes = fecha.slice(0, 10).split("-")

  if (partes.length !== 3) {
    return fecha
  }

  return `${partes[2]}/${partes[1]}/${partes[0]}`
}

function formatearFechaHora(fecha: string) {
  return new Date(fecha).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
  })
}

function formatearCategoria(
  categoria: string | null,
) {
  if (!categoria) {
    return null
  }

  switch (categoria.toLowerCase()) {
    case "base":
      return "Técnico acreditado"

    case "inverter":
      return "Técnico avanzado"

    case "superior":
      return "Técnico superior"

    default:
      return categoria
  }
}

async function comprobarIntegridad(codigo: string, huella: string): Promise<"coincide" | "diferente" | "no_disponible"> {
  "use server"
  if (typeof codigo !== "string" || typeof huella !== "string" || !/^RPDF-[A-F0-9]{16}$/.test(codigo) || !/^[a-f0-9]{64}$/.test(huella)) return "no_disponible"
  try {
    const db = obtenerSupabaseServidor()
    const limite = 10 * 1024 * 1024
    const {data: certificado, error: errorCert} = await db.from("renacli_certificados_acreditacion").select("pdf_base64,pdf_actual_base64,pdf_huellas_anteriores").eq("codigo_documento", codigo).eq("estado", "aprobado").maybeSingle()
    if (errorCert) return "no_disponible"
    let original: Buffer
    if (certificado) {
      if (!certificado.pdf_base64 || certificado.pdf_base64.length > Math.ceil(limite / 3) * 4) return "no_disponible"
      original = Buffer.from(certificado.pdf_base64, "base64")
      if (Array.isArray(certificado.pdf_huellas_anteriores) && certificado.pdf_huellas_anteriores.includes(huella)) return "coincide"
      if (certificado.pdf_actual_base64 && certificado.pdf_actual_base64.length <= Math.ceil(limite / 3) * 4) {
        const actual = Buffer.from(certificado.pdf_actual_base64, "base64")
        if (actual.length && actual.length <= limite && actual.subarray(0,5).toString() === "%PDF-" && createHash("sha256").update(actual).digest("hex") === huella) return "coincide"
      }
    } else {
      const {data: doc, error} = await db.from("documentos_pdf_renacli").select("matriculado_id,pdf_path").eq("codigo_documento", codigo).maybeSingle()
      if (error || !doc?.pdf_path || !Number.isSafeInteger(doc.matriculado_id)) return "no_disponible"
      const rutas = ["documentos/"+doc.matriculado_id+"/v2-"+codigo+".pdf", "documentos/"+doc.matriculado_id+"/"+codigo+".pdf", "solicitudes/"+doc.matriculado_id+"/"+codigo+".pdf"]
      if (!rutas.includes(doc.pdf_path)) return "no_disponible"
      const {data: blob, error: errorArchivo} = await db.storage.from("credenciales-pdf").download(doc.pdf_path)
      if (errorArchivo || !blob || blob.size > limite) return "no_disponible"
      original = Buffer.from(await blob.arrayBuffer())
    }
    if (!original.length || original.length > limite || original.subarray(0, 5).toString() !== "%PDF-") return "no_disponible"
    return createHash("sha256").update(original).digest("hex") === huella ? "coincide" : "diferente"
  } catch {
    return "no_disponible"
  }
}

async function registrarVerificacion(codigo:string,f:FormData){
 "use server"
 const base="/verificar-documento/"+encodeURIComponent(codigo)
 if(!/^RPDF-[A-F0-9]{16}$/.test(codigo))redirect("/")
 const entidad=String(f.get("entidad")||"").trim(),persona=String(f.get("persona")||"").trim()
 if(entidad.length<3||entidad.length>150||persona.length<3||persona.length>120||f.get("confirmar")!=="on")redirect(base+"?resultado=datos")
 const {data,error}=await obtenerSupabaseServidor().rpc("renacli_registrar_verificacion_pdf",{p_codigo:codigo,p_entidad:entidad,p_persona:persona})
 redirect(base+"?resultado="+(error?"error":encodeURIComponent(String(data))))
}
export default async function VerificarDocumentoPage({
  params,searchParams,
}: PageProps) {
  const { codigo } = await params
  const {resultado}=await searchParams
  const codigoNormalizado = codigo
    .trim()
    .toUpperCase()

  const supabase = obtenerSupabaseServidor()
  if(/^RPDF-[A-F0-9]{16}$/.test(codigoNormalizado)){
    const {data:c,error:ec}=await supabase.from("renacli_certificados_acreditacion").select("matriculado_id,numero_matricula,categoria_tecnica,fecha_emision,fecha_inscripcion,fecha_vencimiento,aprobado_en,codigo_documento").eq("codigo_documento",codigoNormalizado).eq("estado","aprobado").maybeSingle()
    if(ec)return <main className="mx-auto max-w-xl p-6"><h1 className="text-xl font-bold">Verificación no disponible</h1><p>Volvé a intentar.</p></main>
    if(c){
      const {data:m,error:em}=await supabase.from("matriculados").select("numero_matricula,apellido_nombre,estado,fecha_vencimiento,fecha_emision,fecha_ultima_acreditacion,categoria_tecnica,autoriza_publicacion").eq("id",c.matriculado_id).maybeSingle()
      const hoy=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
      const pago=await supabase.rpc("renacli_estado_pago_acceso",{p_id:c.matriculado_id})
      const pagoPendiente=pago.data?.pendiente===true,pagoVerificado=!pago.error&&typeof pago.data?.pendiente==="boolean"
      const vigente=pagoVerificado&&!pagoPendiente&&!em&&m?.estado==="vigente"&&m.numero_matricula===c.numero_matricula&&m.fecha_vencimiento===c.fecha_vencimiento&&m.fecha_vencimiento>=hoy&&(m.fecha_ultima_acreditacion||m.fecha_emision)===c.fecha_emision&&(m.categoria_tecnica||"base")===c.categoria_tecnica
      return <main className="min-h-screen bg-slate-100 p-4"><article className="mx-auto max-w-xl space-y-4 rounded-xl border bg-white p-6 text-slate-900"><header className="rounded-lg bg-[#173b65] p-4 text-white"><strong className="text-xl">RENACLI</strong><p>Registro Nacional de Climatización y Refrigeración</p></header><h1 className="text-xl font-bold">Certificado de acreditación</h1><p className="font-bold text-green-800">Documento registrado por RENACLI</p><p className={vigente?"text-green-800 font-bold":"text-red-800 font-bold"}>{!pagoVerificado||em?"No se pudo comprobar la vigencia actual":pagoPendiente?"NO VÁLIDO · pendiente de acreditación del pago":vigente?"Matrícula vigente · datos actuales coincidentes":"Certificado no vigente o datos modificados"}</p><dl className="space-y-2 text-sm"><dt className="font-bold">Código</dt><dd>{c.codigo_documento}</dd><dt className="font-bold">Matrícula</dt><dd>{c.numero_matricula}</dd>{m?.autoriza_publicacion===true&&m.numero_matricula===c.numero_matricula&&<><dt className="font-bold">Titular actual</dt><dd>{m.apellido_nombre}</dd></>}<dt className="font-bold">Categoría al emitir</dt><dd>{formatearCategoria(c.categoria_tecnica)}</dd>{c.fecha_inscripcion&&<><dt className="font-bold">Inscripto desde</dt><dd>{formatearFecha(c.fecha_inscripcion)}</dd></>}<dt className="font-bold">Acreditación al emitir</dt><dd>{formatearFecha(c.fecha_emision)}</dd><dt className="font-bold">Vencimiento</dt><dd>{formatearFecha(c.fecha_vencimiento)}</dd><dt className="font-bold">Generación del certificado</dt><dd>{formatearFechaHora(c.aprobado_en)}</dd></dl><p className="rounded bg-amber-50 p-3 text-sm">Un QR auténtico puede copiarse a un documento alterado. Compará los datos del documento con este registro. No aceptes discrepancias.</p><CompararPdfRenacli comprobarAction={comprobarIntegridad.bind(null,codigoNormalizado)}/><Link href="/#contacto" className="font-bold text-blue-800 underline">Informar una discrepancia</Link><p><Link href="/" className="text-blue-800 underline">Verificar matrícula</Link></p></article></main>
    }
  }


  const { data, error } = /^RPDF-[A-F0-9]{16}$/.test(codigoNormalizado)
    ? await supabase.rpc("verificar_documento_pdf_renacli", { p_codigo_documento: codigoNormalizado })
    : { data: null, error: null }
  if (error) return <main className="mx-auto max-w-xl p-6"><h1 className="text-xl font-bold">Verificación no disponible</h1><p>No se pudo consultar el registro. No aceptes el documento como verificado. Volvé a intentar o contactá a RENACLI.</p><Link href="/#contacto">Contactar a RENACLI</Link></main>

  const documento =
    !error &&
    Array.isArray(data) &&
    data.length > 0
      ? (data[0] as DocumentoVerificado)
      : null

  if (!documento) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#eef5fa",
          fontFamily: "Arial, sans-serif",
          color: "#172033",
        }}
      >
        <header
          style={{
            background: "#0d4f7c",
            color: "white",
            padding: "24px 28px",
            borderBottom: "4px solid #35c4cf",
          }}
        >
          <div
            style={{
              maxWidth: "820px",
              margin: "0 auto",
            }}
          >
            <h1
              style={{
                margin: 0,
                letterSpacing: "4px",
              }}
            >
              RENACLI
            </h1>

            <p
              style={{
                margin: "6px 0 0",
              }}
            >
              Verificación de documento
            </p>
          </div>
        </header>

        <section
          style={{
            maxWidth: "820px",
            margin: "42px auto",
            padding: "0 20px",
          }}
        >
          <div
            style={{
              background: "white",
              border: "1px solid #fecaca",
              borderRadius: "16px",
              padding: "28px",
              boxShadow:
                "0 4px 14px rgba(15,23,42,0.06)",
            }}
          >
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                borderRadius: "999px",
                padding: "7px 11px",
                background: "#fee2e2",
                color: "#991b1b",
                fontSize: "12px",
                fontWeight: "bold",
              }}
            >
              DOCUMENTO NO RECONOCIDO
            </div>

            <h2
              style={{
                marginTop: "18px",
                marginBottom: "8px",
              }}
            >
              No se encontró un documento RENACLI con ese código
            </h2>

            <p
              style={{
                color: "#475569",
                lineHeight: 1.6,
              }}
            >
              El código consultado no figura entre los documentos PDF
              registrados como emitidos por RENACLI. No lo aceptes como acreditación sin consultar a RENACLI.{" "}
              <Link href="/#contacto" style={{color:"#0d5689",fontWeight:"bold",textDecoration:"underline"}}>Informar una discrepancia</Link>.
            </p>

            <div
              style={{
                marginTop: "18px",
                padding: "14px",
                borderRadius: "10px",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                fontFamily: "monospace",
                wordBreak: "break-all",
              }}
            >
              {codigoNormalizado || "Sin código"}
            </div>

            <Link
              href="/"
              style={{
                display: "inline-block",
                marginTop: "22px",
                padding: "11px 16px",
                borderRadius: "9px",
                background: "#0d5689",
                color: "white",
                textDecoration: "none",
                fontWeight: "bold",
              }}
            >
              Volver a RENACLI
            </Link>
          </div>
        </section>
      </main>
    )
  }

  const {data:registro,error:errorRegistro}=await supabase.from("documentos_pdf_renacli").select("verificado_en,matriculado_id").eq("codigo_documento",codigoNormalizado).maybeSingle()
  const pagoPdf=registro?await supabase.rpc("renacli_estado_pago_acceso",{p_id:registro.matriculado_id}):null
  const pagoPendiente=pagoPdf?.data?.pendiente===true,pagoVerificado=!!pagoPdf&&!pagoPdf.error&&typeof pagoPdf.data?.pendiente==="boolean"
  const documentoActivo=documento.activo===true&&pagoVerificado&&!pagoPendiente
  const yaVerificado=!!registro?.verificado_en

  const categoria =
    formatearCategoria(
      documento.categoria_tecnica,
    )

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#eef5fa",
        fontFamily: "Arial, sans-serif",
        color: "#172033",
      }}
    >
      <header
        style={{
          background: "#0d4f7c",
          color: "white",
          padding: "24px 28px",
          borderBottom: "4px solid #35c4cf",
        }}
      >
        <div
          style={{
            maxWidth: "820px",
            margin: "0 auto",
          }}
        >
          <h1
            style={{
              margin: 0,
              letterSpacing: "4px",
            }}
          >
            RENACLI
          </h1>

          <p
            style={{
              margin: "6px 0 0",
            }}
          >
            Verificación de documento
          </p>
        </div>
      </header>

      <section
        style={{
          maxWidth: "820px",
          margin: "42px auto",
          padding: "0 20px",
        }}
      >
        <div
          style={{
            background: "white",
            border: documentoActivo
              ? "1px solid #bbf7d0"
              : "1px solid #fecaca",
            borderRadius: "16px",
            padding: "28px",
            boxShadow:
              "0 4px 14px rgba(15,23,42,0.06)",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              borderRadius: "999px",
              padding: "7px 11px",
              background: documentoActivo
                ? "#dcfce7"
                : "#fee2e2",
              color: documentoActivo
                ? "#166534"
                : "#991b1b",
              fontSize: "12px",
              fontWeight: "bold",
            }}
          >
            {documentoActivo
              ? "DOCUMENTO EMITIDO POR RENACLI · ACTIVO"
              : pagoPendiente?"DOCUMENTO NO VÁLIDO · PAGO PENDIENTE":!pagoVerificado?"VIGENCIA NO VERIFICADA":"DOCUMENTO EMITIDO POR RENACLI · ANULADO"}
          </div>

          <h2
            style={{
              marginTop: "18px",
              marginBottom: "8px",
            }}
          >
            Credencial PDF registrada
          </h2>

          <p
            style={{
              color: "#475569",
              lineHeight: 1.6,
            }}
          >
            Este código corresponde a un documento PDF que fue
            registrado por el sistema RENACLI al momento de su
            generación.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(210px,1fr))",
              gap: "14px",
              marginTop: "24px",
            }}
          >
            <Dato
              titulo="Código del documento"
              valor={documento.codigo_documento}
            />

            <Dato
              titulo="Matrícula"
              valor={documento.numero_matricula}
            />

            {categoria ? (
              <Dato
                titulo="Categoría técnica"
                valor={categoria}
              />
            ) : null}

            <Dato
              titulo="Estado al emitir"
              valor={
                documento.estado_documento ||
                "-"
              }
            />

            <Dato
              titulo="Fecha de emisión"
              valor={formatearFecha(
                documento.fecha_emision,
              )}
            />

            <Dato
              titulo="Vencimiento"
              valor={formatearFecha(
                documento.fecha_vencimiento,
              )}
            />

            <Dato
              titulo="Documento generado"
              valor={formatearFechaHora(
                documento.generado_en,
              )}
            />
          </div>

          <CompararPdfRenacli comprobarAction={comprobarIntegridad.bind(null,codigoNormalizado)}/>
          {documentoActivo&&!errorRegistro&&registro&&<section style={{marginTop:24,border:"1px solid #bfdbfe",background:"#eff6ff",borderRadius:12,padding:18}}>
            <h3 style={{margin:"0 0 10px",color:"#1e40af"}}>Registro de verificación institucional</h3>
            {yaVerificado?<div role="status" style={{color:"#166534",fontWeight:700}}>Verificación registrada el {formatearFechaHora(registro.verificado_en)}. Este código ya fue asignado a una verificación. Los datos declarados se conservan en Administración de RENACLI.</div>:<>
              <p style={{fontSize:14,lineHeight:1.5}}>Si recibiste este PDF para una empresa, institución o trámite, registrá quién lo está verificando. El código quedará asociado a esa entidad y el técnico podrá emitir otro documento. Consultar esta página sin confirmar no consume el PDF.</p>
              <form action={registrarVerificacion.bind(null,codigoNormalizado)} style={{display:"grid",gap:12}}>
                <label style={{fontSize:14,fontWeight:700}}>Empresa, institución o entidad<input name="entidad" required minLength={3} maxLength={150} placeholder="Nombre de la entidad" style={{width:"100%",boxSizing:"border-box",marginTop:5,padding:12,border:"1px solid #94a3b8",borderRadius:8,background:"white"}}/></label>
                <label style={{fontSize:14,fontWeight:700}}>Nombre y apellido de quien verifica<input name="persona" required minLength={3} maxLength={120} placeholder="Nombre y apellido" style={{width:"100%",boxSizing:"border-box",marginTop:5,padding:12,border:"1px solid #94a3b8",borderRadius:8,background:"white"}}/></label>
                <label style={{display:"flex",alignItems:"start",gap:8,fontSize:13}}><input type="checkbox" name="confirmar" required/> Confirmo que recibí este PDF y autorizo a RENACLI a registrar los datos declarados, el código y la fecha de esta verificación para su trazabilidad.</label>
                <button style={{border:0,borderRadius:9,background:"#0d5689",color:"white",padding:12,fontWeight:700}}>Registrar verificación del documento</button>
              </form>
              {resultado&&<p role="status" style={{color:"#991b1b",fontSize:13}}>{resultado==="datos"?"Completá los datos y la confirmación.":resultado==="invalido"?"El documento no corresponde a una matrícula vigente y actual; no se registró la verificación.":"No se pudo registrar la verificación. Volvé a consultar."}</p>}
              <p style={{fontSize:12,color:"#475569",marginBottom:0}}>Los datos de identidad son declarados por quien completa el formulario; RENACLI no certifica su identidad ni representación de la entidad.</p>
            </>}
          </section>}
          {!documentoActivo ? (
            <div
              style={{
                marginTop: "22px",
                padding: "14px",
                borderRadius: "10px",
                background: "#fff1f2",
                border: "1px solid #fecdd3",
                color: "#9f1239",
                fontWeight: "bold",
                lineHeight: 1.5,
              }}
            >
              {pagoPendiente?"NO VÁLIDO · pendiente de acreditación del pago.":!pagoVerificado?"No se pudo verificar el estado de pago. No aceptar como válido.":"Este documento figura como anulado en RENACLI."}
            </div>
          ) : null}

          <div
            style={{
              marginTop: "24px",
              padding: "14px",
              borderRadius: "10px",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              color: "#475569",
              fontSize: "13px",
              lineHeight: 1.55,
            }}
          >
            <strong>Esta consulta verifica el código registrado, no la integridad de una imagen o copia del PDF.</strong>{" "}
            Compará el código RPDF, la matrícula, la categoría y las fechas con el documento original. Un QR o código válido puede copiarse a un documento alterado. Si hay diferencias, no lo aceptes como acreditación de RENACLI. La vigencia actual de la matrícula debe comprobarse por separado.{" "}
            <Link href="/#contacto" style={{color:"#0d5689",fontWeight:"bold",textDecoration:"underline"}}>Informar una discrepancia a RENACLI</Link>.
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              marginTop: "22px",
            }}
          >
            <Link
              href={`/matriculado/${encodeURIComponent(
                documento.numero_matricula,
              )}`}
              style={{
                display: "inline-block",
                padding: "11px 16px",
                borderRadius: "9px",
                background: "#0d5689",
                color: "white",
                textDecoration: "none",
                fontWeight: "bold",
              }}
            >
              Verificar matrícula actual
            </Link>

            <Link
              href="/"
              style={{
                display: "inline-block",
                padding: "11px 16px",
                borderRadius: "9px",
                background: "white",
                border: "1px solid #cbd5e1",
                color: "#172033",
                textDecoration: "none",
                fontWeight: "bold",
              }}
            >
              Volver al inicio
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}

function Dato({
  titulo,
  valor,
}: {
  titulo: string
  valor: string
}) {
  return (
    <div
      style={{
        border: "1px solid #e2e8f0",
        borderRadius: "10px",
        padding: "14px",
        background: "#f8fafc",
      }}
    >
      <div
        style={{
          color: "#64748b",
          fontSize: "11px",
          fontWeight: "bold",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
        }}
      >
        {titulo}
      </div>

      <div
        style={{
          marginTop: "6px",
          color: "#172033",
          fontWeight: "bold",
          wordBreak: "break-word",
        }}
      >
        {valor}
      </div>
    </div>
  )
}
