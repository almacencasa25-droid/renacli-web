import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import QRCode from "qrcode"
import { descargarFotoPrivada } from "@/lib/fotos"
import {
  PDFDocument,
  PDFFont,
  StandardFonts,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
} from "pdf-lib"
import {
  createHash,
  createHmac,
  timingSafeEqual,
} from "crypto"

export const runtime = "nodejs"

const COOKIE_ADMIN = "renacli_admin_session"

type RouteProps = {
  params: Promise<{ id: string }>
}

function obtenerSupabaseAdmin() {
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

function crearTokenAdmin(password: string) {
  return createHash("sha256")
    .update(password)
    .digest("hex")
}

async function adminAutorizado() {
  const cookieStore = await cookies()
  const sesion = cookieStore.get(COOKIE_ADMIN)?.value
  const password = process.env.RENACLI_ADMIN_PASSWORD

  if (!sesion || !password) {
    return false
  }

  const esperado = crearTokenAdmin(password)

  const a = Buffer.from(sesion)
  const b = Buffer.from(esperado)

  if (a.length !== b.length) {
    return false
  }

  return timingSafeEqual(a, b)
}

function formatearFecha(fecha: string | null) {
  if (!fecha) return "No informada"

  const partes = fecha.substring(0, 10).split("-")

  if (partes.length !== 3) {
    return fecha
  }

  return `${partes[2]}/${partes[1]}/${partes[0]}`
}

function obtenerEstadoEfectivo(
  estadoOriginal: string | null,
  fechaVencimiento: string | null,
) {
  const estadoNormalizado = (estadoOriginal || "vigente")
    .trim()
    .toLowerCase()

  if (estadoNormalizado !== "vigente" || !fechaVencimiento) {
    return estadoNormalizado
  }

  const partes = fechaVencimiento.substring(0, 10).split("-")

  if (partes.length !== 3) {
    return estadoNormalizado
  }

  const anio = Number(partes[0])
  const mes = Number(partes[1])
  const dia = Number(partes[2])

  if (
    !Number.isFinite(anio) ||
    !Number.isFinite(mes) ||
    !Number.isFinite(dia)
  ) {
    return estadoNormalizado
  }

  const ahora = new Date()

  const hoyUTC = Date.UTC(
    ahora.getFullYear(),
    ahora.getMonth(),
    ahora.getDate(),
  )

  const vencimientoUTC = Date.UTC(
    anio,
    mes - 1,
    dia,
  )

  if (vencimientoUTC < hoyUTC) {
    return "vencida"
  }

  return estadoNormalizado
}

function fechaHoraArgentina(fecha = new Date()) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(fecha)
}

function crearSello(payload: string) {
  const secreto = process.env.PDF_SIGNING_SECRET

  if (!secreto) {
    throw new Error(
      "Falta configurar PDF_SIGNING_SECRET en Vercel.",
    )
  }

  return createHmac("sha256", secreto)
    .update(payload)
    .digest("hex")
    .toUpperCase()
}

function recortarTextoPorAncho(
  texto: string,
  fuente: PDFFont,
  tamanio: number,
  anchoMaximo: number,
) {
  if (
    fuente.widthOfTextAtSize(texto, tamanio) <= anchoMaximo
  ) {
    return texto
  }

  let resultado = texto

  while (
    resultado.length > 1 &&
    fuente.widthOfTextAtSize(`${resultado}...`, tamanio) >
      anchoMaximo
  ) {
    resultado = resultado.slice(0, -1)
  }

  return `${resultado}...`
}

function envolverTextoPorAncho(
  texto: string,
  fuente: PDFFont,
  tamanio: number,
  anchoMaximo: number,
  maxLineas: number,
) {
  const palabras = texto.trim().split(/\s+/)
  const lineas: string[] = []
  let actual = ""

  for (const palabra of palabras) {
    const tentativa = actual.length === 0
      ? palabra
      : `${actual} ${palabra}`

    if (
      fuente.widthOfTextAtSize(tentativa, tamanio) <=
      anchoMaximo
    ) {
      actual = tentativa
      continue
    }

    if (actual) {
      lineas.push(actual)
    }

    actual = palabra

    if (lineas.length === maxLineas) {
      break
    }
  }

  if (lineas.length < maxLineas && actual) {
    lineas.push(actual)
  }

  if (lineas.length > maxLineas) {
    lineas.length = maxLineas
  }

  if (
    lineas.length === maxLineas &&
    palabras.join(" ").length > lineas.join(" ").length
  ) {
    const ultima = lineas[maxLineas - 1]
    lineas[maxLineas - 1] = recortarTextoPorAncho(
      ultima,
      fuente,
      tamanio,
      anchoMaximo - 4,
    )
  }

  return lineas
}

