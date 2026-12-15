import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import QRCode from "qrcode"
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
    ].join("|")

    const firmaCompleta = vistaPrevia ? "" : crearSello(payloadFirma)
    const codigoDocumento = vistaPrevia ? "VISTA PREVIA - SIN VALIDEZ" : `RPDF-${firmaCompleta.slice(0, 16)}`

    /*
      El QR del PDF verifica ESTE documento específico.
      Desde esa página también se puede consultar
      la vigencia actual de la matrícula.
    */
    const urlVerificacionDocumento =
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

    // Mismo logo oficial configurado en /api/identidad/logo.
    const identidad = supabase.storage.from("fotos-matriculados")
    const {data: archivosLogo} = await identidad.list("identidad-visual", {limit:100, sortBy:{column:"name",order:"desc"}})
    const archivoLogo = archivosLogo?.find(a=>a.name.startsWith("logo-") && a.name.endsWith(".png") && a.name!=="logo-actual.png")
    const {data: logoBlob,error: logoError} = await identidad.download(archivoLogo ? "identidad-visual/"+archivoLogo.name : "identidad-visual/logo-actual.png")
    if(logoError || !logoBlob) return NextResponse.json({error:"No se pudo recuperar el logo institucional oficial. Revisá la configuración de identidad."},{status:503})
    const bytesLogo=await logoBlob.arrayBuffer()
    const logoOficial = await pdf.embedPng(bytesLogo)
    const recursosVista = new Map<object,{src:string;recorte?:string}>()
    if(caraVista) recursosVista.set(logoOficial,{src:"data:image/png;base64,"+Buffer.from(bytesLogo).toString("base64")})

    const institucional = azulBase
    const cian = rgb(0.02,0.64,0.89)
    const celeste = rgb(0.52,0.82,0.96)
    const cuerpo = rgb(0.95,0.98,1)
    const W = anchoPagina
    const H = altoPagina
    const encabezado = 42
    const pie = 22

    // Vista vectorial: reproduce las mismas operaciones de dibujo del PDF,
    // sin depender del visor PDF del navegador ni de sus barras de desplazamiento.
    const svgCaras: string[][]=[[],[]]
    function xml(v:unknown){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}
    function colorSvg(c?:{red:number;green:number;blue:number}){
      return c ? "rgb("+[c.red,c.green,c.blue].map(n=>Math.round(n*255)).join(",")+")" : "none"
    }
    function caraVectorial(original:PDFPage,indice:number):PDFPage{
      if(!caraVista) return original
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
              out.push('<text x="'+z.x+'" y="'+(H-z.y)+'" font-family="Arial,Helvetica,sans-serif" font-weight="'+(z.font===fontBold?"700":"400")+'" font-size="'+z.size+'" fill="'+colorSvg(z.color)+'">'+xml(args[0])+'</text>')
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

    function texto(p: PDFPage, value: string, x: number, y: number, size: number, width: number, bold = true, color = institucional){
      const font = bold ? fontBold : fontRegular
      p.drawText(recortarTextoPorAncho(value,font,size,width),{x,y,size,font,color})
    }
    function centrado(p:PDFPage,value:string,x:number,y:number,width:number,size:number,color=blanco){
      const str=recortarTextoPorAncho(value,fontBold,size,width-2)
      p.drawText(str,{x:x+(width-fontBold.widthOfTextAtSize(str,size))/2,y,size,font:fontBold,color})
    }
    // Diseño CR80: curvas vectoriales, logo oficial y bandera ondulada.
    // Los paths usan coordenadas de arriba hacia abajo.
    const azulOscuro=rgb(.025,.08,.23), azulMedio=rgb(.025,.24,.49)
    const azulBrillo=rgb(.02,.42,.72), hielo=rgb(.87,.95,.99)
    function path(p:PDFPage,d:string,color:ReturnType<typeof rgb>){
      p.drawSvgPath(d,{x:0,y:H,color})
    }
    function redondeado(p:PDFPage,x:number,y:number,w:number,h:number,r:number,color:ReturnType<typeof rgb>){
      const t=H-y-h,b=t+h,e=x+w
      path(p,`M ${x+r} ${t} H ${e-r} Q ${e} ${t} ${e} ${t+r} V ${b-r} Q ${e} ${b} ${e-r} ${b} H ${x+r} Q ${x} ${b} ${x} ${b-r} V ${t+r} Q ${x} ${t} ${x+r} ${t} Z`,color)
    }
    function baseTarjeta(p:PDFPage){
      p.drawRectangle({x:0,y:0,width:W,height:H,color:hielo})
      // Cuerpo con degradado suave de celeste a blanco.
      for(let i=0;i<34;i++){
        const t=i/33
        p.drawRectangle({x:0,y:23+i*2.65,width:W,height:2.8,color:rgb(.91+.075*t,.96+.035*t,.99)})
      }
      // Encabezado azul continuo y bandera argentina integrada en una cinta
      // que nace en una curva suave, sin recortes verticales ni superposiciones.
      p.drawRectangle({x:0,y:H-46,width:W,height:46,color:institucional})
      path(p,`M 137 46 C 170 45 179 16 204 5 C 221 -2 233 0 ${W} 0 V 46 Z`,azulMedio)
      path(p,`M 150 46 C 179 44 187 20 208 10 C 225 2 234 2 ${W} 1 V 46 Z`,azulBrillo)
      // Las tres franjas comparten curvas limítrofes; convergen a la izquierda.
      path(p,`M 150 46 C 179 44 187 20 208 10 C 225 2 234 2 ${W} 1 L ${W} 10 C 234 12 225 12 210 20 C 190 30 178 46 150 46 Z`,rgb(.38,.76,.94))
      path(p,`M 150 46 C 178 46 190 30 210 20 C 225 12 234 12 ${W} 10 L ${W} 22 C 234 24 225 24 214 30 C 193 41 177 46 150 46 Z`,blanco)
      path(p,`M 150 46 C 177 46 193 41 214 30 C 225 24 234 24 ${W} 22 L ${W} 33 C 233 36 224 35 214 39 C 193 47 174 46 150 46 Z`,rgb(.38,.76,.94))
      // Sutil reflejo celeste bajo la cinta, sin cruzar la franja blanca.
      path(p,`M 152 46 C 182 46 199 43 217 38 C 230 33 236 35 ${W} 33 V 36 C 235 37 229 37 217 41 C 199 47 176 46 152 46 Z`,rgb(.18,.60,.86))
      // Sol centrado en la franja blanca.
      const sx=225,sy=H-20.5
      const sol=rgb(.81,.47,.06)
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16
        const radio=i%2?3.65:4.45
        p.drawLine({start:{x:sx+Math.cos(a)*2.25,y:sy+Math.sin(a)*2.25},end:{x:sx+Math.cos(a)*radio,y:sy+Math.sin(a)*radio},thickness:.28,color:sol})
      }
      p.drawCircle({x:sx,y:sy,size:2.2,color:rgb(1,.77,.23),borderColor:sol,borderWidth:.32})
      // Logo original, sin recrear ni deformar.
      const escala=Math.min(149/logoOficial.width,43/logoOficial.height)
      const lw=logoOficial.width*escala,lh=logoOficial.height*escala
      p.drawImage(logoOficial,{x:8,y:H-46+(46-lh)/2,width:lw,height:lh})
      p.drawRectangle({x:0,y:H-46.7,width:W,height:1.2,color:cian})
      // Pie oscuro y franjas curvas que evocan el diseño aprobado.
      p.drawRectangle({x:0,y:0,width:W,height:21,color:azulOscuro})
      path(p,`M 0 133 C 55 125 99 139 164 135 C 202 133 227 126 ${W} 114 V 135 C 220 146 193 145 164 144 C 89 138 53 136 0 144 Z`,azulMedio)
      path(p,`M 0 130 C 43 123 91 137 164 132 C 200 130 228 122 ${W} 110 V 119 C 220 132 194 137 164 138 C 89 143 45 128 0 136 Z`,cian)
      path(p,`M 0 128 C 53 125 94 135 164 130 C 205 127 228 119 ${W} 108 V 112 C 223 125 202 132 164 134 C 95 139 49 129 0 132 Z`,celeste)
      // Línea exterior fina, impresión sin márgenes añadidos.
      p.drawRectangle({x:.5,y:.5,width:W-1,height:H-1,borderColor:azulMedio,borderWidth:.65})
    }
    async function qrMarcado(p:PDFPage,url:string,letra:string,x:number,y:number,ancho:number){
      const qr=QRCode.create(url,{errorCorrectionLevel:"H"})
      const bytesQr=await QRCode.toBuffer(url,{width:900,margin:4,errorCorrectionLevel:"H",type:"png"})
      const imagen=await pdf.embedPng(bytesQr)
      if(caraVista) recursosVista.set(imagen,{src:"data:image/png;base64,"+bytesQr.toString("base64")})
      redondeado(p,x-2,y-2,ancho+4,ancho+4,4,celeste)
      redondeado(p,x-1,y-1,ancho+2,ancho+2,3,blanco)
      p.drawImage(imagen,{x,y,width:ancho,height:ancho})
      // Marca central pequeña. Conserva los patrones de localización y zona de silencio.
      const modulo=ancho/(qr.modules.size+8)
      const lado=(qr.modules.size<=41?9:5)*modulo,centroX=x+ancho/2,centroY=y+ancho/2
      p.drawRectangle({x:centroX-lado/2,y:centroY-lado/2,width:lado,height:lado,color:blanco})
      redondeado(p,centroX-lado*.4,centroY-lado*.4,lado*.8,lado*.8,lado*.13,azulMedio)
      const fs=lado*.69
      p.drawText(letra,{x:centroX-fontBold.widthOfTextAtSize(letra,fs)/2,y:centroY-fs*.36,size:fs,font:fontBold,color:blanco})
    }
    baseTarjeta(page)
    const fotoX=8,fotoY=31,fotoW=53,fotoH=73
    redondeado(page,fotoX-2,fotoY-2,fotoW+4,fotoH+4,5,azulMedio)
    redondeado(page,fotoX-1,fotoY-1,fotoW+2,fotoH+2,4,blanco)
    page.drawRectangle({x:fotoX,y:fotoY,width:fotoW,height:fotoH,color:grisClaro})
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
            if(caraVista) recursosVista.set(imagen,{src:"data:image/"+(referenciaFoto.includes(".png")?"png":"jpeg")+";base64,"+Buffer.from(bytes).toString("base64"),recorte:"foto"})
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
      page.drawText("SIN FOTO", {
        x: fotoX + 8,
        y: fotoY + fotoH/2,
        size: 6,
        font: fontBold,
        color: gris,
      })
    }


    const dx=65,dw=106
    const nombre=String(matriculado.apellido_nombre||"Sin nombre").toUpperCase()
    const nombreLineas=envolverTextoPorAncho(nombre,fontBold,10,dw,2)
    nombreLineas.forEach((linea,i)=>texto(page,linea,dx,99-i*11,10,dw))
    redondeado(page,dx,68,dw,12,3,azulMedio)
    centrado(page,"MATRÍCULA: "+matriculado.numero_matricula,dx,71.1,dw,8)
    texto(page,"CATEGORÍA:",dx,59,5.5,dw)
    redondeado(page,dx,45,dw,11,3,categoriaTecnica==="base"?azulBrillo:azul)
    centrado(page,nombreCategoria,dx,48,dw,7.3)
    const especialidadLineas=envolverTextoPorAncho("ESP. "+(matriculado.especialidad||"Climatización y refrigeración"),fontBold,5.8,dw,2)
    especialidadLineas.forEach((linea,i)=>texto(page,linea,dx,36-i*7,5.8,dw))
    const qrX=W-68,qrY=45,qrW=61
    await qrMarcado(page,urlVerificacionDocumento,"M",qrX,qrY,qrW)
    redondeado(page,qrX,27,qrW,16,3,azulMedio)
    centrado(page,"VERIFICAR",qrX,35,qrW,6.4)
    centrado(page,"MATRÍCULA",qrX,28.7,qrW,6.4)
    const estadoTexto=estadoEfectivo.toUpperCase().replace(/_/g," ")
    redondeado(page,6,4,55,14,5,estadoTexto==="VIGENTE"?verde:rojo)
    centrado(page,estadoTexto,6,8.5,55,7.7)
    texto(page,"Inscripto: "+formatearFecha(matriculado.fecha_emision),65,8.5,6.5,89,true,blanco)
    texto(page,"Vence: "+formatearFecha(matriculado.fecha_vencimiento),156,8.5,6.5,80,true,blanco)

    const dorso=caraVectorial(pdf.addPage([W,H]),1)
    baseTarjeta(dorso)
    const lineas=[
      ["Esta credencial es personal","e intransferible."],
      ["Acredita la inscripción del titular","en el registro RENACLI."],
      ["Tu opinión contribuye a mejorar","la calidad del servicio técnico."],
    ]
    lineas.forEach((grupo,i)=>{
      const y=96-i*22
      dorso.drawCircle({x:11,y:y-1,size:3.2,color:institucional})
      dorso.drawLine({start:{x:9.5,y:y-1},end:{x:10.6,y:y-2.1},thickness:.7,color:blanco})
      dorso.drawLine({start:{x:10.6,y:y-2.1},end:{x:13,y:y+1},thickness:.7,color:blanco})
      grupo.forEach((linea,j)=>texto(dorso,linea,18,y-j*8,7.6,146,i===2))
    })
    texto(dorso,"No sustituye habilitaciones exigidas por ley.",9,25.5,5.2,158,false,gris)
    dorso.drawLine({start:{x:169,y:29},end:{x:169,y:104},thickness:.6,color:celeste})
    await qrMarcado(dorso,urlValoracion,"R",qrX,qrY,qrW)
    redondeado(dorso,qrX,27,qrW,16,3,azulMedio)
    centrado(dorso,"VALORÁ",qrX,35,qrW,6.4)
    centrado(dorso,"A ESTE TÉCNICO",qrX,28.7,qrW,6.0)
    centrado(dorso,"www.renacli.com.ar",0,11,W,10.5)
    centrado(dorso,matriculado.numero_matricula+"  |  "+codigoDocumento,0,3.5,W,4.9,celeste)

    if(vistaPrevia){
      // Aviso discreto en el pie, sin cubrir el logo ni la bandera.
      // Se conserva una marca permanente aun si se guarda la previsualización.
      centrado(page,"VISTA PREVIA - SIN VALIDEZ",0,0.9,W,3.2,celeste)
      if(caraVista){
        const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="856" height="539.8" role="img"><defs><clipPath id="foto"><rect x="'+fotoX+'" y="'+(H-fotoY-fotoH)+'" width="'+fotoW+'" height="'+fotoH+'"/></clipPath></defs>'+svgCaras[Number(caraVista)-1].join("")+'</svg>'
        return new NextResponse(svg,{headers:{"Content-Type":"image/svg+xml; charset=utf-8","Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; img-src data:; style-src 'none'; sandbox"}})
      }
      // Salida anterior a cualquier registro, anulación o almacenamiento del PDF.
      pdf.setTitle("Vista previa RENACLI - no válida como credencial")
      pdf.setSubject("Vista previa administrativa sin emisión")
      return new NextResponse(Buffer.from(await pdf.save()),{
        headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="Vista-previa-RENACLI.pdf"',"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}
      })
    }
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
