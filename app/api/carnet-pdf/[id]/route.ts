import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import QRCode from "qrcode"
import { COLORES_CREDENCIAL, esColorCredencial, esAnioCredencial } from "@/lib/diseno-credencial"
import sharp from "sharp"
import fontkit from "@pdf-lib/fontkit"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { descargarFotoPrivada } from "@/lib/fotos"
import {
  PDFDocument,
  PDFFont,
  PDFPage,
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
    const vistaPrevia = query.get("vista") === "1"
    const caraVista = vistaPrevia ? query.get("cara") : null
    const exportarImagenes = query.get("imagenes")==="1"
    const lote=query.get("lote")==="1"
    if(lote&&(request.method!=="POST"||request.headers.get("x-renacli-lote")!=="confirmar"||!exportarImagenes||automatico||vistaPrevia||query.get("solicitud")==="1"))return NextResponse.json({error:"Se requiere confirmación del administrador."},{status:400})
    if(exportarImagenes&&(automatico||vistaPrevia||query.get("solicitud")==="1"))return NextResponse.json({error:"Modo de impresión incompatible."},{status:400})
    const capturarSvg=!!caraVista||exportarImagenes
    if(caraVista && caraVista!=="1" && caraVista!=="2") return NextResponse.json({error:"Cara inválida."},{status:400})
    if(vistaPrevia && (automatico || query.get("solicitud")==="1")){
      return NextResponse.json({error:"Modo de vista previa incompatible."},{status:400})
    }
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
    const {data:disenoGuardado,error:errorDiseno}=await supabase.from("renacli_diseno_credencial").select("anio,color,version").eq("id",1).single()
    if(errorDiseno||!disenoGuardado||!esAnioCredencial(disenoGuardado.anio)||!esColorCredencial(disenoGuardado.color))return NextResponse.json({error:"No se pudo consultar el diseño vigente."},{status:503})
    let diseno={anio:disenoGuardado.anio,color:disenoGuardado.color,version:Number(disenoGuardado.version)}
    if(vistaPrevia&&query.has("disenoAnio")){
      const anio=query.get("disenoAnio")==="ninguno"?null:Number(query.get("disenoAnio"))
      const color=query.get("disenoColor")
      if(!esAnioCredencial(anio)||!esColorCredencial(color))return NextResponse.json({error:"Diseño no válido."},{status:400})
      diseno={...diseno,anio,color}
    }
    let previoImpresion:string|null=null
    if(exportarImagenes){
      const {data:previo,error:ep}=await supabase.from("documentos_pdf_renacli").select("codigo_documento,diseno_version").eq("matriculado_id",matriculadoId).eq("activo",true).order("generado_en",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle()
      if(ep)return NextResponse.json({error:"No se pudo comprobar el documento anterior."},{status:503})
      previoImpresion=previo?.codigo_documento??null
      if(lote){
        if(query.get("version")!==String(diseno.version)||(query.get("previo")||null)!==previoImpresion)return NextResponse.json({error:"El diseño o el documento cambió. Actualizá el listado."},{status:409})
        if(previo?.diseno_version===diseno.version)return NextResponse.json({ok:true,omitida:true,codigoDocumento:previoImpresion})
      }
    }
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

    // La vista no obtiene ni genera códigos privados: no emite ningún documento.
    let codigo = ""
    if(!vistaPrevia){
      const {data:codigoData,error:errorCodigo}=await supabase.rpc("obtener_codigo_qr_actual",{p_matriculado_id:matriculadoId})
      if(errorCodigo||!codigoData?.length||!codigoData[0].codigo_verificacion){
        return NextResponse.json({error:"No se pudo obtener el código QR."},{status:404})
      }
      codigo=String(codigoData[0].codigo_verificacion)
    }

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
      ...(diseno.anio===null?[]:[`diseno=${diseno.anio}:${diseno.color}:${diseno.version}`]),
    ].join("|")

    const firmaCompleta = vistaPrevia ? "" : crearSello(payloadFirma)
    const codigoDocumento = vistaPrevia ? "VISTA PREVIA - SIN VALIDEZ" : `RPDF-${firmaCompleta.slice(0, 16)}`

    /*
      El QR frontal M abre la ficha de la matrícula mediante el código
      histórico asociado a esta emisión. La ficha conserva un enlace a
      la verificación independiente del documento PDF.
    */
    const urlVerificacionMatricula =
      vistaPrevia
        ? `${baseUrl}/matriculado/${encodeURIComponent(matriculado.numero_matricula)}`
        : `https://www.renacli.com.ar/c/${encodeURIComponent(codigoDocumento)}`

    const urlValoracion = `https://www.renacli.com.ar/c/${encodeURIComponent(matriculado.numero_matricula)}`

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

    // Formato CR80 / ID-1: 85,60 mm x 53,98 mm.
    const MM = 72 / 25.4
    const anchoPagina = 85.6 * MM
    const altoPagina = 53.98 * MM

    let page = pdf.addPage([anchoPagina, altoPagina])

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


    // Las dos bases JPG proceden del diseño aprobado por administración.
    // No contienen datos, fotos ni QR de ejemplo. Se usan exactamente las
    // mismas bases y posiciones en el PDF y en la vista previa SVG.
    const W=anchoPagina,H=altoPagina
    const celeste=rgb(.67,.88,1)
    const tinta=rgb(.025,.11,.29)
    const PX=W/1011,PY=H/638
    const X=(v:number)=>v*PX
    const Y=(v:number)=>H-v*PY
    const recursosVista = new Map<object,{src:string;recorte?:string}>()
    const [bytesFrente,bytesDorso]=await Promise.all([
      readFile(join(process.cwd(),"lib/credencial-assets/frente.jpg")),
      readFile(join(process.cwd(),"lib/credencial-assets/dorso.jpg"))
    ])
    const [fondoFrente,fondoDorso]=await Promise.all([pdf.embedJpg(bytesFrente),pdf.embedJpg(bytesDorso)])
    if(capturarSvg){
      recursosVista.set(fondoFrente,{src:"data:image/jpeg;base64,"+bytesFrente.toString("base64")})
      recursosVista.set(fondoDorso,{src:"data:image/jpeg;base64,"+bytesDorso.toString("base64")})
    }
    // El logo sigue siendo el oficial registrado en la identidad visual.
    const identidad=supabase.storage.from("fotos-matriculados")
    const {data:archivosLogo}=await identidad.list("identidad-visual",{limit:100,sortBy:{column:"name",order:"desc"}})
    const archivoLogo=archivosLogo?.find(a=>a.name.startsWith("logo-")&&a.name.endsWith(".png")&&a.name!=="logo-actual.png")
    const {data:logoBlob,error:logoError}=await identidad.download(archivoLogo?"identidad-visual/"+archivoLogo.name:"identidad-visual/logo-actual.png")
    if(logoError||!logoBlob)return NextResponse.json({error:"No se pudo recuperar el logo institucional oficial."},{status:503})
    const bytesLogo=await logoBlob.arrayBuffer()
    const logoOficial=await pdf.embedPng(bytesLogo)
    if(capturarSvg)recursosVista.set(logoOficial,{src:"data:image/png;base64,"+Buffer.from(bytesLogo).toString("base64")})

    // Vista vectorial: reproduce las mismas operaciones de dibujo del PDF,
    // sin depender del visor PDF del navegador ni de sus barras de desplazamiento.
    const svgCaras: string[][]=[[],[]]
    // No depender de Arial/Helvetica instaladas en el servidor. Arimo es
    // una fuente libre compatible métricamente; los contornos se convierten
    // a paths antes de rasterizar, incluyendo los caracteres acentuados.
    // Usar las mismas posiciones y anchuras que las fuentes PDF.
    const fuenteArimo=capturarSvg?fontkit.create(await readFile(join(process.cwd(),"lib/credencial-assets/arimo.ttf"))):null
    const contornosRegular=fuenteArimo?(fuenteArimo as any).getVariation({wght:400}):null
    const contornosBold=fuenteArimo?(fuenteArimo as any).getVariation({wght:700}):null
    function textoComoTrazados(valor:string,z:any){
      const negrita=z.font===fontBold
      const f=negrita?contornosBold:contornosRegular
      if(!f)throw new Error("Fuente de impresión no disponible")
      const run=f.layout(valor)
      if(run.glyphs.some((g:any)=>g.id===0))throw new Error("Carácter de impresión no disponible")
      const avance=run.positions.reduce((a:number,pos:any)=>a+pos.xAdvance,0)
      const anchoPdf=(negrita?fontBold:fontRegular).widthOfTextAtSize(valor,z.size)
      const sy=z.size/f.unitsPerEm
      const sx=avance>0?anchoPdf/avance:sy
      let x=0,y=0
      const paths:string[]=[]
      for(let i=0;i<run.glyphs.length;i++){
        const glyph=run.glyphs[i],pos=run.positions[i]
        const d=glyph.path.toSVG()
        if(d)paths.push('<path d="'+xml(d)+'" transform="translate('+(x+pos.xOffset)+' '+(y+pos.yOffset)+')"/>')
        x+=pos.xAdvance
        y+=pos.yAdvance
      }
      return '<g fill="'+colorSvg(z.color)+'" transform="translate('+z.x+' '+(H-z.y)+') scale('+sx+' '+(-sy)+')">'+paths.join("")+'</g>'
    }
    function xml(v:unknown){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}
    function colorSvg(c?:{red:number;green:number;blue:number}){
      return c ? "rgb("+[c.red,c.green,c.blue].map(n=>Math.round(n*255)).join(",")+")" : "none"
    }
    function caraVectorial(original:PDFPage,indice:number):PDFPage{
      if(!capturarSvg) return original
      const out=svgCaras[indice]
      return new Proxy(original,{
        get(target,key){
          const fn=Reflect.get(target,key,target)
          if(typeof fn!=="function") return fn
          return (...args:any[])=>{
            const o=args[0]??{}
            if(key==="drawRectangle"){
              out.push('<rect x="'+(o.x??0)+'" y="'+(H-(o.y??0)-o.height)+'" width="'+o.width+'" height="'+o.height+'" fill="'+colorSvg(o.color)+'" stroke="'+colorSvg(o.borderColor)+'" stroke-width="'+(o.borderWidth??0)+'"/>')
            }else if(key==="drawSvgPath"){
              const z=args[1]??{}
              out.push('<path d="'+xml(args[0])+'" transform="translate('+(z.x??0)+' '+(H-(z.y??0))+') scale('+(z.scale??1)+')" fill="'+colorSvg(z.color)+'" stroke="'+colorSvg(z.borderColor)+'" stroke-width="'+(z.borderWidth??0)+'"/>')
            }else if(key==="drawCircle"){
              out.push('<circle cx="'+o.x+'" cy="'+(H-o.y)+'" r="'+o.size+'" fill="'+colorSvg(o.color)+'" stroke="'+colorSvg(o.borderColor)+'" stroke-width="'+(o.borderWidth??0)+'"/>')
            }else if(key==="drawLine"){
              out.push('<line x1="'+o.start.x+'" y1="'+(H-o.start.y)+'" x2="'+o.end.x+'" y2="'+(H-o.end.y)+'" stroke="'+colorSvg(o.color)+'" stroke-width="'+(o.thickness??1)+'"/>')
            }else if(key==="drawText"){
              const z=args[1]??{}
              out.push(textoComoTrazados(String(args[0]),z))
            }else if(key==="drawImage"){
              const recurso=recursosVista.get(args[0])
              const z=args[1]??{}
              if(recurso)out.push('<image href="'+xml(recurso.src)+'" x="'+z.x+'" y="'+(H-z.y-z.height)+'" width="'+z.width+'" height="'+z.height+'" preserveAspectRatio="none"'+(recurso.recorte?' clip-path="url(#'+recurso.recorte+')"':'')+'/>')
            }
            return fn.apply(target,args)
          }
        }
      })
    }
    page=caraVectorial(page,0)

    // Coordenadas de diseño sobre el lienzo original de 1011 x 638 px.
    // Las dimensiones físicas siguen siendo 85,60 x 53,98 mm.
    function rect(p:PDFPage,x:number,top:number,w:number,h:number,color:ReturnType<typeof rgb>){
      p.drawRectangle({x:X(x),y:Y(top+h),width:X(w),height:h*PY,color})
    }
    function round(p:PDFPage,x:number,top:number,w:number,h:number,r:number,color:ReturnType<typeof rgb>){
      const a=X(x),b=X(x+w),t=top*PY,z=(top+h)*PY,rx=X(r),ry=r*PY
      const d=`M ${a+rx} ${t} H ${b-rx} Q ${b} ${t} ${b} ${t+ry} V ${z-ry} Q ${b} ${z} ${b-rx} ${z} H ${a+rx} Q ${a} ${z} ${a} ${z-ry} V ${t+ry} Q ${a} ${t} ${a+rx} ${t} Z`
      p.drawSvgPath(d,{x:0,y:H,color})
    }
    function limpio(v:unknown){
      return String(v??"").normalize("NFC").replace(/[\r\n\t]+/g," ").replace(/[^\x20-\x7e\xa0-\xff\u20ac\u2013\u2014\u2018\u2019\u201c\u201d]/g,"").trim()
    }
    function ancho(txt:string,fs:number,bold=true){
      return (bold?fontBold:fontRegular).widthOfTextAtSize(txt,fs*PX)/PX
    }
    function linea(p:PDFPage,value:unknown,x:number,baseline:number,fs:number,maxW:number,color=tinta,bold=true,align:"left"|"center"="left"){
      let txt=limpio(value)
      if(!txt)return
      // Ajuste proporcional antes de recurrir al recorte.
      const tam=Math.min(fs,fs*maxW/Math.max(1,ancho(txt,fs,bold)))
      const offset=align==="center"?(maxW-ancho(txt,tam,bold))/2:0
      p.drawText(txt,{x:X(x+Math.max(0,offset)),y:Y(baseline),size:tam*PX,font:bold?fontBold:fontRegular,color})
    }
    function bloque(p:PDFPage,value:unknown,x:number,top:number,w:number,h:number,maxSize:number,maxLines:number,color=tinta,bold=true){
      const txt=limpio(value)
      if(!txt)return
      let fs=maxSize,lines:string[]=[]
      for(;fs>=12;fs-=1){
        lines=[]
        let actual=""
        for(const palabra of txt.split(/\s+/)){
          const siguiente=actual?actual+" "+palabra:palabra
          if(actual&&ancho(siguiente,fs,bold)>w){lines.push(actual);actual=palabra}
          else actual=siguiente
        }
        if(actual)lines.push(actual)
        if(lines.length<=maxLines&&lines.every(l=>ancho(l,fs,bold)<=w)&&lines.length*fs*1.12<=h)break
      }
      fs=Math.max(12,fs)
      if(lines.length>maxLines){lines=lines.slice(0,maxLines);lines[maxLines-1]+="..."}
      const leading=fs*1.12
      const first=top+(h-lines.length*leading)/2+fs*.89
      lines.forEach((l,i)=>linea(p,l,x,first+i*leading,fs,w,color,bold))
    }
    function base(p:PDFPage,fondo:typeof fondoFrente){
      p.drawImage(fondo,{x:0,y:0,width:W,height:H})
      // Logo oficial, completo y proporcionado, sin recrear letras.
      const escala=Math.min(X(620)/logoOficial.width,153*PY/logoOficial.height)
      const lw=logoOficial.width*escala,lh=logoOficial.height*escala
      p.drawImage(logoOficial,{x:X(43)+(X(620)-lw)/2,y:Y(10)-(153*PY+lh)/2,width:lw,height:lh})
    }
    async function qrMarcado(p:PDFPage,url:string,letra:string,x:number,top:number,tam:number){
      const qr=QRCode.create(url,{errorCorrectionLevel:"H"})
      const bytesQr=await QRCode.toBuffer(url,{width:1000,margin:4,errorCorrectionLevel:"H",type:"png"})
      const imagen=await pdf.embedPng(bytesQr)
      if(capturarSvg)recursosVista.set(imagen,{src:"data:image/png;base64,"+bytesQr.toString("base64")})
      const size=X(tam),xx=X(x),yy=Y(top)-size
      p.drawImage(imagen,{x:xx,y:yy,width:size,height:size})
      // Zona de silencio intacta y marca central moderada.
      const mod=size/(qr.modules.size+8)
      const lado=(qr.modules.size<=41?9:5)*mod
      const cx=xx+size/2,cy=yy+size/2
      p.drawRectangle({x:cx-lado/2,y:cy-lado/2,width:lado,height:lado,color:blanco})
      const d=lado*.80
      round(p,(cx-d/2)/PX,(H-cy-d/2)/PY,d/PX,d/PY,d/PX*.13,rgb(.015,.19,.43))
      const fs=lado*.67
      p.drawText(letra,{x:cx-fontBold.widthOfTextAtSize(letra,fs)/2,y:cy-fs*.35,size:fs,font:fontBold,color:blanco})
    }

    base(page,fondoFrente)
    // Marco de la imagen: x=20..268, y=188..516.
    // Marco con margen interno fino de aproximadamente 0,85 mm.
    // Foto ampliada proporcionalmente, sin recortar ni deformar.
    const fotoX=X(30),fotoY=Y(506),fotoW=X(228),fotoH=308*PY
    let fotoInsertada=false
    if(matriculado.foto_url){
      try{
        const fotoPrivada=await descargarFotoPrivada(matriculado.foto_url)
        if(fotoPrivada){
          const bytes=new Uint8Array(fotoPrivada)
          const esPNG=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71
          const esJPG=bytes[0]===255&&bytes[1]===216
          const imagen=esPNG?await pdf.embedPng(bytes):esJPG?await pdf.embedJpg(bytes):null
          if(imagen){
            if(capturarSvg)recursosVista.set(imagen,{src:"data:image/"+(esPNG?"png":"jpeg")+";base64,"+Buffer.from(bytes).toString("base64")})
            const escala=Math.min(fotoW/imagen.width,fotoH/imagen.height)
            const w=imagen.width*escala,h=imagen.height*escala
            page.drawImage(imagen,{x:fotoX+(fotoW-w)/2,y:fotoY+(fotoH-h)/2,width:w,height:h})
            fotoInsertada=true
          }
        }
      }catch(e){console.error("[RENACLI] No se pudo insertar foto en credencial",e)}
    }
    if(!fotoInsertada)linea(page,"SIN FOTO",30,355,24,228,gris,true,"center")

    bloque(page,String(matriculado.apellido_nombre||"Sin nombre").toUpperCase(),288,201,439,102,46,2)
    linea(page,"MATRÍCULA: "+matriculado.numero_matricula,295,352,34,425,blanco,true,"center")
    linea(page,"CATEGORÍA:",373,410,26,340)
    if(categoriaTecnica!=="base")round(page,371,421,353,49,14,azul)
    linea(page,nombreCategoria,379,455,29,337,blanco,true,"center")
    bloque(page,"ESP. "+(matriculado.especialidad||"Climatización y refrigeración"),285,476,445,48,23,2)

    await qrMarcado(page,urlVerificacionMatricula,"M",753,204,236)
    linea(page,"VERIFICAR",762,471,28,221,blanco,true,"center")
    linea(page,"MATRÍCULA",762,501,28,221,blanco,true,"center")

    const estadoTexto=estadoEfectivo.toUpperCase().replace(/_/g," ")
    if(estadoTexto!=="VIGENTE")round(page,24,563,302,60,22,rojo)
    linea(page,estadoTexto,estadoTexto==="VIGENTE"?110:34,601,36,estadoTexto==="VIGENTE"?205:282,blanco,true,"center")
    linea(page,"Inscripto: "+formatearFecha(matriculado.fecha_emision),363,597,27,291,blanco,true,"center")
    linea(page,"Vencimiento: "+formatearFecha(matriculado.fecha_vencimiento),681,597,27,302,blanco,true,"center")

    const dorso=caraVectorial(pdf.addPage([W,H]),1)
    base(dorso,fondoDorso)
    bloque(dorso,"Esta credencial es personal e intransferible.",136,200,468,86,34,2,tinta,false)
    bloque(dorso,"Acredita la inscripción del titular en el registro RENACLI.",136,296,468,104,31,3,tinta,false)
    bloque(dorso,"Tu opinión contribuye a mejorar la calidad del servicio técnico.",136,410,468,105,32,3,tinta,true)
    linea(dorso,"No sustituye habilitaciones exigidas por ley.",36,535,17,580,gris,false)
    await qrMarcado(dorso,urlValoracion,"R",696,203,238)
    linea(dorso,"VALORÁ",683,477,29,265,blanco,true,"center")
    linea(dorso,"A ESTE TÉCNICO",683,507,29,265,blanco,true,"center")
    linea(dorso,"www.renacli.com.ar",280,600,44,540,blanco,true,"center")
    linea(dorso,matriculado.numero_matricula+"  |  "+codigoDocumento,280,620,15,540,celeste,true,"center")
    // Distintivo anual optativo, sin modificar la bandera, categoría, foto,
    // QR ni fecha de vencimiento. El color no implica vigencia por sí solo.
    if(diseno.anio!==null){
      const hex=COLORES_CREDENCIAL[diseno.color]
      const colorAnual=rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255)
      for(const p of [page,dorso]){
        rect(p,0,164,1011,22,colorAnual)
        linea(p,"EDICIÓN "+diseno.anio,260,181,18,491,blanco,true,"center")
      }
    }
    function svgCara(indice:number){
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="1011" height="638" role="img"><defs><clipPath id="foto"><rect x="'+fotoX+'" y="'+(H-fotoY-fotoH)+'" width="'+fotoW+'" height="'+fotoH+'"/></clipPath></defs>'+svgCaras[indice].join("")+'</svg>'
    }
    if(vistaPrevia){
      // Se conserva la marca de seguridad dentro del área impresa.
      linea(page,"VISTA PREVIA - SIN VALIDEZ",365,619,12,289,celeste,true,"center")
    }
    if(vistaPrevia){
      if(caraVista){
        const svg=svgCara(Number(caraVista)-1)
        return new NextResponse(svg,{headers:{"Content-Type":"image/svg+xml; charset=utf-8","Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; img-src data:; style-src 'none'; sandbox"}})
      }
      // Salida anterior a cualquier registro, anulación o almacenamiento del PDF.
      pdf.setTitle("Vista previa RENACLI - no válida como credencial")
      pdf.setSubject("Vista previa administrativa sin emisión")
      return new NextResponse(Buffer.from(await pdf.save()),{
        headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="Vista-previa-RENACLI.pdf"',"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}
      })
    }
    // Renderizar las dos caras antes de emitir el documento, con el mismo
    // código RPDF y QR que el PDF. No se generan documentos independientes.
    const imagenesImpresion:{cara:string;formato:"jpg"|"png";bytes:Buffer}[]=[]
    if(exportarImagenes){
      for(const [indice,cara] of ["frente","dorso"].entries()){
        const svg=svgCara(indice)
        if(/<text\b/.test(svg)||!svg.includes("<path"))throw new Error("La imagen no contiene contornos de texto.")
        const baseImagen=sharp(Buffer.from(svg)).resize(1011,638,{fit:"fill"}).flatten({background:"#ffffff"}).toColourspace("srgb")
        const [jpg,png]=await Promise.all([
          baseImagen.clone().jpeg({quality:100,chromaSubsampling:"4:4:4"}).withMetadata({density:300}).toBuffer(),
          baseImagen.clone().png({compressionLevel:9}).withMetadata({density:300}).toBuffer()
        ])
        imagenesImpresion.push({cara,formato:"jpg",bytes:jpg},{cara,formato:"png",bytes:png})
      }
    }
    const pdfBytes = await pdf.save()
    if(exportarImagenes){
      // Guardar las cinco piezas antes de cambiar el registro. En caso de
      // fallo previo al registro, la credencial anterior sigue vigente.
      const ruta=`documentos/${matriculado.id}/v2-${codigoDocumento}.pdf`
      const archivos=[{ruta,bytes:Buffer.from(pdfBytes),tipo:"application/pdf"},...imagenesImpresion.map(i=>({ruta:`documentos/${matriculado.id}/v2-${codigoDocumento}-impresion-v3-${i.cara}.${i.formato}`,bytes:i.bytes,tipo:i.formato==="jpg"?"image/jpeg":"image/png"}))]
      const subidas=await Promise.allSettled(archivos.map(i=>supabase.storage.from("credenciales-pdf").upload(i.ruta,i.bytes,{contentType:i.tipo,cacheControl:"0",upsert:false})))
      if(!subidas.every(x=>x.status==="fulfilled"&&!x.value.error)){
        await supabase.storage.from("credenciales-pdf").remove(subidas.flatMap((x,i)=>x.status==="fulfilled"&&!x.value.error?[archivos[i].ruta]:[]))
        return NextResponse.json({error:"No se guardaron todos los archivos. Se conserva la credencial anterior."},{status:503})
      }
      const {data:resultado,error:registro}=await supabase.rpc("renacli_registrar_credencial_impresion",{
        p_id:matriculado.id,p_codigo:codigoDocumento,p_matricula:matriculado.numero_matricula,p_nombre:matriculado.apellido_nombre||"Sin nombre",p_emision:fechaEmisionCredencial||null,p_vencimiento:matriculado.fecha_vencimiento,p_categoria:categoriaTecnica,p_qr:codigo,p_firma:firmaCompleta,p_generado:generadoEnIso,p_ruta:ruta,p_version:diseno.version,p_anterior:previoImpresion
      })
      if(registro)return NextResponse.json({error:"No se pudo confirmar el registro. Consultá el estado antes de repetir."},{status:503})
      if(resultado!==codigoDocumento){
        await supabase.storage.from("credenciales-pdf").remove(archivos.map(i=>i.ruta))
        return NextResponse.json({error:"La matrícula, el diseño o el documento cambió. Se conserva la credencial anterior."},{status:409})
      }
      if(lote)return NextResponse.json({ok:true,codigoDocumento},{headers:{"Cache-Control":"private, no-store"}})
      return new NextResponse(Buffer.from(pdfBytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Credencial-RENACLI-'+codigoDocumento+'.pdf"',"Cache-Control":"private, no-store","X-RENACLI-Document-Code":codigoDocumento,"X-RENACLI-Images":"listas"}})
    }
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

    const estadoImagenes="no-solicitadas"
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
          "X-RENACLI-Images": estadoImagenes,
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

export async function POST(request:NextRequest,props:RouteProps){
  if(new URL(request.url).searchParams.get("lote")!=="1")return NextResponse.json({error:"Operación no admitida."},{status:405})
  return GET(request,props)
}