export async function GET(
  request: NextRequest,
  { params }: RouteProps,
) {
  try {
    const { id } = await params
    const matriculadoId = Number(id)
    const query = new URL(request.url).searchParams
    const automatico = query.get("auto") === "1"
    const anterior = query.get("anterior") || null
    const secret = process.env.SUPABASE_SECRET_KEY
    const instante = request.headers.get("x-renacli-pdf-time") || ""
    const firma = request.headers.get("x-renacli-pdf-signature") || ""
    const autorizadoAuto = automatico && !!secret && /^\d{13}$/.test(instante) &&
      Math.abs(Date.now()-Number(instante))<60000 && /^[a-f0-9]{64}$/.test(firma) &&
      (!anterior || /^RPDF-[A-F0-9]{16}$/.test(anterior)) &&
      timingSafeEqual(Buffer.from(firma,"hex"),createHmac("sha256",secret).update("renacli-pdf-auto:"+matriculadoId+":"+instante+":"+(anterior||"")).digest())
    if(automatico?!autorizadoAuto:!await adminAutorizado()){
      return NextResponse.json({error:"No autorizado."},{status:401})
    }

    if (!Number.isInteger(matriculadoId) || matriculadoId <= 0) {
      return NextResponse.json(
        { error: "ID inválido." },
        { status: 400 },
      )
    }

    const supabase = obtenerSupabaseAdmin()

    const {
      data: matriculado,
      error: errorMatriculado,
    } = await supabase
      .from("matriculados")
      .select(
        "id, numero_matricula, apellido_nombre, localidad, provincia, especialidad, telefono, foto_url, fecha_emision, fecha_ultima_acreditacion, fecha_vencimiento, estado, categoria_tecnica, acepta_reglamento, acepta_privacidad, fecha_aceptacion_terminos, version_reglamento, version_privacidad",
      )
      .eq("id", matriculadoId)
      .maybeSingle()

    if (
      errorMatriculado ||
      !matriculado ||
      !matriculado.numero_matricula
    ) {
      return NextResponse.json(
        { error: "Matriculado no encontrado." },
        { status: 404 },
      )
    }

    const pago=await supabase.rpc("renacli_estado_pago_acceso",{p_id:matriculadoId})
    if(pago.error||typeof pago.data?.pendiente!=="boolean")return NextResponse.json({error:"No se pudo verificar el estado del pago."},{status:503})
    if(pago.data.pendiente)return NextResponse.json({error:"Pago pendiente de acreditación. La descarga de la credencial PDF se habilitará al regularizar el pago."},{status:403})
    const habilitacion=await supabase.rpc("renacli_documentos_habilitados",{p_id:matriculadoId})
    if(habilitacion.error||typeof habilitacion.data!=="boolean")return NextResponse.json({error:"No se pudo comprobar la asignación de la matrícula."},{status:503})
    if(!habilitacion.data)return NextResponse.json({error:"Documentación inhabilitada hasta la asignación definitiva y acreditación de la matrícula."},{status:403})
    async function entregarGuardado(ruta:string,codigo:string){
      const {data,error}=await supabase.storage.from("credenciales-pdf").download(ruta)
      if(error||!data)return NextResponse.json({error:"No se pudo recuperar el PDF registrado."},{status:503})
      return new NextResponse(Buffer.from(await data.arrayBuffer()),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Credencial-RENACLI-'+codigo+'.pdf"',"Cache-Control":"private, no-store","X-RENACLI-Document-Code":codigo}})
    }
    if(automatico){
      const hoy=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
      if(matriculado.estado!=="vigente"||!matriculado.fecha_vencimiento||matriculado.fecha_vencimiento<hoy||!matriculado.acepta_reglamento||!matriculado.acepta_privacidad||!matriculado.fecha_aceptacion_terminos||matriculado.version_reglamento!=="1.1"||matriculado.version_privacidad!=="1.0")return NextResponse.json({error:"La matrícula debe estar vigente y los términos aceptados."},{status:403})
      const {data,error}=await supabase.rpc("renacli_pdf_disponibilidad",{p_id:matriculadoId})
      if(error)return NextResponse.json({error:"No se pudo consultar el documento."},{status:503})
      const actual=data?.[0]
      if(actual&&!actual.verificado&&actual.ruta)return entregarGuardado(actual.ruta,actual.codigo)
      if(actual?.verificado&&anterior!==actual.codigo)return NextResponse.json({error:"El PDF ya fue verificado. Solicitá uno nuevo.",estado:"verificada"},{status:409})
      if(!actual&&anterior)return NextResponse.json({error:"Actualizá el estado de tu credencial."},{status:409})
    }

    const {
      data: codigoData,
      error: errorCodigo,
    } = await supabase.rpc(
      "obtener_codigo_qr_actual",
      {
        p_matriculado_id: matriculadoId,
      },
    )

    if (
      errorCodigo ||
      !codigoData ||
      codigoData.length === 0
    ) {
      return NextResponse.json(
        { error: "No se pudo obtener el código QR." },
        { status: 404 },
      )
    }

    const codigo = codigoData[0].codigo_verificacion as string

    const baseUrl = (
      process.env.NEXT_PUBLIC_SITE_URL ||
      "https://www.renacli.com.ar"
    ).replace(/\/$/, "")

    const guardarSolicitud =
      !automatico && query.get("solicitud") === "1"

    if (guardarSolicitud) {
      const { data: solicitud, error: errorSolicitud } = await supabase
        .from("solicitudes_credencial_pdf")
        .select("matriculado_id, estado")
        .eq("matriculado_id", matriculadoId)
        .maybeSingle()

      if (errorSolicitud) {
        console.error("Error leyendo solicitud PDF:", errorSolicitud)

        return NextResponse.json(
          { error: "No se pudo verificar la solicitud PDF." },
          { status: 500 },
        )
      }

      if (!solicitud || solicitud.estado !== "solicitada") {
        return NextResponse.json(
          { error: "No hay una solicitud PDF pendiente para este técnico." },
          { status: 409 },
        )
      }
    }

    const instanteGeneracion = new Date()
    const generadoEn = fechaHoraArgentina(instanteGeneracion)
    const generadoEnIso = instanteGeneracion.toISOString()

    // En la credencial, "Emisión" representa la acreditación vigente.
    // La fecha de alta original sigue conservada en matriculados.fecha_emision.
    const fechaEmisionCredencial =
      matriculado.fecha_ultima_acreditacion || matriculado.fecha_emision

    const estadoEfectivo = obtenerEstadoEfectivo(
      matriculado.estado,
      matriculado.fecha_vencimiento,
    )

    const categoriaTecnica = ["base", "inverter", "superior"].includes(
      String(matriculado.categoria_tecnica || "base").toLowerCase(),
    )
      ? String(matriculado.categoria_tecnica || "base").toLowerCase()
      : "base"

    const payloadFirma = [
      `id=${matriculado.id}`,
      `matricula=${matriculado.numero_matricula}`,
      `nombre=${matriculado.apellido_nombre}`,
      `estado=${estadoEfectivo}`,
      `categoria=${categoriaTecnica}`,
      `emision=${fechaEmisionCredencial || ""}`,
      `vencimiento=${matriculado.fecha_vencimiento || ""}`,
      `codigo_qr=${codigo}`,
      `generado=${generadoEnIso}`,
    ].join("|")

    const firmaCompleta = crearSello(payloadFirma)
    const codigoDocumento = `RPDF-${firmaCompleta.slice(0, 16)}`

    /*
      El QR del PDF verifica ESTE documento específico.
      Desde esa página también se puede consultar
      la vigencia actual de la matrícula.
    */
    const urlVerificacionDocumento =
      `${baseUrl}/verificar-documento/${encodeURIComponent(codigoDocumento)}`

    const qrBuffer = await QRCode.toBuffer(
      urlVerificacionDocumento,
      {
        width: 500,
        margin: 4,
        errorCorrectionLevel: "M",
        type: "png",
      },
    )

    const pdf = await PDFDocument.create()

    pdf.setTitle(
      `Credencial RENACLI ${matriculado.numero_matricula}`,
    )
    pdf.setAuthor(
      "RENACLI - Registro Nacional de Climatización y Refrigeración",
    )
    pdf.setSubject(
      "Credencial RENACLI con sello criptográfico de integridad",
    )
    pdf.setCreator("RENACLI")
    pdf.setProducer("RENACLI")

    // Tamaño estándar tipo tarjeta/cédula: 85,6 mm x 54 mm.
    const MM = 72 / 25.4
    const anchoPagina = 85.6 * MM
    const altoPagina = 54 * MM

    const page = pdf.addPage([anchoPagina, altoPagina])

    const fontRegular = await pdf.embedFont(
      StandardFonts.Helvetica,
    )
    const fontBold = await pdf.embedFont(
      StandardFonts.HelveticaBold,
    )

    const azulBase = rgb(0.07, 0.12, 0.31)
    const verdeInverter = rgb(0.05, 0.34, 0.18)
    const doradoSuperior = rgb(0.58, 0.40, 0.06)

    const colorCategoria =
      categoriaTecnica === "inverter"
        ? verdeInverter
        : categoriaTecnica === "superior"
          ? doradoSuperior
          : azulBase

    const nombreCategoria =
      categoriaTecnica === "inverter"
        ? "TÉCNICO AVANZADO"
        : categoriaTecnica === "superior"
          ? "TÉCNICO SUPERIOR"
          : "TÉCNICO ACREDITADO"

    const azul = colorCategoria
    const gris = rgb(0.34, 0.38, 0.45)
    const grisClaro = rgb(0.95, 0.96, 0.98)
    const negro = rgb(0.05, 0.07, 0.1)
    const blanco = rgb(1, 1, 1)
    const verde = rgb(0.07, 0.42, 0.24)
    const rojo = rgb(0.72, 0.12, 0.12)

    page.drawRectangle({
      x: 0,
      y: 0,
      width: anchoPagina,
      height: altoPagina,
      color: blanco,
    })

    page.drawRectangle({
      x: 1.5,
      y: 1.5,
      width: anchoPagina - 3,
      height: altoPagina - 3,
      borderColor: rgb(0.76, 0.79, 0.84),
      borderWidth: 0.75,
    })

    // Mismo logo oficial configurado en /api/identidad/logo.
    const identidad = supabase.storage.from("fotos-matriculados")
    const {data: archivosLogo} = await identidad.list("identidad-visual", {limit:100, sortBy:{column:"name",order:"desc"}})
    const archivoLogo = archivosLogo?.find(a=>a.name.startsWith("logo-") && a.name.endsWith(".png") && a.name!=="logo-actual.png")
    const {data: logoBlob,error: logoError} = await identidad.download(archivoLogo ? "identidad-visual/"+archivoLogo.name : "identidad-visual/logo-actual.png")
    if(logoError || !logoBlob) return NextResponse.json({error:"No se pudo recuperar el logo institucional oficial. Revisá la configuración de identidad."},{status:503})
    const logoOficial = await pdf.embedPng(await logoBlob.arrayBuffer())
    const logoEscala = Math.min(115/logoOficial.width, 23/logoOficial.height)
    const logoW = logoOficial.width*logoEscala
    const logoH = logoOficial.height*logoEscala

    const altoHeader = 27

    page.drawRectangle({
      x: 0,
      y: altoPagina - altoHeader,
      width: anchoPagina,
      height: altoHeader,
      color: azul,
    })

    page.drawImage(logoOficial,{x:8,y:altoPagina-altoHeader+(altoHeader-logoH)/2,width:logoW,height:logoH})

    page.drawText("CREDENCIAL", {
      x: anchoPagina - 43,
      y: altoPagina - 15.2,
      size: 5.5,
      font: fontBold,
      color: blanco,
    })

    // Zonas fijas: FOTO izquierda, DATOS centro, QR derecha.
    const fotoX = 8
    const fotoY = 47
    const fotoW = 36
    const fotoH = 44

    const datosX = 58
    const datosW = 111

    const qrX = anchoPagina - 61
    const qrY = 48
    const qrW = 53
    const qrH = 53

    page.drawRectangle({
      x: fotoX,
      y: fotoY,
      width: fotoW,
      height: fotoH,
      color: grisClaro,
      borderColor: rgb(0.78, 0.81, 0.86),
      borderWidth: 0.7,
    })

    let fotoInsertada = false

    if (matriculado.foto_url) {
      try {
        const fotoPrivada = await descargarFotoPrivada(
          matriculado.foto_url,
        )

        if (fotoPrivada) {
          const bytes = new Uint8Array(fotoPrivada)

          const referenciaFoto =
            matriculado.foto_url.toLowerCase()

          let imagen = null

          if (
            referenciaFoto.includes(".png")
          ) {
            imagen = await pdf.embedPng(bytes)
          } else if (
            referenciaFoto.includes(".jpg") ||
            referenciaFoto.includes(".jpeg")
          ) {
            imagen = await pdf.embedJpg(bytes)
          }

          if (imagen) {
            /*
              Reproduce el efecto "object-cover"
              usado en la credencial web RENACLI:
              llena todo el marco, mantiene la
              proporción y recorta solo el sobrante.
            */
            const escala = Math.max(
              fotoW / imagen.width,
              fotoH / imagen.height,
            )

            const anchoImagen =
              imagen.width * escala
            const altoImagen =
              imagen.height * escala

            const x =
              fotoX + (fotoW - anchoImagen) / 2
            const y =
              fotoY + (fotoH - altoImagen) / 2

            page.pushOperators(
              pushGraphicsState(),
              rectangle(
                fotoX,
                fotoY,
                fotoW,
                fotoH,
              ),
              clip(),
              endPath(),
            )

            page.drawImage(imagen, {
              x,
              y,
              width: anchoImagen,
              height: altoImagen,
            })

            page.pushOperators(
              popGraphicsState(),
            )

            fotoInsertada = true
          }
        }
      } catch {
        // Si la foto falla, el PDF se genera sin foto.
      }
    }

    if (!fotoInsertada) {
      page.drawText("FOTO", {
        x: fotoX + 10.5,
        y: fotoY + 20,
        size: 6,
        font: fontBold,
        color: gris,
      })
    }

    page.drawText(nombreCategoria, {
      x: datosX,
      y: 112,
      size: 5.2,
      font: fontBold,
      color: azul,
    })

    const nombreLineas = envolverTextoPorAncho(
      matriculado.apellido_nombre || "Sin nombre",
      fontBold,
      9.4,
      datosW,
      2,
    )

    let nombreY = 100

    for (const linea of nombreLineas) {
      page.drawText(linea, {
        x: datosX,
        y: nombreY,
        size: 9.4,
        font: fontBold,
        color: negro,
      })
      nombreY -= 10
    }

    const yMatricula = nombreLineas.length > 1 ? 73 : 80

    page.drawText("MATRÍCULA", {
      x: datosX,
      y: yMatricula,
      size: 4.8,
      font: fontBold,
      color: gris,
    })

    page.drawText(matriculado.numero_matricula, {
      x: datosX,
      y: yMatricula - 9,
      size: 8.3,
      font: fontBold,
      color: azul,
    })

    page.drawText("MATRÍCULA RENACLI", {
      x: datosX,
      y: yMatricula - 18,
      size: 4.8,
      font: fontBold,
      color: azul,
    })

    const estadoTexto = estadoEfectivo.toUpperCase()

    const estadoColor =
      estadoTexto === "VIGENTE"
        ? verde
        : estadoTexto === "SUSPENDIDA" ||
          estadoTexto === "SUSPENDIDO" ||
          estadoTexto === "VENCIDA" ||
          estadoTexto === "VENCIDO" ||
          estadoTexto === "BAJA" ||
          estadoTexto === "BAJA_DEFINITIVA"
        ? rojo
        : negro

    page.drawText("ESTADO", {
      x: datosX + 60,
      y: yMatricula,
      size: 4.8,
      font: fontBold,
      color: gris,
    })

    page.drawText(
      recortarTextoPorAncho(
        estadoTexto.replace(/_/g, " "),
        fontBold,
        6.8,
        47,
      ),
      {
        x: datosX + 60,
        y: yMatricula - 8.5,
        size: 6.8,
        font: fontBold,
        color: estadoColor,
      },
    )

    const especialidad =
      matriculado.especialidad || "No informada"

    page.drawText("ESPECIALIDAD", {
      x: datosX,
      y: 45,
      size: 4.8,
      font: fontBold,
      color: gris,
    })

    const especialidadLineas = envolverTextoPorAncho(
      especialidad,
      fontRegular,
      5.5,
      datosW,
      2,
    )

    let especialidadY = 37

    for (const linea of especialidadLineas) {
      page.drawText(linea, {
        x: datosX,
        y: especialidadY,
        size: 5.5,
        font: fontRegular,
        color: negro,
      })
      especialidadY -= 6.5
    }

    page.drawText("EMISIÓN", {
      x: datosX,
      y: 25,
      size: 4.8,
      font: fontBold,
      color: gris,
    })

    page.drawText(
      formatearFecha(fechaEmisionCredencial),
      {
        x: datosX,
        y: 16,
        size: 6.3,
        font: fontBold,
        color: negro,
      },
    )

    page.drawText("VENCE", {
      x: datosX + 60,
      y: 25,
      size: 4.8,
      font: fontBold,
      color: gris,
    })

    page.drawText(
      formatearFecha(matriculado.fecha_vencimiento),
      {
        x: datosX + 60,
        y: 16,
        size: 6.3,
        font: fontBold,
        color: negro,
      },
    )

    const qrImage = await pdf.embedPng(qrBuffer)

    page.drawRectangle({
      x: qrX - 2,
      y: qrY - 2,
      width: qrW + 4,
      height: qrH + 4,
      color: blanco,
      borderColor: rgb(0.78, 0.81, 0.86),
      borderWidth: 0.7,
    })

    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrW,
      height: qrH,
    })

    page.drawText("VERIFICAR", {
      x: qrX + 10,
      y: qrY - 9,
      size: 5.2,
      font: fontBold,
      color: azul,
    })

    page.drawRectangle({
      x: 6,
      y: 4,
      width: anchoPagina - 12,
      height: 8,
      color: grisClaro,
    })

    page.drawText(
      `SELLO RENACLI · ${codigoDocumento}`,
      {
        x: 8,
        y: 6.3,
        size: 4.2,
        font: fontBold,
        color: azul,
      },
    )

    page.drawText(
      recortarTextoPorAncho(
        `Generado ${generadoEn}`,
        fontRegular,
        3.8,
        78,
      ),
      {
        x: anchoPagina - 84,
        y: 6.4,
        size: 3.8,
        font: fontRegular,
        color: gris,
      },
    )

    // Segunda cara CR80. Se registra junto con el frente y utiliza
    // el mismo código de documento verificable (no se emite otro PDF).
    const dorso = pdf.addPage([anchoPagina, altoPagina])
    const institucional = rgb(0.07, 0.12, 0.31)
    const cian = rgb(0.30, 0.74, 0.95)
    dorso.drawRectangle({x:0,y:0,width:anchoPagina,height:altoPagina,color:institucional})
    dorso.drawRectangle({x:0,y:0,width:anchoPagina,height:20,color:rgb(0.04,0.08,0.21)})
    dorso.drawImage(logoOficial,{x:9,y:altoPagina-7-logoH,width:logoW,height:logoH})
    dorso.drawText("VERIFICACIÓN",{x:anchoPagina-67,y:altoPagina-18,size:6.4,font:fontBold,color:blanco})
    dorso.drawLine({start:{x:9,y:altoPagina-33},end:{x:anchoPagina-9,y:altoPagina-33},thickness:0.8,color:cian})
    dorso.drawText("CREDENCIAL PERSONAL",{x:10,y:altoPagina-48,size:7.6,font:fontBold,color:cian})
    const leyenda = [
      "Esta credencial es personal e intransferible.",
      "La validez y el estado actualizado deben",
      "comprobarse mediante el código QR.",
      "",
      "La matrícula acredita el registro en RENACLI.",
      "No sustituye habilitaciones exigidas",
      "por la normativa aplicable.",
    ]
    leyenda.forEach((linea,i)=>{if(linea)dorso.drawText(linea,{x:10,y:altoPagina-59-i*8,size:5.9,font:fontRegular,color:blanco})})
    dorso.drawText(matriculado.numero_matricula,{x:10,y:30,size:10,font:fontBold,color:blanco})
    const qrDorso = 72
    const qrDorsoX = anchoPagina-qrDorso-9
    dorso.drawRectangle({x:qrDorsoX-2,y:39,width:qrDorso+4,height:qrDorso+4,color:blanco})
    dorso.drawImage(qrImage,{x:qrDorsoX,y:41,width:qrDorso,height:qrDorso})
    const escanear = "ESCANEÁ PARA VERIFICAR"
    dorso.drawText(escanear,{x:qrDorsoX+(qrDorso-fontBold.widthOfTextAtSize(escanear,5.1))/2,y:31,size:5.1,font:fontBold,color:blanco})
    const sitio = "www.renacli.com.ar"
    dorso.drawText(sitio,{x:10,y:7,size:7.5,font:fontBold,color:blanco})
    const selloDorso = codigoDocumento
    dorso.drawText(selloDorso,{x:anchoPagina-9-fontRegular.widthOfTextAtSize(selloDorso,5.0),y:8,size:5.0,font:fontRegular,color:blanco})

    const pdfBytes = await pdf.save()
    if(automatico){
      const ruta="documentos/"+matriculado.id+"/v2-"+codigoDocumento+".pdf"
      const {error:subida}=await supabase.storage.from("credenciales-pdf").upload(ruta,Buffer.from(pdfBytes),{contentType:"application/pdf",cacheControl:"0",upsert:false})
      if(subida)return NextResponse.json({error:"No se pudo guardar el documento."},{status:503})
      const {data:resultado,error:registro}=await supabase.rpc("renacli_registrar_pdf_automatico",{p_id:matriculado.id,p_codigo:codigoDocumento,p_matricula:matriculado.numero_matricula,p_nombre:matriculado.apellido_nombre||"Sin nombre",p_emision:fechaEmisionCredencial||null,p_vencimiento:matriculado.fecha_vencimiento,p_categoria:categoriaTecnica,p_qr:codigo,p_firma:firmaCompleta,p_generado:generadoEnIso,p_ruta:ruta,p_anterior:anterior})
      if(registro){
        // If the RPC response was lost, do not delete bytes that may already be registered.
        return NextResponse.json({error:"No se pudo confirmar el registro. Volvé a consultar."},{status:503})
      }
      if(resultado===codigoDocumento)return new NextResponse(Buffer.from(pdfBytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Credencial-RENACLI-'+codigoDocumento+'.pdf"',"Cache-Control":"private, no-store","X-RENACLI-Document-Code":codigoDocumento}})
      await supabase.storage.from("credenciales-pdf").remove([ruta])
      if(typeof resultado==="string"&&/^RPDF-[A-F0-9]{16}$/.test(resultado)){
        const {data:d}=await supabase.from("documentos_pdf_renacli").select("pdf_path").eq("matriculado_id",matriculadoId).eq("codigo_documento",resultado).eq("activo",true).is("verificado_en",null).maybeSingle()
        if(d?.pdf_path)return entregarGuardado(d.pdf_path,resultado)
      }
      return NextResponse.json({error:"El estado del documento cambió. Actualizá la credencial."},{status:409})
    }

    /*
      Registramos cada PDF emitido antes de entregarlo.
      Si el registro falla, el documento no se descarga.
    */
    const {
      error: errorRegistroDocumento,
    } = await supabase.rpc(
      "registrar_nuevo_pdf_renacli",
      {
        p_matriculado_id: matriculado.id,
        p_codigo_documento: codigoDocumento,
        p_numero_matricula: matriculado.numero_matricula,
        p_apellido_nombre:
          matriculado.apellido_nombre || "Sin nombre",
        p_estado: estadoEfectivo,
        p_fecha_emision:
          fechaEmisionCredencial || null,
        p_fecha_vencimiento:
          matriculado.fecha_vencimiento || null,
        p_codigo_qr: codigo,
        p_firma_hmac: firmaCompleta,
        p_generado_en: generadoEnIso,
      },
    )

    if (errorRegistroDocumento) {
      console.error(
        "Error registrando PDF RENACLI:",
        errorRegistroDocumento,
      )

      return NextResponse.json(
        {
          error:
            "No se pudo registrar el documento PDF en RENACLI.",
        },
        { status: 500 },
      )
    }

    /*
      Guardamos una copia privada e independiente por código de documento.
      Nunca sobrescribimos un PDF anterior.
    */
    const pdfPathAdministrador =
      `documentos/${matriculado.id}/v2-${codigoDocumento}.pdf`

    const {
      error: errorUploadAdministrador,
    } = await supabase.storage
      .from("credenciales-pdf")
      .upload(
        pdfPathAdministrador,
        Buffer.from(pdfBytes),
        {
          contentType: "application/pdf",
          cacheControl: "0",
          upsert: false,
        },
      )

    if (errorUploadAdministrador) {
      console.error(
        "Error guardando PDF vigente para Administración:",
        errorUploadAdministrador,
      )

      return NextResponse.json(
        {
          error:
            "El PDF fue registrado, pero no se pudo guardar como PDF vigente.",
        },
        { status: 500 },
      )
    }

    const {
      error: errorActualizarPath,
    } = await supabase
      .from("documentos_pdf_renacli")
      .update({
        pdf_path: pdfPathAdministrador,
      })
      .eq("matriculado_id", matriculado.id)
      .eq("codigo_documento", codigoDocumento)
      .eq("activo", true)

    if (errorActualizarPath) {
      console.error(
        "Error vinculando PDF vigente con su registro:",
        errorActualizarPath,
      )

      await supabase.storage
        .from("credenciales-pdf")
        .remove([pdfPathAdministrador])

      return NextResponse.json(
        {
          error:
            "El PDF fue generado, pero no se pudo vincular con su registro vigente.",
        },
        { status: 500 },
      )
    }

    const nombreSeguro = matriculado.numero_matricula.replace(
      /[^A-Za-z0-9_-]/g,
      "_",
    )

    if (guardarSolicitud) {
      const pdfPath =
        `solicitudes/${matriculado.id}/${codigoDocumento}.pdf`

      const { error: errorUpload } = await supabase.storage
        .from("credenciales-pdf")
        .upload(pdfPath, Buffer.from(pdfBytes), {
          contentType: "application/pdf",
          cacheControl: "0",
          upsert: false,
        })

      if (errorUpload) {
        console.error("Error guardando PDF solicitado:", errorUpload)

        return NextResponse.json(
          { error: "El PDF fue generado, pero no se pudo guardar para el técnico." },
          { status: 500 },
        )
      }

      const aprobadoEn = new Date().toISOString()

      const { data: solicitudActualizada, error: errorSolicitud } =
        await supabase
          .from("solicitudes_credencial_pdf")
          .update({
            estado: "disponible",
            categoria_tecnica: categoriaTecnica,
            pdf_path: pdfPath,
            codigo_documento: codigoDocumento,
            aprobado_en: aprobadoEn,
            entregado_en: null,
          })
          .eq("matriculado_id", matriculado.id)
          .eq("estado", "solicitada")
          .select("matriculado_id")
          .maybeSingle()

      if (errorSolicitud || !solicitudActualizada) {
        console.error(
          "Error actualizando solicitud PDF:",
          errorSolicitud,
        )

        await supabase.storage
          .from("credenciales-pdf")
          .remove([pdfPath])

        return NextResponse.json(
          { error: "No se pudo aprobar la solicitud PDF." },
          { status: 500 },
        )
      }

      return NextResponse.json({
        ok: true,
        mensaje: "PDF aprobado y disponible para el técnico.",
        codigoDocumento,
      })
    }

    return new NextResponse(
      Buffer.from(pdfBytes),
      {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            `attachment; filename="Credencial-RENACLI-${nombreSeguro}.pdf"`,
          "Cache-Control": "private, no-store, max-age=0",
          "X-RENACLI-Document-Code": codigoDocumento,
        },
      },
    )
  } catch (error) {
    console.error(
      "Error generando PDF RENACLI:",
      error,
    )

    return NextResponse.json(
      {
        error:
          "No se pudo generar el PDF de la credencial.",
      },
      { status: 500 },
    )
  }
}
