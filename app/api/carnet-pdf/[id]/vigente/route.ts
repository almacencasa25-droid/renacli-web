import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import { createHash, timingSafeEqual } from "crypto"

export const runtime = "nodejs"

const COOKIE_ADMIN = "renacli_admin_session"

type RouteProps = {
  params: Promise<{
    id: string
  }>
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

  const sesion =
    cookieStore.get(COOKIE_ADMIN)?.value

  const password =
    process.env.RENACLI_ADMIN_PASSWORD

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

export async function GET(
  request: Request,
  { params }: RouteProps,
) {
  try {
    const autorizado = await adminAutorizado()

    if (!autorizado) {
      return NextResponse.json(
        {
          error: "No autorizado.",
        },
        {
          status: 401,
        },
      )
    }

    const { id } = await params
    const matriculadoId = Number(id)

    if (
      !Number.isInteger(matriculadoId) ||
      matriculadoId <= 0
    ) {
      return NextResponse.json(
        {
          error: "ID inválido.",
        },
        {
          status: 400,
        },
      )
    }

    const supabase = obtenerSupabaseAdmin()
    const query=new URL(request.url).searchParams
    const formato=query.get("formato")
    const cara=query.get("cara")
    const imagen=formato!==null||cara!==null
    if(imagen&&((formato!=="jpg"&&formato!=="png")||(cara!=="frente"&&cara!=="dorso")))return NextResponse.json({error:"Formato o cara inválidos."},{status:400})
    if(imagen){
      const [pago,habilitacion]=await Promise.all([
        supabase.rpc("renacli_estado_pago_acceso",{p_id:matriculadoId}),
        supabase.rpc("renacli_documentos_habilitados",{p_id:matriculadoId})
      ])
      if(pago.error||habilitacion.error||typeof pago.data?.pendiente!=="boolean"||typeof habilitacion.data!=="boolean")return NextResponse.json({error:"No se pudo comprobar la habilitación de la credencial."},{status:503})
      if(pago.data.pendiente||!habilitacion.data)return NextResponse.json({error:"La documentación está inhabilitada hasta regularizar la matrícula."},{status:403})
    }

    const {
      data: documento,
      error: errorDocumento,
    } = await supabase
      .from("documentos_pdf_renacli")
      .select(
        "codigo_documento, numero_matricula, pdf_path",
      )
      .eq("matriculado_id", matriculadoId)
      .eq("activo", true)
      .order("generado_en", {
        ascending: false,
      })
      .limit(1)
      .maybeSingle()

    if (errorDocumento) {
      console.error(
        "Error buscando PDF vigente:",
        errorDocumento,
      )

      return NextResponse.json(
        {
          error:
            "No se pudo consultar el PDF vigente.",
        },
        {
          status: 500,
        },
      )
    }

    if (!documento) {
      return NextResponse.json(
        {
          error:
            "No existe un PDF vigente para este técnico.",
        },
        {
          status: 404,
        },
      )
    }

    if (!documento.pdf_path) {
      return NextResponse.json(
        {
          error:
            "El PDF vigente fue generado antes de habilitar el almacenamiento del archivo. Debe generar uno nuevo para poder visualizarlo.",
        },
        {
          status: 404,
        },
      )
    }

    if(imagen){
      const codigo=documento.codigo_documento
      if(!/^RPDF-[A-F0-9]{16}$/.test(codigo)||documento.pdf_path!==`documentos/${matriculadoId}/v2-${codigo}.pdf`)return NextResponse.json({error:"Esta emisión no tiene imágenes de impresión. Generá un PDF nuevo con imágenes una única vez."},{status:404})
      const ruta=`documentos/${matriculadoId}/v2-${codigo}-impresion-v3-${cara}.${formato}`
      const {data,error}=await supabase.storage.from("credenciales-pdf").download(ruta)
      if(error||!data)return NextResponse.json({error:"Esta emisión no tiene imágenes con la tipografía corregida. Generá PDF + imágenes PVC nuevamente una sola vez."},{status:404})
      const nombre=(documento.numero_matricula||"RENACLI").replace(/[^A-Za-z0-9_-]/g,"_")
      return new NextResponse(Buffer.from(await data.arrayBuffer()),{headers:{
        "Content-Type":formato==="jpg"?"image/jpeg":"image/png",
        "Content-Disposition":`attachment; filename="Credencial-RENACLI-${nombre}-${cara}.${formato}"`,
        "Cache-Control":"private, no-store, max-age=0",
        "X-RENACLI-Document-Code":codigo,
        "X-Content-Type-Options":"nosniff"
      }})
    }
    const {
      data: archivo,
      error: errorArchivo,
    } = await supabase.storage
      .from("credenciales-pdf")
      .download(documento.pdf_path)

    if (errorArchivo || !archivo) {
      console.error(
        "Error descargando PDF vigente:",
        errorArchivo,
      )

      return NextResponse.json(
        {
          error:
            "No se encontró el archivo PDF vigente.",
        },
        {
          status: 404,
        },
      )
    }

    const bytes = await archivo.arrayBuffer()

    const matriculaSegura = (
      documento.numero_matricula || "RENACLI"
    ).replace(
      /[^A-Za-z0-9_-]/g,
      "_",
    )

    return new NextResponse(
      Buffer.from(bytes),
      {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            `inline; filename="Credencial-RENACLI-${matriculaSegura}.pdf"`,
          "Cache-Control":
            "private, no-store, max-age=0",
          "X-RENACLI-Document-Code":
            documento.codigo_documento,
        },
      },
    )
  } catch (error) {
    console.error(
      "Error mostrando PDF vigente:",
      error,
    )

    return NextResponse.json(
      {
        error:
          "No se pudo abrir el PDF vigente.",
      },
      {
        status: 500,
      },
    )
  }
}
