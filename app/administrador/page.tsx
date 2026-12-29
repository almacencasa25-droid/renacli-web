import crypto from "crypto"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { createClient } from "@supabase/supabase-js"
import FotoMatriculado from "../../components/foto-matriculado"
import { BotonPdfCarnet } from "../../components/boton-pdf-carnet"
import ClaveAppTecnico from "../../components/clave-app-tecnico"
import EspecialidadesMatricula from "../../components/especialidades-matricula"

const COOKIE_NAME = "renacli_admin_session"
const SALUDO_NAVIDAD_2026_ID = "d0acc2c8-34fa-450c-8417-a09579862a67"

function EstadoSaludoNavidad({fecha,error}:{fecha?:string;error:boolean}){
 const leido=!!fecha
 const texto=leido?"✓ Saludo navideño leído":error?"Lectura no disponible":"Saludo navideño sin confirmar"
 return <span title={fecha?new Date(fecha).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"}):texto} style={{display:"inline-block",fontSize:12,fontWeight:700,padding:"5px 9px",borderRadius:8,background:leido?"#dcfce7":"#f1f5f9",color:leido?"#166534":"#475569",border:"1px solid "+(leido?"#86efac":"#cbd5e1")}}>{texto}{fecha&&" · "+new Date(fecha).toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}</span>
}

type MatriculadoAdmin = {
  registro_provisorio?: boolean
  registro_cancelado_en?: string | null
  id: number
  numero_matricula: string | null
  apellido_nombre: string | null
  dni: string | null
  telefono: string | null
  email: string | null
  domicilio: string | null
  localidad: string | null
  provincia: string | null
  fecha_emision: string | null
  fecha_ultima_acreditacion: string | null
  fecha_vencimiento: string | null
  estado: string | null
  especialidad: string | null
  categoria_tecnica: "base" | "inverter" | "superior" | null
  foto_url: string | null
  foto_url_visualizacion?: string | null
  codigo_qr: string | null
  observaciones: string | null
  acepta_reglamento: boolean
  acepta_privacidad: boolean
  autoriza_publicacion: boolean
  fecha_aceptacion_terminos: string | null
  version_reglamento: string | null
  version_privacidad: string | null
  estrellas_manuales: number | null
}

type DocumentoPdfRenacli = {
  id: number
  matriculado_id: number
  codigo_documento: string
  numero_matricula: string
  estado: string | null
  fecha_emision: string | null
  fecha_vencimiento: string | null
  generado_en: string
  activo: boolean
}

type ReputacionMatriculado = {
  matriculado_id: number
  total_calificaciones: number
  promedio_estrellas: number | null
  mostrar_publicamente: boolean
}


function obtenerTokenAdministrador() {
  const password = process.env.RENACLI_ADMIN_PASSWORD

  if (!password) return null

  return crypto
    .createHash("sha256")
    .update(password)
    .digest("hex")
}

function obtenerSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secret = process.env.SUPABASE_SECRET_KEY

  if (!url || !secret) {
    throw new Error(
      "Falta configurar Supabase para el administrador."
    )
  }

  return createClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}


function obtenerRutaFotoStorage(
  fotoUrl: string | null
) {
  if (!fotoUrl) return null

  const marcador =
    "/fotos-matriculados/"

  const posicion =
    fotoUrl.indexOf(marcador)

  if (posicion === -1) {
    return null
  }

  const ruta = fotoUrl
    .slice(posicion + marcador.length)
    .split("?")[0]

  if (!ruta) return null

  try {
    return decodeURIComponent(ruta)
  } catch {
    return ruta
  }
}

async function obtenerUrlFotoAdministrador(
  fotoUrl: string | null
) {
  const ruta =
    obtenerRutaFotoStorage(fotoUrl)

  if (!ruta) return null

  const supabase =
    obtenerSupabaseAdmin()

  const { data, error } =
    await supabase.storage
      .from("fotos-matriculados")
      .createSignedUrl(
        ruta,
        60 * 60
      )

  if (error || !data?.signedUrl) {
    console.error(
      "[RENACLI] Error generando URL firmada de foto para administrador:",
      error
    )
    return null
  }

  return data.signedUrl
}

async function prepararFotoAdministrador(
  matriculado: MatriculadoAdmin
): Promise<MatriculadoAdmin> {
  if (!matriculado.foto_url) {
    return {
      ...matriculado,
      foto_url_visualizacion: null,
    }
  }

  const urlFirmada =
    await obtenerUrlFotoAdministrador(
      matriculado.foto_url
    )

  return {
    ...matriculado,
    foto_url_visualizacion:
      urlFirmada,
  }
}

async function estaAutorizado() {
  const cookieStore = await cookies()

  const tokenGuardado =
    cookieStore.get(COOKIE_NAME)?.value

  const tokenCorrecto =
    obtenerTokenAdministrador()

  return (
    Boolean(tokenCorrecto) &&
    tokenGuardado === tokenCorrecto
  )
}

async function iniciarSesion(formData: FormData) {
  "use server"

  const passwordIngresada = String(
    formData.get("password") ?? ""
  )

  const passwordCorrecta =
    process.env.RENACLI_ADMIN_PASSWORD

  if (!passwordCorrecta) {
    redirect("/administrador?error=config")
  }

  if (passwordIngresada !== passwordCorrecta) {
    redirect("/administrador?error=incorrecta")
  }

  const token = obtenerTokenAdministrador()

  if (!token) {
    redirect("/administrador?error=config")
  }

  const cookieStore = await cookies()

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 8,
  })

  redirect("/administrador")
}

async function cerrarSesion() {
  "use server"

  const cookieStore = await cookies()

  cookieStore.delete(COOKIE_NAME)

  redirect("/")
}

async function anularDocumentoPdf(formData: FormData) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const documentoId = Number(
    formData.get("documento_id") ?? 0
  )

  const terminoBusqueda = String(
    formData.get("q") ?? ""
  ).trim()

  if (!Number.isInteger(documentoId) || documentoId <= 0) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        terminoBusqueda
      )}&error=pdf_anular`
    )
  }

  const supabase = obtenerSupabaseAdmin()

  const { error } = await supabase
    .from("documentos_pdf_renacli")
    .update({
      activo: false,
    })
    .eq("id", documentoId)
    .eq("activo", true)

  if (error) {
    console.error(
      "[RENACLI] Error anulando documento PDF:",
      error
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        terminoBusqueda
      )}&error=pdf_anular`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      terminoBusqueda
    )}&mensaje=pdf_anulado`
  )
}

async function crearMatriculado(formData: FormData) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const apellidoNombre = String(
    formData.get("apellido_nombre") ?? ""
  ).trim()

  const dni = String(
    formData.get("dni") ?? ""
  ).trim()

  const especialidad = String(
    formData.get("especialidad") ?? ""
  ).trim()

  const localidad = String(
    formData.get("localidad") ?? ""
  ).trim()

  const provincia = String(
    formData.get("provincia") ?? ""
  ).trim()

  const telefono = String(
    formData.get("telefono") ?? ""
  ).trim()

  const fechaEmision = String(
    formData.get("fecha_emision") ?? ""
  ).trim()

  const fechaVencimiento = String(
    formData.get("fecha_vencimiento") ?? ""
  ).trim()

  if (
    !apellidoNombre ||
    !dni ||
    !especialidad ||
    !localidad ||
    !provincia ||
    !fechaEmision ||
    !fechaVencimiento
  ) {
    redirect(
      "/administrador?nuevo=1&error=campos"
    )
  }

  const archivoFoto =
    formData.get("foto")

  const fotoCapturada = String(
    formData.get("foto_capturada") ?? ""
  ).trim()

  let fotoBytes: Uint8Array | null = null
  let fotoContentType = ""
  let fotoExtension = ""

  if (
    archivoFoto instanceof File &&
    archivoFoto.size > 0
  ) {
    const tiposPermitidos = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ]

    if (
      !tiposPermitidos.includes(
        archivoFoto.type
      ) ||
      archivoFoto.size >
        10 * 1024 * 1024
    ) {
      redirect(
        "/administrador?nuevo=1&error=foto"
      )
    }

    fotoBytes = new Uint8Array(
      await archivoFoto.arrayBuffer()
    )

    fotoContentType =
      archivoFoto.type

    fotoExtension =
      archivoFoto.type ===
      "image/png"
        ? "png"
        : archivoFoto.type ===
            "image/webp"
          ? "webp"
          : "jpg"
  } else if (
    fotoCapturada.startsWith(
      "data:image/jpeg;base64,"
    )
  ) {
    const base64 =
      fotoCapturada.split(",")[1]

    if (!base64) {
      redirect(
        "/administrador?nuevo=1&error=foto"
      )
    }

    const buffer = Buffer.from(
      base64,
      "base64"
    )

    if (
      buffer.length >
      10 * 1024 * 1024
    ) {
      redirect(
        "/administrador?nuevo=1&error=foto"
      )
    }

    fotoBytes =
      new Uint8Array(buffer)
    fotoContentType =
      "image/jpeg"
    fotoExtension = "jpg"
  }

  const supabase = obtenerSupabaseAdmin()

  const { data: existente } = await supabase
    .from("matriculados")
    .select("id")
    .eq("dni", dni)
    .maybeSingle()

  if (existente) {
    redirect(
      "/administrador?nuevo=1&error=dni"
    )
  }

  const { data, error } = await supabase
    .from("matriculados")
    .insert({
      apellido_nombre: apellidoNombre,
      dni,
      especialidad,
      categoria_tecnica: "base",
      localidad,
      provincia,
      telefono,
      fecha_emision: fechaEmision,
      fecha_ultima_acreditacion: fechaEmision,
      fecha_vencimiento: fechaVencimiento,
      estado: "vigente",
    })
    .select("id")
    .single()

  if (error || !data) {
    console.error(
      "[RENACLI] Error creando matriculado:",
      error
    )

    redirect(
      "/administrador?nuevo=1&error=guardar"
    )
  }

  if (
    fotoBytes &&
    fotoContentType &&
    fotoExtension
  ) {
    const nombreFoto =
      `${data.id}/foto-${Date.now()}.${fotoExtension}`

    const {
      error: errorSubidaFoto,
    } = await supabase.storage
      .from("fotos-matriculados")
      .upload(
        nombreFoto,
        fotoBytes,
        {
          contentType:
            fotoContentType,
          upsert: false,
        }
      )

    if (errorSubidaFoto) {
      console.error(
        "[RENACLI] Error subiendo foto del alta:",
        errorSubidaFoto
      )

      await supabase
        .from("matriculados")
        .delete()
        .eq("id", data.id)

      redirect(
        "/administrador?nuevo=1&error=foto"
      )
    }

    const { data: urlFoto } =
      supabase.storage
        .from(
          "fotos-matriculados"
        )
        .getPublicUrl(
          nombreFoto
        )

    const {
      error:
        errorActualizarFoto,
    } = await supabase
      .from("matriculados")
      .update({
        foto_url:
          urlFoto.publicUrl,
      })
      .eq("id", data.id)

    if (errorActualizarFoto) {
      console.error(
        "[RENACLI] Error guardando foto_url del alta:",
        errorActualizarFoto
      )

      await supabase.storage
        .from(
          "fotos-matriculados"
        )
        .remove([nombreFoto])

      await supabase
        .from("matriculados")
        .delete()
        .eq("id", data.id)

      redirect(
        "/administrador?nuevo=1&error=foto"
      )
    }
  }

  const { data: numeroRnc, error: errorRnc } =
    await supabase.rpc(
      "asignar_matricula_rnc",
      {
        p_matriculado_id: data.id,
      }
    )

  if (errorRnc || !numeroRnc) {
    console.error(
      "[RENACLI] Error generando RNC:",
      errorRnc
    )

    redirect(
      `/administrador?error=rnc&id=${data.id}`
    )
  }

  const {error: errorSeguimiento}=await supabase.from("renacli_altas_seguimiento").upsert({matriculado_id:data.id,matricula:String(numeroRnc),vencimiento:fechaVencimiento},{onConflict:"matriculado_id,vencimiento",ignoreDuplicates:true})
  if(errorSeguimiento){
    console.error("[RENACLI] Alta creada, no se registró seguimiento:",errorSeguimiento.code)
    redirect("/administrador/pendientes?id="+data.id+"&resultado=seguimiento")
  }
  const {data:rncDisponibles}=await supabase.rpc("contar_rnc_disponibles")
  redirect("/administrador/pendientes?id="+data.id+"&resultado=registrado"+(rncDisponibles!=null?"&disponibles="+encodeURIComponent(String(rncDisponibles)):""))
}



type EstadoClaveApp = {
  ok: boolean
  mensaje: string
}

async function guardarClaveAppTecnico(
  _estadoAnterior: EstadoClaveApp,
  formData: FormData
): Promise<EstadoClaveApp> {
  "use server"

  if (!(await estaAutorizado())) {
    return {
      ok: false,
      mensaje: "Sesión de administrador no válida.",
    }
  }

  const matriculadoId = Number(
    formData.get("matriculado_id")
  )
  const clave = String(
    formData.get("clave") ?? ""
  ).trim()

  if (
    !Number.isInteger(matriculadoId) ||
    matriculadoId <= 0
  ) {
    return {
      ok: false,
      mensaje: "Matriculado inválido.",
    }
  }

  if (clave.length < 6) {
    return {
      ok: false,
      mensaje:
        "La clave debe tener al menos 6 caracteres.",
    }
  }

  const supabase = obtenerSupabaseAdmin()

  const {data:existente,error:errorAcceso}=await supabase.from("credenciales_app_tecnico").select("habilitada,dispositivo_vinculado_at").eq("matriculado_id",matriculadoId).maybeSingle()
  if(errorAcceso)return {ok:false,mensaje:"No se pudo comprobar el acceso actual. No se guardó ninguna clave."}
  if(existente&&formData.get("confirmar_reemplazo")!=="on")return {ok:false,mensaje:"Ya existe una clave. Confirmá expresamente el reemplazo; se desvinculará el teléfono anterior."}

  const { error } = await supabase.rpc(
    "guardar_clave_app_tecnico",
    {
      p_matriculado_id: matriculadoId,
      p_clave: clave,
    }
  )

  if (error) {
    console.error(
      "Error al guardar clave app técnico:",
      error
    )

    return {
      ok: false,
      mensaje:
        "No se pudo guardar la clave. Revisá la configuración de Supabase.",
    }
  }

  const {data:confirmado,error:errorConfirmacion}=await supabase.from("credenciales_app_tecnico").select("habilitada").eq("matriculado_id",matriculadoId).maybeSingle()
  if(errorConfirmacion||confirmado?.habilitada!==true)return {ok:false,mensaje:"No se pudo confirmar el guardado del acceso. No entregues la clave hasta verificarlo."}
  return {ok:true,mensaje:"Clave guardada y acceso confirmado. Ya podés copiarla y entregársela al técnico."}
}

async function guardarLogoRenacli(formData: FormData) {
  "use server"
  if (!(await estaAutorizado())) redirect("/administrador")
  const archivo = formData.get("logo")
  if (!(archivo instanceof File) || archivo.size === 0 || archivo.size > 2 * 1024 * 1024 || archivo.type !== "image/png") {
    redirect("/administrador?logo_error=tipo")
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  if (bytes.length < 24 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) {
    redirect("/administrador?logo_error=tipo")
  }
  const supabase = obtenerSupabaseAdmin()
  const { error } = await supabase.storage.from("fotos-matriculados").upload(
    `identidad-visual/logo-${Date.now()}-${crypto.randomUUID()}.png`, bytes, { contentType: "image/png", upsert: true, cacheControl: "0" }
  )
  if (error) {
    console.error("[RENACLI] Error guardando logo:", error)
    redirect("/administrador?logo_error=subida")
  }
  redirect(`/administrador?logo_guardado=1&logo_version=${Date.now()}`)
}

async function guardarIconoCredencial(formData: FormData) {
  "use server"
  if (!(await estaAutorizado())) redirect("/administrador")
  const archivo = formData.get("icono")
  if (!(archivo instanceof File) || archivo.size === 0 || archivo.size > 2 * 1024 * 1024 || archivo.type !== "image/png") {
    redirect("/administrador?icono_error=tipo")
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  if (bytes.length < 24 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) {
    redirect("/administrador?icono_error=tipo")
  }
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ancho = vista.getUint32(16)
  const alto = vista.getUint32(20)
  if (ancho !== alto || ancho < 192 || ancho > 2048) redirect("/administrador?icono_error=dimensiones")
  const supabase = obtenerSupabaseAdmin()
  const { error } = await supabase.storage.from("fotos-matriculados").upload(
    `identidad-visual/icono-credencial-${Date.now()}-${crypto.randomUUID()}.png`,
    bytes,
    { contentType: "image/png", upsert: false, cacheControl: "0" }
  )
  if (error) redirect("/administrador?icono_error=subida")
  redirect(`/administrador?icono_guardado=1&icono_version=${Date.now()}`)
}

async function guardarConfiguracionPublica(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const emailContacto = String(
    formData.get("email_contacto") ?? ""
  ).trim()

  const telefonoContacto = String(
    formData.get("telefono_contacto") ?? ""
  ).trim()

  const whatsapp = String(
    formData.get("whatsapp") ?? ""
  ).trim()

  const horarioAtencion = String(
    formData.get("horario_atencion") ?? ""
  ).trim()

  const supabase = obtenerSupabaseAdmin()

  const { error } = await supabase
    .from("configuracion_publica")
    .upsert(
      {
        id: 1,
        email_contacto:
          emailContacto,
        telefono_contacto:
          telefonoContacto,
        whatsapp,
        horario_atencion:
          horarioAtencion,
        updated_at:
          new Date().toISOString(),
      },
      {
        onConflict: "id",
      }
    )

  if (error) {
    console.error(
      "[RENACLI] Error guardando configuracion publica:",
      error
    )

    redirect(
      "/administrador?config_error=1"
    )
  }

  redirect(
    "/administrador?config_guardada=1"
  )
}

async function guardarFotoMatriculado(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  if (!id) {
    redirect("/administrador?error=foto")
  }

  const archivo = formData.get("foto")
  const fotoCapturada = String(
    formData.get("foto_capturada") ?? ""
  ).trim()

  let bytes: Uint8Array | null = null
  let contentType = ""
  let extension = ""

  if (
    archivo instanceof File &&
    archivo.size > 0
  ) {
    const tiposPermitidos = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ]

    if (
      !tiposPermitidos.includes(archivo.type) ||
      archivo.size > 10 * 1024 * 1024
    ) {
      redirect(
        `/administrador?editar=${id}&error=foto`
      )
    }

    bytes = new Uint8Array(
      await archivo.arrayBuffer()
    )

    contentType = archivo.type

    extension =
      archivo.type === "image/png"
        ? "png"
        : archivo.type === "image/webp"
          ? "webp"
          : "jpg"
  } else if (
    fotoCapturada.startsWith(
      "data:image/jpeg;base64,"
    )
  ) {
    const base64 = fotoCapturada.split(",")[1]

    if (!base64) {
      redirect(
        `/administrador?editar=${id}&error=foto`
      )
    }

    const buffer = Buffer.from(
      base64,
      "base64"
    )

    if (buffer.length > 10 * 1024 * 1024) {
      redirect(
        `/administrador?editar=${id}&error=foto`
      )
    }

    bytes = new Uint8Array(buffer)
    contentType = "image/jpeg"
    extension = "jpg"
  } else {
    redirect(
      `/administrador?editar=${id}&error=foto`
    )
  }

  const supabase = obtenerSupabaseAdmin()

  const { data: matriculado } = await supabase
    .from("matriculados")
    .select("id")
    .eq("id", id)
    .maybeSingle()

  if (!matriculado) {
    redirect("/administrador?error=foto")
  }

  const nombreArchivo =
    `${id}/foto-${Date.now()}.${extension}`

  const { error: errorSubida } =
    await supabase.storage
      .from("fotos-matriculados")
      .upload(nombreArchivo, bytes, {
        contentType,
        upsert: false,
      })

  if (errorSubida) {
    console.error(
      "[RENACLI] Error subiendo foto:",
      errorSubida
    )

    redirect(
      `/administrador?editar=${id}&error=foto`
    )
  }

  const { data: urlPublica } =
    supabase.storage
      .from("fotos-matriculados")
      .getPublicUrl(nombreArchivo)

  const fotoUrl =
    urlPublica.publicUrl

  const { error: errorGuardar } =
    await supabase
      .from("matriculados")
      .update({
        foto_url: fotoUrl,
      })
      .eq("id", id)

  if (errorGuardar) {
    console.error(
      "[RENACLI] Error guardando foto_url:",
      errorGuardar
    )

    await supabase.storage
      .from("fotos-matriculados")
      .remove([nombreArchivo])

    redirect(
      `/administrador?editar=${id}&error=foto`
    )
  }

  redirect(
    `/administrador?editar=${id}&mensaje=foto`
  )
}

async function editarMatriculado(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  const apellidoNombre = String(
    formData.get("apellido_nombre") ?? ""
  ).trim()

  const dni = String(
    formData.get("dni") ?? ""
  ).trim()

  const telefono = String(
    formData.get("telefono") ?? ""
  ).trim()

  const email = String(
    formData.get("email") ?? ""
  ).trim()

  const domicilio = String(
    formData.get("domicilio") ?? ""
  ).trim()

  const localidad = String(
    formData.get("localidad") ?? ""
  ).trim()

  const provincia = String(
    formData.get("provincia") ?? ""
  ).trim()

  const especialidad = String(
    formData.get("especialidad") ?? ""
  ).trim()

  const categoriaTecnica = String(
    formData.get("categoria_tecnica") ?? "base"
  ).trim().toLowerCase()

  const fechaEmision = String(
    formData.get("fecha_emision") ?? ""
  ).trim()

  const fechaVencimiento = String(
    formData.get("fecha_vencimiento") ?? ""
  ).trim()

  const observaciones = String(
    formData.get("observaciones") ?? ""
  ).trim()

  if (
    !id ||
    !apellidoNombre ||
    !dni ||
    !especialidad ||
    !["base", "inverter", "superior"].includes(categoriaTecnica) ||
    !localidad ||
    !provincia
  ) {
    redirect(
      "/administrador?error=editar"
    )
  }

  const supabase = obtenerSupabaseAdmin()

  const { error } = await supabase
    .from("matriculados")
    .update({
      apellido_nombre: apellidoNombre,
      dni,
      telefono,
      email,
      domicilio,
      localidad,
      provincia,
      especialidad,
      categoria_tecnica: categoriaTecnica,
      fecha_emision:
        fechaEmision || null,
      fecha_vencimiento:
        fechaVencimiento || null,
      observaciones,
    })
    .eq("id", id)

  if (error) {
    console.error(
      "[RENACLI] Error editando matriculado:",
      error
    )

    redirect(
      `/administrador?buscar=1&error=editar`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      apellidoNombre
    )}&mensaje=editado`
  )
}

async function cambiarCategoriaTecnica(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  const categoriaTecnica = String(
    formData.get("categoria_tecnica") ?? ""
  )
    .trim()
    .toLowerCase()

  const q = String(
    formData.get("q") ?? ""
  ).trim()

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !["base", "inverter", "superior"].includes(
      categoriaTecnica
    )
  ) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=categoria`
    )
  }

  const supabase = obtenerSupabaseAdmin()

  const { error } = await supabase
    .from("matriculados")
    .update({
      categoria_tecnica: categoriaTecnica,
    })
    .eq("id", id)

  if (error) {
    console.error(
      "[RENACLI] Error cambiando categoría técnica:",
      error
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=categoria`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=categoria`
  )
}

async function guardarEstrellasManuales(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))
  const q = String(formData.get("q") ?? "").trim()
  const estrellas = Number(
    formData.get("estrellas_manuales") ?? 0
  )

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !Number.isInteger(estrellas) ||
    estrellas < 0 ||
    estrellas > 5
  ) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=estrellas`
    )
  }

  const supabase = obtenerSupabaseAdmin()
  const { error } = await supabase
    .from("matriculados")
    .update({
      estrellas_manuales:
        estrellas === 0 ? null : estrellas,
    })
    .eq("id", id)

  if (error) {
    console.error(
      "[RENACLI] Error guardando estrellas manuales:",
      error
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=estrellas`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=estrellas`
  )
}


async function renovarMatriculado(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  const fechaRenovacion = String(
    formData.get("fecha_renovacion") ?? ""
  ).trim()

  const fechaVencimiento = String(
    formData.get("fecha_vencimiento") ?? ""
  ).trim()

  const q = String(
    formData.get("q") ?? ""
  )

  if (
    !id ||
    !fechaRenovacion ||
    !fechaVencimiento
  ) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=renovar`
    )
  }

  if (fechaVencimiento < fechaRenovacion) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&renovar=${id}&error=fechas`
    )
  }

  const supabase = obtenerSupabaseAdmin()

  const {
    data: matriculado,
    error: errorLectura,
  } = await supabase
    .from("matriculados")
    .select(
      "id, estado, numero_matricula, fecha_emision, registro_provisorio"
    )
    .eq("id", id)
    .maybeSingle()

  if (
    errorLectura ||
    !matriculado ||
    matriculado.registro_provisorio ||
    !matriculado.numero_matricula ||
    String(matriculado.estado || "")
      .toLowerCase()
      .includes("baja")
  ) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=renovar`
    )
  }

  const { error } = await supabase
    .from("matriculados")
    .update({
      /*
       * fecha_emision queda como fecha de alta original.
       * En cada renovación actualizamos la fecha de
       * última acreditación y el nuevo vencimiento.
       */
      fecha_ultima_acreditacion: fechaRenovacion,
      fecha_vencimiento: fechaVencimiento,
    })
    .eq("id", id)

  if (error) {
    console.error(
      "[RENACLI] Error renovando matrícula:",
      error
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=renovar`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=renovado`
  )
}

async function cambiarEstado(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))
  const estado = String(
    formData.get("estado") ?? ""
  )

  const q = String(
    formData.get("q") ?? ""
  )

  if (
    !id ||
    !["vigente", "suspendida"].includes(
      estado
    )
  ) {
    redirect("/administrador")
  }

  const supabase = obtenerSupabaseAdmin()

  const { error } = await supabase
    .from("matriculados")
    .update({
      estado,
    })
    .eq("id", id)

  if (error) {
    console.error(
      "[RENACLI] Error cambiando estado:",
      error
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=estado`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=estado`
  )
}

async function darDeBaja(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  const q = String(
    formData.get("q") ?? ""
  )

  if (!id) {
    redirect("/administrador")
  }

  const supabase = obtenerSupabaseAdmin()

  const { error: errorEstado } =
    await supabase
      .from("matriculados")
      .update({
        estado: "baja",
      })
      .eq("id", id)

  if (errorEstado) {
    console.error(
      "[RENACLI] Error marcando baja:",
      errorEstado
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=baja`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=baja`
  )
}

async function darDeBajaDefinitiva(
  formData: FormData
) {
  "use server"

  if (!(await estaAutorizado())) {
    redirect("/administrador")
  }

  const id = Number(formData.get("id"))

  const q = String(
    formData.get("q") ?? ""
  )

  if (!id) {
    redirect("/administrador")
  }

  const supabase = obtenerSupabaseAdmin()

  const {
    data: liberado,
    error: errorLiberar,
  } = await supabase.rpc(
    "baja_definitiva_matricula_rnc",
    {
      p_matriculado_id: id,
    }
  )

  if (errorLiberar) {
    console.error(
      "[RENACLI] Error en baja definitiva:",
      errorLiberar
    )

    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=baja_definitiva`
    )
  }

  if (liberado !== true) {
    redirect(
      `/administrador?buscar=1&q=${encodeURIComponent(
        q
      )}&error=baja_definitiva_plazo`
    )
  }

  redirect(
    `/administrador?buscar=1&q=${encodeURIComponent(
      q
    )}&mensaje=baja_definitiva`
  )
}

async function buscarMatriculados(
  termino: string
): Promise<MatriculadoAdmin[]> {
  const busqueda = termino.trim()

  if (!busqueda) return []

  const supabase = obtenerSupabaseAdmin()

  const terminoSeguro = busqueda
    .replace(/,/g, "")
    .replace(/\(/g, "")
    .replace(/\)/g, "")

  const { data, error } = await supabase
    .from("matriculados")
    .select(
      `
        id,
        numero_matricula,
        apellido_nombre,
        dni,
        telefono,
        email,
        domicilio,
        localidad,
        provincia,
        fecha_emision,
        fecha_ultima_acreditacion,
        fecha_vencimiento,
        estado,
        especialidad,
        categoria_tecnica,
        foto_url,
        codigo_qr,
        observaciones,
        acepta_reglamento,
        acepta_privacidad,
        autoriza_publicacion,
        fecha_aceptacion_terminos,
        version_reglamento,
        version_privacidad,
        estrellas_manuales,
        registro_provisorio,
        registro_cancelado_en
      `
    )
    .or(
      `numero_matricula.ilike.%${terminoSeguro}%,dni.ilike.%${terminoSeguro}%,apellido_nombre.ilike.%${terminoSeguro}%`
    )
    .order("apellido_nombre", {
      ascending: true,
    })
    .limit(50)

  if (error) {
    console.error(
      "[RENACLI] Error buscando matriculados:",
      error
    )

    return []
  }

  return (data ?? []) as MatriculadoAdmin[]
}

async function obtenerMatriculadoPorId(
  id: number
): Promise<MatriculadoAdmin | null> {
  const supabase = obtenerSupabaseAdmin()

  const { data, error } = await supabase
    .from("matriculados")
    .select("*")
    .eq("id", id)
    .maybeSingle()

  if (error || !data) {
    return null
  }

  return data as MatriculadoAdmin
}

function consentimientoAceptado(
  matriculado: MatriculadoAdmin
) {
  return Boolean(
    matriculado.acepta_reglamento &&
      matriculado.acepta_privacidad &&
      matriculado.fecha_aceptacion_terminos &&
      matriculado.version_reglamento &&
      matriculado.version_privacidad
  )
}

function formatearFecha(
  fecha: string | null
) {
  if (!fecha) return "-"

  const partes =
    fecha.slice(0, 10).split("-")

  if (partes.length !== 3) {
    return fecha
  }

  return `${partes[2]}/${partes[1]}/${partes[0]}`
}

function fechaHoyArgentina() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function sumarUnAnio(
  fecha: string | null
) {
  if (!fecha) return ""

  const partes = fecha
    .slice(0, 10)
    .split("-")
    .map(Number)

  if (partes.length !== 3) return ""

  const [anio, mes, dia] = partes

  const fechaUtc = new Date(
    Date.UTC(anio + 1, mes - 1, dia)
  )

  /*
   * Si la fecha original es 29/02 y el año siguiente
   * no es bisiesto, JavaScript salta a marzo.
   * En ese caso usamos 28/02.
   */
  if (
    mes === 2 &&
    dia === 29 &&
    fechaUtc.getUTCMonth() !== 1
  ) {
    return `${anio + 1}-02-28`
  }

  const nuevoAnio = fechaUtc.getUTCFullYear()
  const nuevoMes = String(
    fechaUtc.getUTCMonth() + 1
  ).padStart(2, "0")
  const nuevoDia = String(
    fechaUtc.getUTCDate()
  ).padStart(2, "0")

  return `${nuevoAnio}-${nuevoMes}-${nuevoDia}`
}

function puedeBajaDefinitiva(
  fechaVencimiento: string | null
) {
  if (!fechaVencimiento) return false

  const partes = fechaVencimiento
    .slice(0, 10)
    .split("-")
    .map(Number)

  if (partes.length !== 3) return false

  const [anio, mes, dia] = partes

  if (
    !Number.isFinite(anio) ||
    !Number.isFinite(mes) ||
    !Number.isFinite(dia)
  ) {
    return false
  }

  const ultimoDiaMes = new Date(
    Date.UTC(anio + 5, mes, 0)
  ).getUTCDate()

  const diaAjustado = Math.min(
    dia,
    ultimoDiaMes
  )

  const fechaLiberacion =
    `${anio + 5}-${String(mes).padStart(2, "0")}-${String(
      diaAjustado
    ).padStart(2, "0")}`

  return fechaHoyArgentina() >= fechaLiberacion
}

function estadoEfectivo(
  matriculado: MatriculadoAdmin
) {
  const estadoBase = (
    matriculado.estado || ""
  ).toLowerCase()

  if (estadoBase.includes("baja")) {
    return "baja"
  }

  if (estadoBase.includes("suspend")) {
    return "suspendida"
  }

  if (matriculado.registro_provisorio) return "provisoria"

  if (
    matriculado.fecha_vencimiento &&
    matriculado.fecha_vencimiento.slice(0, 10) <
      fechaHoyArgentina()
  ) {
    return "vencida"
  }

  return "vigente"
}

function diasHastaVencimiento(
  fecha: string | null
) {
  if (!fecha) return null

  const hoy = new Date(
    `${fechaHoyArgentina()}T00:00:00`
  )
  const vencimiento = new Date(
    `${fecha.slice(0, 10)}T00:00:00`
  )

  return Math.ceil(
    (vencimiento.getTime() - hoy.getTime()) /
      86400000
  )
}

async function obtenerTodosMatriculados():
  Promise<MatriculadoAdmin[]> {
  const supabase = obtenerSupabaseAdmin()

  const { data, error } = await supabase
    .from("matriculados")
    .select("*")
    .order("apellido_nombre", {
      ascending: true,
    })

  if (error) {
    console.error(
      "[RENACLI] Error obteniendo listado:",
      error
    )
    return []
  }

  return (data ?? []) as MatriculadoAdmin[]
}

type EstadoPagoPeriodo = {matriculado_id: number; matricula_snapshot: string; vencimiento_snapshot: string; estado: string; detalle: string | null; canal_pago: string | null}
const coloresPago: Record<string,{texto:string;fondo:string;color:string}> = {
  pagado_manual:{texto:"PAGADO · ADMINISTRACIÓN",fondo:"#dcfce7",color:"#166534"},
  aplicado:{texto:"PAGO ACREDITADO",fondo:"#dcfce7",color:"#166534"},
  pagado:{texto:"PAGO ACREDITADO",fondo:"#dcfce7",color:"#166534"},
  pendiente:{texto:"PAGO PENDIENTE",fondo:"#fef3c7",color:"#92400e"},
  bonificado:{texto:"BONIFICADO · 100%",fondo:"#dbeafe",color:"#1d4ed8"},
  revision:{texto:"PAGO EN REVISIÓN",fondo:"#fee2e2",color:"#991b1b"},
  cancelado:{texto:"COBRO CANCELADO",fondo:"#f1f5f9",color:"#475569"},
  sin_registro:{texto:"PAGO SIN REGISTRO",fondo:"#f1f5f9",color:"#475569"},
  error:{texto:"PAGO NO VERIFICADO",fondo:"#fee2e2",color:"#991b1b"},
}

async function bonificarPeriodo(formData: FormData) {
  "use server"
  if (!(await estaAutorizado())) redirect("/administrador")
  const id=Number(formData.get("id"))
  const matricula=String(formData.get("matricula")||"")
  const vencimiento=String(formData.get("vencimiento")||"")
  const motivo=String(formData.get("motivo")||"").trim()
  const q=String(formData.get("q")||"")
  const listado=String(formData.get("listado")||"")
  const destino=["vigentes","vencidas","suspendidas","bajas","proximas","provisorias"].includes(listado)
    ? "/administrador?listado="+encodeURIComponent(listado)
    : "/administrador?buscar=1&q="+encodeURIComponent(q||matricula)
  if (!Number.isSafeInteger(id)||id<=0||!/^RNC-\d{6}$/.test(matricula)||!/^\d{4}-\d{2}-\d{2}$/.test(vencimiento)||motivo.length<3||motivo.length>500||formData.get("confirmar")!=="on") redirect(destino+"&error=bonificacion_datos")
  const {data,error}=await obtenerSupabaseAdmin().rpc("renacli_bonificar_periodo",{p_id:id,p_matricula:matricula,p_vencimiento:vencimiento,p_motivo:motivo})
  if (error) {
    console.error("[RENACLI] Error registrando bonificación",error.code)
    redirect(destino+"&error=bonificacion")
  }
  if(data!=="bonificado") redirect(destino+"&error="+(data==="existente"?"bonificacion_existente":"bonificacion_datos"))
  redirect(destino+"&mensaje=bonificado")
}

function EstadoPagoMatriculado({m,pago,error,q="",listado=""}:{m:MatriculadoAdmin;pago?:EstadoPagoPeriodo;error:boolean;q?:string;listado?:string}) {
  const estado=error?"error":pago?.estado||"sin_registro"
  const estilo=coloresPago[estado]||coloresPago.error
  const vence=m.fecha_vencimiento?.slice(0,10)||""
  const elegible=!error&&(!pago||pago.estado==="cancelado")&&!!m.numero_matricula&&!!vence&&vence>=fechaHoyArgentina()&&estadoEfectivo(m)!=="baja"
  const habilitarPago=elegible&&m.estado==="vigente"
  const destinoPago="/administrador/pagos/transferencias?matricula="+encodeURIComponent(m.numero_matricula||"")
  const renovado=!!m.fecha_emision&&!!m.fecha_ultima_acreditacion&&m.fecha_ultima_acreditacion.slice(0,10)>m.fecha_emision.slice(0,10)
  return <div style={{display:"flex",flexDirection:"column",alignItems:"flex-start",gap:6,minWidth:190,maxWidth:"100%"}}>
    <span style={{display:"inline-flex",padding:"6px 11px",borderRadius:8,fontSize:12,fontWeight:800,background:estilo.fondo,color:estilo.color}}>{estilo.texto}</span>
    {m.registro_provisorio?<span style={{fontSize:12,color:"#92400e",fontWeight:700}}>REGISTRO PROVISORIO · La vigencia comienza al acreditar.</span>:vence&&<span style={{fontSize:12,color:"#475569"}}>Período hasta {formatearFecha(vence)}</span>}
    {pago?.estado==="bonificado"&&pago.detalle&&<span style={{fontSize:12,color:"#475569",overflowWrap:"anywhere"}}>Motivo: {pago.detalle}</span>}
    {m.numero_matricula&&<a href={"/administrador/pendientes?id="+m.id} style={{fontWeight:700,color:"#0d5689",fontSize:13}}>Seguimiento de matriculación</a>}
    {habilitarPago&&<a href={destinoPago} style={{display:"inline-block",padding:"8px 12px",borderRadius:8,background:"#166534",color:"white",fontWeight:800,fontSize:13,textDecoration:"none"}}>Habilitar pago en la app</a>}
    {pago?.estado==="pendiente"&&<a href={pago.canal_pago==="transferencia"?destinoPago:"/administrador/pagos?otro=1&matricula="+encodeURIComponent(m.numero_matricula||"")} style={{fontWeight:700,color:"#0d5689",fontSize:13}}>Ver pago de esta matrícula</a>}
    {elegible&&<details style={{width:"100%",maxWidth:320}}>
      <summary style={{cursor:"pointer",color:"#1d4ed8",fontWeight:700,fontSize:13}}>Bonificar {renovado?"renovación":"matriculación"}</summary>
      <form action={bonificarPeriodo} style={{display:"grid",gap:8,marginTop:8,padding:10,background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:8}}>
        <input type="hidden" name="id" value={m.id}/>
        <input type="hidden" name="matricula" value={m.numero_matricula||""}/>
        <input type="hidden" name="vencimiento" value={vence}/>
        <input type="hidden" name="q" value={q}/>
        <input type="hidden" name="listado" value={listado}/>
        <label style={{fontSize:13,fontWeight:700}}>Motivo (obligatorio)<input name="motivo" required minLength={3} maxLength={500} placeholder="Ej.: promoción por recomendación" style={{width:"100%",boxSizing:"border-box",padding:8,background:"white",border:"1px solid #94a3b8",borderRadius:6,marginTop:4}}/></label>
        <span style={{fontSize:12,color:"#475569"}}>{m.registro_provisorio?"Bonificación del 100%: confirma el alta e inicia la vigencia. No acredita dinero.":"Bonificación del 100% del período ya emitido. No cambia el vencimiento ni acredita dinero."}</span>
        <label style={{fontSize:12}}><input name="confirmar" type="checkbox" required/> Confirmo la bonificación de esta matrícula.</label>
        <button type="submit" style={{background:"#1d4ed8",color:"white",padding:8,border:0,borderRadius:6,fontWeight:700}}>Registrar bonificación</button>
      </form>
    </details>}
  </div>
}

type Props = {
  searchParams?: Promise<{
    error?: string
    nuevo?: string
    creado?: string
    rnc?: string
    disponibles?: string
    buscar?: string
    q?: string
    editar?: string
    renovar?: string
    baja?: string
    baja_definitiva?: string
    mensaje?: string
    liberado?: string
    listado?: string
    config_guardada?: string
    config_error?: string
    seccion?: string
    logo_guardado?: string
    logo_error?: string
    logo_version?: string
    icono_guardado?: string
    icono_error?: string
    icono_version?: string
  }>
}

export default async function AdministradorPage({
  searchParams,
}: Props) {
  const parametros = searchParams
    ? await searchParams
    : {}

  const rncDisponibles =
    parametros.disponibles !== undefined
      ? Number(parametros.disponibles)
      : null

  const autorizado =
    await estaAutorizado()

  if (!autorizado) {
  return (
      <main
        style={{
          minHeight: "100vh",
          background: "#eef5fa",
          fontFamily:
            "Arial, sans-serif",
        }}
      >
        <header
          style={{
            background: "#0d4f7c",
            color: "white",
            padding: "25px 40px",
            borderBottom:
              "4px solid #35c4cf",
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
            Registro Nacional de
            Climatización y Refrigeración
          </p>
        </header>

        <section
          style={{
            maxWidth: "480px",
            margin: "70px auto",
            padding: "0 20px",
          }}
        >
          <div
            style={{
              background: "white",
              border:
                "1px solid #d7e0e7",
              borderRadius: "14px",
              padding: "32px",
              boxShadow:
                "0 2px 8px rgba(0,0,0,0.08)",
            }}
          >
            <p
              style={{
                color: "#64748b",
                fontSize: "13px",
                fontWeight: "bold",
                letterSpacing: "1px",
              }}
            >
              ACCESO RESTRINGIDO
            </p>

            <h2
              style={{
                marginTop: "8px",
                color: "#172033",
              }}
            >
              Administración
            </h2>

            {parametros.error ===
              "incorrecta" && (
              <p
                style={{
                  color: "#be123c",
                }}
              >
                Contraseña incorrecta.
              </p>
            )}

            <form
              action={iniciarSesion}
            >
              <label
                style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "8px",
                }}
              >
                Contraseña
              </label>

              <input
                name="password"
                type="password"
                required
                style={{
                  width: "100%",
                  boxSizing:
                    "border-box",
                  padding: "14px",
                  borderRadius: "8px",
                  border:
                    "1px solid #cbd5e1",
                  marginBottom: "18px",
                }}
              />

              <button
                type="submit"
                style={{
                  width: "100%",
                  padding: "14px",
                  border: 0,
                  borderRadius: "8px",
                  background: "#0d5689",
                  color: "white",
                  fontWeight: "bold",
                }}
              >
                Ingresar
              </button>
            </form>
          </div>
        </section>
      </main>
    )
  }

  const supabaseConfig =
    obtenerSupabaseAdmin()

  const {
    data: configuracionPublica,
  } = await supabaseConfig
    .from("configuracion_publica")
    .select(
      "email_contacto, telefono_contacto, whatsapp, horario_atencion"
    )
    .eq("id", 1)
    .maybeSingle()

  const configuracionActiva = parametros.seccion === "configuracion" || [parametros.config_guardada,parametros.config_error,parametros.logo_guardado,parametros.logo_error,parametros.icono_guardado,parametros.icono_error].some(v=>v!==undefined)

  const mostrarNuevo =
    parametros.nuevo === "1"

  const mostrarBusqueda =
    parametros.buscar === "1"

  const terminoBusqueda =
    String(parametros.q ?? "").trim()

  const editarId =
    Number(parametros.editar ?? 0)

  let matriculadoEditar:
    MatriculadoAdmin | null = null

  if (editarId) {
    const matriculadoEncontrado =
      await obtenerMatriculadoPorId(
        editarId
      )

    matriculadoEditar =
      matriculadoEncontrado
        ? await prepararFotoAdministrador(
            matriculadoEncontrado
          )
        : null
  }

  const documentosEdicion = matriculadoEditar?.numero_matricula
    ? await Promise.all([
        supabaseConfig.rpc("renacli_documentos_habilitados", {p_id: matriculadoEditar.id}),
        supabaseConfig.from("documentos_pdf_renacli").select("codigo_documento").eq("matriculado_id", matriculadoEditar.id).eq("activo", true).order("generado_en", {ascending:false}).limit(1).maybeSingle(),
      ])
    : null
  const documentosEdicionHabilitados = documentosEdicion?.[0].data === true && !documentosEdicion[0].error && !documentosEdicion[1].error

  const renovarId =
    Number(parametros.renovar ?? 0)

  let matriculadoRenovar:
    MatriculadoAdmin | null = null

  if (renovarId) {
    matriculadoRenovar =
      await obtenerMatriculadoPorId(
        renovarId
      )
  }

  let resultados:
    MatriculadoAdmin[] = []

  if (
    mostrarBusqueda &&
    terminoBusqueda
  ) {
    const resultadosEncontrados =
      await buscarMatriculados(
        terminoBusqueda
      )

    resultados =
      await Promise.all(
        resultadosEncontrados.map(
          prepararFotoAdministrador
        )
      )
  }

  const documentosPorMatriculado =
    new Map<number, DocumentoPdfRenacli[]>()
  const habilitacionDocumentosPorMatriculado = new Map<number, "habilitado" | "restringido" | "error">()
  let errorConsultaDocumentos = false

  const reputacionPorMatriculado =
    new Map<number, ReputacionMatriculado>()

  if (resultados.length > 0) {
    const idsResultados =
      resultados.map(
        matriculado => matriculado.id
      )

    const supabaseDocumentos =
      obtenerSupabaseAdmin()

    // Verificar las mismas condiciones que exige el generador PDF.
    for (let i = 0; i < resultados.length; i += 10) {
      await Promise.all(resultados.slice(i, i + 10).map(async m => {
        if (!m.numero_matricula || m.registro_provisorio || estadoEfectivo(m) !== "vigente") {
          habilitacionDocumentosPorMatriculado.set(m.id, "restringido")
          return
        }
        const r = await supabaseDocumentos.rpc("renacli_documentos_habilitados", {p_id: m.id})
        habilitacionDocumentosPorMatriculado.set(m.id, r.error || typeof r.data !== "boolean" ? "error" : r.data ? "habilitado" : "restringido")
      }))
    }

    const {
      data: reputacionesData,
      error: errorReputaciones,
    } = await supabaseDocumentos
      .from("reputacion_matriculados")
      .select(
        "matriculado_id, total_calificaciones, promedio_estrellas, mostrar_publicamente"
      )
      .in("matriculado_id", idsResultados)

    if (errorReputaciones) {
      console.error(
        "[RENACLI] Error obteniendo reputación de matriculados:",
        errorReputaciones
      )
    } else {
      for (
        const reputacion of
        (reputacionesData ?? []) as ReputacionMatriculado[]
      ) {
        reputacionPorMatriculado.set(
          reputacion.matriculado_id,
          reputacion
        )
      }
    }

    const {
      data: documentosPdf,
      error: errorDocumentosPdf,
    } = await supabaseDocumentos
      .from("documentos_pdf_renacli")
      .select(
        "id, matriculado_id, codigo_documento, numero_matricula, estado, fecha_emision, fecha_vencimiento, generado_en, activo"
      )
      .in(
        "matriculado_id",
        idsResultados
      )
      .or("activo.eq.true,verificado_en.not.is.null")
      .order("generado_en", {
        ascending: false,
      })

    if (errorDocumentosPdf) {
      errorConsultaDocumentos = true
      console.error(
        "[RENACLI] Error obteniendo documentos PDF:",
        errorDocumentosPdf
      )
    } else {
      for (
        const documento of
        (documentosPdf ?? []) as DocumentoPdfRenacli[]
      ) {
        const actuales =
          documentosPorMatriculado.get(
            documento.matriculado_id
          ) ?? []

        actuales.push(documento)

        documentosPorMatriculado.set(
          documento.matriculado_id,
          actuales
        )
      }
    }
  }

  const todosMatriculados =
    await obtenerTodosMatriculados()

  const unicos = (valores: Array<string | null | undefined>) => Array.from(new Map(valores.map(v => String(v || "").trim()).filter(Boolean).map(v => [v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-AR"), v])).values()).sort((a,b)=>a.localeCompare(b,"es-AR"))
  const sugerenciasProvincia = unicos(["Buenos Aires","Catamarca","Chaco","Chubut","Ciudad Autónoma de Buenos Aires","Córdoba","Corrientes","Entre Ríos","Formosa","Jujuy","La Pampa","La Rioja","Mendoza","Misiones","Neuquén","Río Negro","Salta","San Juan","San Luis","Santa Cruz","Santa Fe","Santiago del Estero","Tierra del Fuego","Tucumán",...todosMatriculados.map(m=>m.provincia)])
  const sugerenciasLocalidad = unicos(todosMatriculados.map(m=>m.localidad))
  const opcionesEspecialidad = [
    "Instalación de aires acondicionados tipo split",
    "Mantenimiento y reparación de aires acondicionados tipo split",
    "Equipos de climatización piso-techo",
    "Diagnóstico y reparación de equipos Inverter",
    "Reparación y mantenimiento de heladeras",
    "Reparación y mantenimiento de freezers",
    "Refrigeración comercial: exhibidoras, vitrinas y conservadoras",
    "Instalación, mantenimiento y reparación de cámaras frigoríficas",
    "Instalación, mantenimiento y reparación de sistemas centrales de climatización",
    "Climatización y refrigeración doméstica y comercial"
  ]
  const sugerenciasEspecialidad = unicos(todosMatriculados.map(m=>m.especialidad))

  const provisorias = todosMatriculados.filter(m=>estadoEfectivo(m)==="provisoria")
  const vigentes = todosMatriculados.filter(
    m => estadoEfectivo(m) === "vigente"
  )
  const vencidas = todosMatriculados.filter(
    m => estadoEfectivo(m) === "vencida"
  )
  const suspendidas = todosMatriculados.filter(
    m => estadoEfectivo(m) === "suspendida"
  )
  const bajas = todosMatriculados.filter(
    m => estadoEfectivo(m) === "baja"
  )
  const proximasAVencer =
    todosMatriculados.filter(m => {
      if (estadoEfectivo(m) !== "vigente") {
        return false
      }
      const dias =
        diasHastaVencimiento(
          m.fecha_vencimiento
        )
      return (
        dias !== null &&
        dias >= 0 &&
        dias <= 30
      )
    })

  const listado = String(
    parametros.listado ?? ""
  )

  const matriculadosListado =
    listado === "navidad" ? todosMatriculados.filter(m=>!!m.numero_matricula) : listado === "provisorias" ? provisorias : listado === "vigentes"
      ? vigentes
      : listado === "vencidas"
        ? vencidas
        : listado === "suspendidas"
          ? suspendidas
          : listado === "bajas"
            ? bajas
            : listado === "proximas"
              ? proximasAVencer
              : []

  const visibles = Array.from(new Map([...resultados,...matriculadosListado].map(m=>[m.id,m])).values())
  const lecturasNavidad = new Map<number,string>()
  let errorLecturasNavidad=false
  const idsLecturas=Array.from(new Set([...visibles.map(m=>m.id),...(matriculadoEditar?[matriculadoEditar.id]:[])]))
  for(let i=0;i<idsLecturas.length;i+=100){
    const {data,error}=await supabaseConfig.from("renacli_mensajes_leidos").select("matriculado_id,leido_en").eq("mensaje_id",SALUDO_NAVIDAD_2026_ID).in("matriculado_id",idsLecturas.slice(i,i+100))
    if(error){errorLecturasNavidad=true;console.error("[RENACLI] Error consultando lectura del saludo",error.code);break}
    for(const item of data||[])lecturasNavidad.set(item.matriculado_id,item.leido_en)
  }
  const accesosPorMatriculado=new Map<number,{habilitada:boolean;dispositivo_vinculado_at:string|null}>()
  let errorAccesos=false
  for(let i=0;i<resultados.length;i+=100){
    const {data,error}=await supabaseConfig.from("credenciales_app_tecnico").select("matriculado_id,habilitada,dispositivo_vinculado_at").in("matriculado_id",resultados.slice(i,i+100).map(m=>m.id))
    if(error){errorAccesos=true;break}
    for(const item of data||[])accesosPorMatriculado.set(item.matriculado_id,item)
  }
  const pagosPorMatriculado = new Map<number,EstadoPagoPeriodo>()
  let errorPagos=false
  for(let i=0;i<visibles.length;i+=100){
    const grupo=visibles.slice(i,i+100)
    const porId=new Map(grupo.map(m=>[m.id,m]))
    let offset=0
    while(true){
      const {data,error}=await supabaseConfig.from("renacli_ordenes_pago").select("matriculado_id,matricula_snapshot,vencimiento_snapshot,estado,detalle,canal_pago").in("matriculado_id",grupo.map(m=>m.id)).eq("tipo","regularizacion").order("creado_en",{ascending:false}).order("id",{ascending:false}).range(offset,offset+499)
      if(error){errorPagos=true;console.error("[RENACLI] Error leyendo estados de pago",error.code);break}
      for(const pago of (data||[]) as EstadoPagoPeriodo[]){
        const m=porId.get(pago.matriculado_id)
        if(!m||m.numero_matricula!==pago.matricula_snapshot||m.fecha_vencimiento?.slice(0,10)!==pago.vencimiento_snapshot)continue
        const anterior=pagosPorMatriculado.get(m.id)
        if(!anterior||(anterior.estado==="cancelado"&&pago.estado!=="cancelado"))pagosPorMatriculado.set(m.id,pago)
      }
      if(!data||data.length<500)break
      offset+=500
    }
  }

  const tituloListado =
    listado === "navidad" ? "Lectura del saludo de Navidad 2026" : listado === "provisorias" ? "Registros provisorios" : listado === "vigentes"
      ? "Matrículas vigentes"
      : listado === "vencidas"
        ? "Matrículas vencidas"
        : listado === "suspendidas"
          ? "Matrículas suspendidas"
          : listado === "bajas"
            ? "Matrículas dadas de baja"
            : listado === "proximas"
              ? "Próximas a vencer (30 días)"
              : ""

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#eef5fa",
        fontFamily:
          "Arial, sans-serif",
      }}
    >
      <header
        style={{
          background: "#0d4f7c",
          color: "white",
          padding: "25px 40px",
          borderBottom:
            "4px solid #35c4cf",
          display: "flex",
          justifyContent:
            "space-between",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div>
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
            Registro Nacional de
            Climatización y Refrigeración
          </p>
        </div>

        <form action={cerrarSesion}>
          <button
            type="submit"
            style={{
              padding: "10px 16px",
              borderRadius: "8px",
              border:
                "1px solid white",
              background:
                "transparent",
              color: "white",
              fontWeight: "bold",
            }}
          >
            Cerrar sesión
          </button>
        </form>
      </header>

      <section
        style={{
          maxWidth: "1100px",
          margin: "40px auto",
          padding: "0 20px",
        }}
      >
        <p
          style={{
            color: "#64748b",
            fontSize: "13px",
            fontWeight: "bold",
            letterSpacing: "1px",
          }}
        >
          ADMINISTRACIÓN
        </p>

        <h2
          style={{
            fontSize: "32px",
            color: "#172033",
          }}
        >
          {configuracionActiva ? "Configuración de RENACLI" : "Panel de matriculados"}
        </h2>


        {parametros.creado === "1" && (
          <Aviso
            texto={`Matriculado creado correctamente. Matrícula asignada: ${
              parametros.rnc || "RNC asignado"
            }.`}
            tipo="ok"
          />
        )}

        {parametros.creado === "1" &&
          rncDisponibles !== null &&
          Number.isFinite(rncDisponibles) &&
          rncDisponibles >= 11 &&
          rncDisponibles <= 100 && (
            <div
              style={{
                padding: "16px",
                marginBottom: "22px",
                borderRadius: "10px",
                background: "#fffbeb",
                border: "1px solid #fbbf24",
                color: "#92400e",
                fontWeight: "bold",
              }}
            >
              Atención: quedan {rncDisponibles} matrículas RNC disponibles.
            </div>
          )}

        {parametros.creado === "1" &&
          rncDisponibles !== null &&
          Number.isFinite(rncDisponibles) &&
          rncDisponibles >= 1 &&
          rncDisponibles <= 10 && (
            <div
              style={{
                padding: "16px",
                marginBottom: "22px",
                borderRadius: "10px",
                background: "#fff1f2",
                border: "1px solid #fb7185",
                color: "#be123c",
                fontWeight: "bold",
              }}
            >
              URGENTE: quedan solamente {rncDisponibles} matrículas RNC disponibles.
              Debe ampliarse el sistema de numeración antes de agotarlas.
            </div>
          )}

        {parametros.creado === "1" &&
          rncDisponibles === 0 && (
            <div
              style={{
                padding: "16px",
                marginBottom: "22px",
                borderRadius: "10px",
                background: "#fff1f2",
                border: "2px solid #e11d48",
                color: "#9f1239",
                fontWeight: "bold",
              }}
            >
              No quedan números RNC disponibles. Debe ampliarse el formato de numeración
              antes de continuar con nuevas matrículas.
            </div>
          )}

        {parametros.mensaje==="bonificado"&&<Aviso texto="Bonificación registrada para el período indicado. No se modificó la vigencia." tipo="ok"/>}
        {parametros.error==="bonificacion_existente"&&<Aviso texto="No se puede bonificar: ya existe un cobro, pago o bonificación para este período. Revisá Gestión de pagos." tipo="error"/>}
        {(parametros.error==="bonificacion"||parametros.error==="bonificacion_datos")&&<Aviso texto="No se pudo registrar la bonificación. Verificá la matrícula, el vencimiento vigente y el motivo." tipo="error"/>}
        {parametros.mensaje ===
          "foto" && (
          <Aviso
            texto="Foto guardada correctamente. Ya aparecerá en el carnet."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "foto" && (
          <Aviso
            texto="No fue posible guardar la foto. Usá una imagen JPG, PNG o WEBP de hasta 10 MB."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "pdf_anulado" && (
          <Aviso
            texto="Documento PDF anulado correctamente. Su código y QR seguirán siendo verificables, pero ahora aparecerá como ANULADO."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "pdf_anular" && (
          <Aviso
            texto="No fue posible anular el documento PDF."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "editado" && (
          <Aviso
            texto="Datos actualizados correctamente."
            tipo="ok"
          />
        )}

        {parametros.mensaje ===
          "categoria" && (
          <Aviso
            texto="Categoría técnica actualizada correctamente. La misma matrícula RNC conserva su número y utilizará esta categoría en las credenciales vinculadas."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "categoria" && (
          <Aviso
            texto="No fue posible actualizar la categoría técnica."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "estrellas" && (
          <Aviso
            texto="Estrellas del matriculado actualizadas correctamente."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "estrellas" && (
          <Aviso
            texto="No fue posible actualizar las estrellas del matriculado."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "estado" && (
          <Aviso
            texto="Estado actualizado correctamente."
            tipo="ok"
          />
        )}

        {parametros.mensaje ===
          "renovado" && (
          <Aviso
            texto="Matrícula renovada correctamente. La nueva vigencia ya se calcula automáticamente."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "renovar" && (
          <Aviso
            texto="No fue posible renovar la matrícula."
            tipo="error"
          />
        )}

        {parametros.error ===
          "fechas" && (
          <Aviso
            texto="La fecha de vencimiento no puede ser anterior a la fecha de acreditación."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "baja" && (
          <Aviso
            texto="El matriculado fue dado de baja. El número RNC permanece reservado y no se libera."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "baja" && (
          <Aviso
            texto="No fue posible completar la baja."
            tipo="error"
          />
        )}

        {parametros.mensaje ===
          "baja_definitiva" && (
          <Aviso
            texto="Baja definitiva realizada. El número RNC fue liberado y ya puede asignarse nuevamente."
            tipo="ok"
          />
        )}

        {parametros.error ===
          "baja_definitiva_plazo" && (
          <Aviso
            texto="La baja definitiva no puede realizarse todavía. Deben cumplirse 5 años consecutivos desde el vencimiento."
            tipo="error"
          />
        )}

        {parametros.error ===
          "baja_definitiva" && (
          <Aviso
            texto="No fue posible completar la baja definitiva."
            tipo="error"
          />
        )}

        {parametros.error ===
          "estado" && (
          <Aviso
            texto="No fue posible cambiar el estado."
            tipo="error"
          />
        )}

        {parametros.config_guardada ===
          "1" && (
          <Aviso
            texto="Datos de contacto públicos actualizados correctamente."
            tipo="ok"
          />
        )}

        {parametros.config_error ===
          "1" && (
          <Aviso
            texto="No fue posible guardar los datos de contacto públicos."
            tipo="error"
          />
        )}

        {configuracionActiva && <>
        <section style={{...tarjeta,marginBottom:"24px",borderLeft:"5px solid #1b3a6b"}}><h2 style={{fontSize:18,fontWeight:"bold",color:"#172033"}}>Credenciales PVC — diseño anual</h2><p style={{color:"#475569",margin:"10px 0"}}>Elegí el año y color, revisá el diseño y actualizá las credenciales únicamente con tu confirmación.</p><a href="/administrador/credenciales" style={{display:"inline-block",padding:"12px 18px",background:"#1b3a6b",color:"white",borderRadius:8,fontWeight:700,textDecoration:"none"}}>Gestionar diseño y actualización masiva</a></section>
        <section style={{...tarjeta,marginBottom:"24px"}}>
          <h2 style={{fontSize:18,fontWeight:"bold",color:"#172033"}}>Usuarios y permisos</h2>
          <p style={{color:"#475569",margin:"10px 0"}}>Creá operadores con acceso independiente al portal de matriculación y definí los permisos de cada usuario.</p>
          <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
            <a href="/administrador/usuarios" style={{display:"inline-block",padding:"12px 18px",background:"#1b3a6b",color:"white",borderRadius:8,fontWeight:700,textDecoration:"none"}}>Administrar usuarios</a>
            <a href="/operador" target="_blank" rel="noopener noreferrer" style={{display:"inline-block",padding:"12px 18px",background:"#15803d",color:"white",borderRadius:8,fontWeight:700,textDecoration:"none"}}>Abrir portal de matriculación</a>
          </div>
        </section>
        <section style={{...tarjeta,marginBottom:"24px",borderLeft:"5px solid #0f766e"}}>
          <h2 style={{fontSize:18,fontWeight:"bold",color:"#0f766e"}}>Copias de seguridad</h2>
          <p style={{color:"#475569",margin:"10px 0"}}>Configuración de respaldos externos, retención y horario. Consultá el estado de la integración de Google Drive.</p>
          <a href="/administrador/respaldos" style={{display:"inline-block",padding:"12px 18px",background:"#0f766e",color:"white",borderRadius:8,fontWeight:700,textDecoration:"none"}}>Gestionar copias de seguridad</a>
        </section>
        <p style={{fontWeight:700,color:"#475569",margin:"18px 0 10px"}}>Ajustes avanzados de identidad y contacto · desplegá solo lo que necesites modificar.</p>
        <details open={parametros.logo_guardado === "1" || !!parametros.logo_error} style={{ ...tarjeta, marginBottom: "24px", borderLeft:"5px solid #64748b" }}>
          <summary style={{ cursor: "pointer", fontWeight: "bold", fontSize: "18px", color: "#172033" }}>
            Identidad visual — Logo RENACLI · Desplegar
          </summary>
          <p style={{ color: "#64748b", marginTop: "14px", lineHeight: 1.5 }}>
            Subí un PNG con fondo transparente. Se ajustará automáticamente al encabezado sin deformarse.
            El cambio no requiere modificar el código.
          </p>
          {parametros.logo_guardado === "1" && <Aviso texto="Logo actualizado correctamente." tipo="ok" />}
          {parametros.logo_error && <Aviso texto="No se pudo guardar el logo. Usá un PNG válido de hasta 2 MB." tipo="error" />}
          <div style={{ padding: "12px", background: "#104875", borderRadius: "10px", marginBottom: "14px", display: "inline-block" }}>
            <img src={`/api/identidad/logo?v=${parametros.logo_version || "actual"}`} alt="Logo actual RENACLI (si ya fue cargado)" style={{ maxWidth: "300px", maxHeight: "100px", objectFit: "contain" }} />
          </div>
          <form action={guardarLogoRenacli} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "14px" }}>
            <label htmlFor="archivo-logo-renacli" style={{ display: "inline-flex", padding: "14px 20px", borderRadius: "9px", background: "#e0f2fe", color: "#075985", border: "2px solid #0284c7", cursor: "pointer", fontWeight: 700, minHeight: "48px", alignItems: "center" }}>
              Seleccionar imagen PNG
            </label>
            <input
              id="archivo-logo-renacli"
              name="logo"
              type="file"
              accept=".png,image/png"
              required
              aria-label="Elegir logo PNG de RENACLI"
              style={{ display: "block", width: "100%", maxWidth: "340px", fontSize: "16px", padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "#fff", color: "#172033" }}
            />
            <button type="submit" style={{ padding: "14px 20px", minHeight: "48px", borderRadius: "8px", background: "#0d74bc", color: "white", border: 0, cursor: "pointer", fontWeight: "bold" }}>
              Guardar y aplicar logo
            </button>
          </form>
        </details>

        <details open={parametros.icono_guardado === "1" || !!parametros.icono_error} style={{ ...tarjeta, marginBottom: "24px", borderLeft:"5px solid #64748b" }}>
          <summary style={{ cursor: "pointer", fontWeight: "bold", fontSize: "18px", color: "#172033" }}>
            Ícono de la aplicación RENACLI Credencial · Desplegar
          </summary>
          <p style={{ color: "#64748b", marginTop: "14px", lineHeight: 1.5 }}>
            Elegí una imagen PNG cuadrada de 192 a 2048 píxeles y hasta 2 MB.
            Se aplicará a las nuevas instalaciones. Android puede conservar el ícono anterior en aplicaciones ya instaladas.
          </p>
          {parametros.icono_guardado === "1" && <Aviso texto="Ícono guardado. Las nuevas instalaciones utilizarán la imagen actualizada." tipo="ok" />}
          {parametros.icono_error && <Aviso texto="No se pudo guardar. Usá un PNG cuadrado de 192 a 2048 píxeles, máximo 2 MB." tipo="error" />}
          <div style={{ marginBottom: "14px" }}>
            <img src={`/api/identidad/icono-credencial?v=${parametros.icono_version || "actual"}`} alt="Ícono actual de la aplicación" style={{ width: "96px", height: "96px", borderRadius: "20px", objectFit: "contain", background: "#0b3553" }} />
          </div>
          <form action={guardarIconoCredencial} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "14px" }}>
            <input name="icono" type="file" accept=".png,image/png" required aria-label="Seleccionar ícono PNG cuadrado" style={{ display: "block", maxWidth: "340px", width: "100%", padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px" }} />
            <button type="submit" style={{ padding: "14px 20px", minHeight: "48px", borderRadius: "8px", background: "#0d74bc", color: "white", border: 0, cursor: "pointer", fontWeight: "bold" }}>
              Guardar ícono de la aplicación
            </button>
          </form>
        </details>

        <details open={parametros.config_guardada === "1" || !!parametros.config_error}
          style={{
            ...tarjeta,
            marginBottom: "24px",
          }}
        >
          <summary
            style={{
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: "18px",
              color: "#172033",
            }}
          >
            Datos de contacto públicos · Desplegar
          </summary>

          <p
            style={{
              color: "#64748b",
              lineHeight: 1.5,
              marginTop: "14px",
            }}
          >
            Estos datos podrán mostrarse
            en las páginas públicas de
            RENACLI. Podés modificarlos
            desde aquí sin entrar al
            código del sitio.
          </p>

          <form
            action={
              guardarConfiguracionPublica
            }
            style={{
              marginTop: "18px",
            }}
          >
            <div style={grilla}>
              <label>
                <span style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "8px",
                  color: "#334155",
                }}>
                  Correo electrónico
                </span>
                <input
                  name="email_contacto"
                  type="email"
                  defaultValue={
                    configuracionPublica
                      ?.email_contacto ??
                    ""
                  }
                  placeholder="contacto@renacli..."
                  style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                }}
                />
              </label>

              <label>
                <span style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "8px",
                  color: "#334155",
                }}>
                  Teléfono
                </span>
                <input
                  name="telefono_contacto"
                  type="text"
                  defaultValue={
                    configuracionPublica
                      ?.telefono_contacto ??
                    ""
                  }
                  placeholder="Ej.: 11 1234-5678"
                  style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                }}
                />
              </label>

              <label>
                <span style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "8px",
                  color: "#334155",
                }}>
                  WhatsApp
                </span>
                <input
                  name="whatsapp"
                  type="text"
                  defaultValue={
                    configuracionPublica
                      ?.whatsapp ??
                    ""
                  }
                  placeholder="Ej.: 5491112345678"
                  style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                }}
                />
              </label>

              <label>
                <span style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "8px",
                  color: "#334155",
                }}>
                  Horario de atención
                </span>
                <input
                  name="horario_atencion"
                  type="text"
                  defaultValue={
                    configuracionPublica
                      ?.horario_atencion ??
                    ""
                  }
                  placeholder="Ej.: Lunes a viernes de 9 a 18 hs"
                  style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                }}
                />
              </label>
            </div>

            <div
              style={{
                marginTop: "18px",
              }}
            >
              <button
                type="submit"
                style={botonAzul}
              >
                Guardar datos de contacto
              </button>
            </div>
          </form>
        </details>
        </>}

        {configuracionActiva ? null : matriculadoEditar ? (
          <div
            style={tarjeta}
          >
            <div className="mb-6 flex flex-wrap items-start gap-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              {matriculadoEditar.foto_url_visualizacion ? (
                <img src={matriculadoEditar.foto_url_visualizacion} alt="Foto del técnico" className="h-36 w-28 rounded-lg border border-slate-300 object-cover" />
              ) : (
                <div className="flex h-36 w-28 items-center justify-center rounded-lg border border-dashed border-slate-400 bg-white p-2 text-center text-sm text-slate-600">Sin foto</div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-xl font-bold text-blue-950">Editar matriculado</h3>
                <p className="mt-1 text-lg font-semibold">{matriculadoEditar.apellido_nombre || "Sin nombre"}</p>
                <p className="mt-1">Matrícula: <strong>{matriculadoEditar.numero_matricula || "Sin matrícula"}</strong> · {matriculadoEditar.registro_provisorio ? "Provisoria" : (matriculadoEditar.estado || "Sin estado")}</p>
                {matriculadoEditar.numero_matricula&&<EstadoSaludoNavidad fecha={lecturasNavidad.get(matriculadoEditar.id)} error={errorLecturasNavidad}/>}
                {matriculadoEditar.registro_provisorio&&matriculadoEditar.numero_matricula&&<a href={"/administrador/pendientes?id="+matriculadoEditar.id+"#liberar-matricula"} className="mt-3 inline-block rounded-lg bg-red-800 px-4 py-2 font-bold text-white hover:bg-red-900">Liberar matrícula</a>}
                <div className="mt-4 rounded-lg border border-blue-200 bg-white p-3">
                  <h4 className="mb-1 font-bold text-blue-950">Credencial y documentos</h4>
                  <p className="mb-3 text-sm text-slate-600">Guardá los cambios antes de emitir. Los PDF nuevos incluyen frente y dorso para tarjeta PVC (85,60 × 53,98 mm). Imprimir a tamaño real, sin ajustar a la página.</p>
                  {documentosEdicionHabilitados && matriculadoEditar.numero_matricula ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={"/administrador/carnet/"+matriculadoEditar.id} className="rounded-lg border border-blue-950 bg-white px-4 py-2 text-sm font-bold text-blue-950 hover:bg-blue-50">Vista de credencial</a>
                      <BotonPdfCarnet matriculadoId={matriculadoEditar.id} numeroMatricula={matriculadoEditar.numero_matricula} codigoPdfVigente={documentosEdicion?.[1].data?.codigo_documento || null}/>
                    </div>
                  ) : <p className="text-sm font-semibold text-amber-900">{documentosEdicion?.some(r=>r.error) ? "No se pudo comprobar la habilitación. Actualizá la ficha." : "Documentos disponibles únicamente con matrícula definitiva, vigente y acreditada."}</p>}
                </div>
              </div>
            </div>

            <form
              action={
                editarMatriculado
              }
            >
              <input
                type="hidden"
                name="id"
                value={
                  matriculadoEditar.id
                }
              />

              <div
                style={grilla}
              >
                <Campo
                  nombre="apellido_nombre"
                  etiqueta="Apellido y nombre"
                  valor={
                    matriculadoEditar.apellido_nombre
                  }
                  requerido
                />

                <Campo
                  nombre="dni"
                  etiqueta="DNI"
                  valor={
                    matriculadoEditar.dni
                  }
                  requerido
                />

                <Campo
                  nombre="telefono"
                  etiqueta="Teléfono"
                  valor={
                    matriculadoEditar.telefono
                  }
                />

                <Campo
                  nombre="email"
                  etiqueta="Email"
                  tipo="email"
                  valor={
                    matriculadoEditar.email
                  }
                />

                <Campo
                  nombre="domicilio"
                  etiqueta="Domicilio"
                  valor={
                    matriculadoEditar.domicilio
                  }
                />

                <Campo
                  nombre="localidad"
                  sugerencias={sugerenciasLocalidad}
                  etiqueta="Localidad"
                  valor={
                    matriculadoEditar.localidad
                  }
                  requerido
                />

                <Campo
                  nombre="provincia"
                  sugerencias={sugerenciasProvincia}
                  etiqueta="Provincia"
                  valor={
                    matriculadoEditar.provincia
                  }
                  requerido
                />

                <EspecialidadesMatricula key={"editar-"+matriculadoEditar.id} opciones={opcionesEspecialidad} anteriores={sugerenciasEspecialidad} valor={matriculadoEditar.especialidad}/>

                <label style={{ display: "block" }}>
                  <span style={{ display: "block", fontWeight: "bold", marginBottom: "8px" }}>Categoría técnica</span>
                  <select name="categoria_tecnica" defaultValue={matriculadoEditar.categoria_tecnica || "base"} required style={{ width: "100%", boxSizing: "border-box", padding: "12px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "white" }}>
                    <option value="base">Técnico acreditado — Climatización y refrigeración</option>
                    <option value="inverter">Técnico avanzado — Tecnología Inverter</option>
                    <option value="superior">Técnico superior — Inverter, piso-techo, centrales y cámaras</option>
                  </select>
                  <small style={{ display: "block", marginTop: "6px", color: "#64748b", lineHeight: 1.4 }}>La ampliación se autoriza manualmente luego de comprobar la documentación presentada.</small>
                </label>

                <Campo
                  nombre="fecha_emision"
                  etiqueta="Fecha de emisión"
                  tipo="date"
                  valor={
                    matriculadoEditar.fecha_emision
                  }
                />

                <Campo
                  nombre="fecha_vencimiento"
                  etiqueta="Fecha de vencimiento"
                  tipo="date"
                  valor={
                    matriculadoEditar.fecha_vencimiento
                  }
                />
              </div>

              <label
                style={{
                  display: "block",
                  marginTop: "20px",
                  fontWeight: "bold",
                }}
              >
                Observaciones

                <textarea
                  name="observaciones"
                  defaultValue={
                    matriculadoEditar.observaciones ??
                    ""
                  }
                  rows={4}
                  style={{
                    display: "block",
                    width: "100%",
                    boxSizing:
                      "border-box",
                    marginTop: "8px",
                    padding: "13px",
                    borderRadius: "8px",
                    border:
                      "1px solid #cbd5e1",
                  }}
                />
              </label>

              <div
                style={botonera}
              >
                <button
                  type="submit"
                  style={botonAzul}
                >
                  Guardar cambios
                </button>

                <a
                  href={`/administrador?buscar=1&q=${encodeURIComponent(
                    terminoBusqueda ||
                      matriculadoEditar.apellido_nombre ||
                      ""
                  )}`}
                  style={botonBlanco}
                >
                  Cancelar
                </a>
              </div>
            </form>

            <div
              id="foto-matriculado"
              style={{
                marginTop: "24px",
                scrollMarginTop: "180px",
              }}
            >
              <FotoMatriculado
                matriculadoId={
                  matriculadoEditar.id
                }
                action={
                  guardarFotoMatriculado
                }
              />
            </div>
          </div>
        ) : matriculadoRenovar ? (
          <div style={tarjeta}>
            <h3>Renovar matrícula</h3>

            <p>
              Técnico:{" "}
              <strong>
                {matriculadoRenovar.apellido_nombre ||
                  "Sin nombre"}
              </strong>
            </p>

            <p>
              Matrícula:{" "}
              <strong>
                {matriculadoRenovar.numero_matricula ||
                  "Sin matrícula"}
              </strong>
            </p>

            <div
              style={{
                marginTop: "20px",
                padding: "16px",
                background: "#f8fafc",
                border: "1px solid #d7e0e7",
                borderRadius: "9px",
              }}
            >
              <div>
                <strong>
                  Fecha de acreditación original:
                </strong>{" "}
                {formatearFecha(
                  matriculadoRenovar.fecha_emision
                )}
              </div>

              <div
                style={{
                  marginTop: "8px",
                  color: "#64748b",
                }}
              >
                Esta fecha original se conserva y no
                se modifica al renovar.
              </div>
            </div>

            <p
              style={{
                color: "#64748b",
                marginTop: "22px",
                marginBottom: "24px",
              }}
            >
              El sistema propone automáticamente la
              renovación desde la fecha en que vence
              actualmente y calcula un año más. Si la
              renovación se realiza más tarde, podés
              modificar ambas fechas antes de
              confirmar.
            </p>

            <form action={renovarMatriculado}>
              <input
                type="hidden"
                name="id"
                value={matriculadoRenovar.id}
              />

              <input
                type="hidden"
                name="q"
                value={
                  terminoBusqueda ||
                  matriculadoRenovar.numero_matricula ||
                  matriculadoRenovar.dni ||
                  matriculadoRenovar.apellido_nombre ||
                  ""
                }
              />

              <div style={grilla}>
                <Campo
                  nombre="fecha_renovacion"
                  etiqueta="Nueva fecha de renovación"
                  tipo="date"
                  valor={
                    matriculadoRenovar.fecha_vencimiento ||
                    fechaHoyArgentina()
                  }
                  requerido
                />

                <Campo
                  nombre="fecha_vencimiento"
                  etiqueta="Nuevo vencimiento (+ 1 año)"
                  tipo="date"
                  valor={sumarUnAnio(
                    matriculadoRenovar.fecha_vencimiento ||
                      fechaHoyArgentina()
                  )}
                  requerido
                />
              </div>

              <div
                style={{
                  marginTop: "18px",
                  padding: "14px",
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  borderRadius: "9px",
                  color: "#1e3a8a",
                }}
              >
                Las fechas aparecen precargadas para
                una renovación anual. Si hubo demora,
                simplemente cambialas antes de guardar.
              </div>

              {(
                matriculadoRenovar.estado || ""
              )
                .toLowerCase()
                .includes("suspend") && (
                <div
                  style={{
                    marginTop: "20px",
                    padding: "15px",
                    background: "#fffbeb",
                    border:
                      "1px solid #fde68a",
                    borderRadius: "9px",
                    color: "#92400e",
                  }}
                >
                  Esta matrícula está suspendida.
                  Podés renovar la vigencia, pero
                  continuará SUSPENDIDA hasta que la
                  rehabilites desde administración.
                </div>
              )}

              <div style={botonera}>
                <button
                  type="submit"
                  style={botonVerde}
                >
                  Confirmar renovación
                </button>

                <a
                  href={`/administrador?buscar=1&q=${encodeURIComponent(
                    terminoBusqueda ||
                    matriculadoRenovar.numero_matricula ||
                    matriculadoRenovar.dni ||
                    matriculadoRenovar.apellido_nombre ||
                    ""
                  )}`}
                  style={botonBlanco}
                >
                  Cancelar
                </a>
              </div>
            </form>
          </div>
        ) : mostrarNuevo ? (
          <div style={tarjeta}>
            <h3>
              Nuevo matriculado
            </h3>

            <form
              action={
                crearMatriculado
              }
            >
              <div
                style={grilla}
              >
                <Campo
                  nombre="apellido_nombre"
                  etiqueta="Apellido y nombre"
                  requerido
                />

                <Campo
                  nombre="dni"
                  etiqueta="DNI"
                  requerido
                />

                <EspecialidadesMatricula key="nueva-matricula" opciones={opcionesEspecialidad} anteriores={sugerenciasEspecialidad}/>

                <input type="hidden" name="categoria_tecnica" value="base" />

                <div style={{ padding: "12px", borderRadius: "8px", border: "1px solid #bfdbfe", background: "#eff6ff", color: "#1e3a5f", lineHeight: 1.45 }}>
                  <strong>Categoría inicial: Técnico acreditado</strong><br />
                  Las ampliaciones a Inverter o Superior se habilitan posteriormente desde el administrador, una vez comprobada la documentación.
                </div>

                <Campo
                  nombre="telefono"
                  etiqueta="Teléfono"
                />

                <Campo
                  nombre="localidad"
                  sugerencias={sugerenciasLocalidad}
                  etiqueta="Localidad"
                  requerido
                />

                <Campo
                  nombre="provincia"
                  sugerencias={sugerenciasProvincia}
                  etiqueta="Provincia"
                  requerido
                />

                <Campo
                  nombre="fecha_emision"
                  etiqueta="Fecha de emisión"
                  tipo="date"
                  requerido
                />

                <Campo
                  nombre="fecha_vencimiento"
                  etiqueta="Fecha de vencimiento"
                  tipo="date"
                  requerido
                />
              </div>

              <FotoMatriculado
                modo="alta"
              />

              <div
                style={botonera}
              >
                <button
                  style={botonAzul}
                >
                  Guardar y generar matrícula
                </button>

                <a
                  href="/administrador"
                  style={botonBlanco}
                >
                  Cancelar
                </a>
              </div>
            </form>
          </div>
        ) : mostrarBusqueda ? (
          <>
            <div style={tarjeta}>
              <h3>
                Buscar matriculado
              </h3>

              <form
                action="/administrador"
                method="get"
              >
                <input
                  type="hidden"
                  name="buscar"
                  value="1"
                />

                <div
                  style={botonera}
                >
                  <input
                    name="q"
                    defaultValue={
                      terminoBusqueda
                    }
                    placeholder="RNC, DNI, apellido o nombre"
                    style={{
                      flex:
                        "1 1 350px",
                      padding: "14px",
                      borderRadius:
                        "8px",
                      border:
                        "1px solid #cbd5e1",
                    }}
                  />

                  <button
                    style={botonAzul}
                  >
                    Buscar
                  </button>

                  <a
                    href="/administrador"
                    style={botonBlanco}
                  >
                    Volver
                  </a>
                </div>
              </form>
            </div>

            {resultados.map(
              matriculado => {
                const estado =
                  estadoEfectivo(
                    matriculado
                  )

                const suspendida =
                  estado.includes(
                    "suspend"
                  )

                const baja =
                  estado.includes(
                    "baja"
                  )

                const confirmarBaja =
                  Number(
                    parametros.baja ??
                      0
                  ) ===
                  matriculado.id

                const confirmarBajaDefinitiva =
                  Number(
                    parametros.baja_definitiva ??
                      0
                  ) ===
                  matriculado.id

                const habilitaBajaDefinitiva =
                  puedeBajaDefinitiva(
                    matriculado.fecha_vencimiento
                  )

                const documentosPdf =
                  documentosPorMatriculado.get(
                    matriculado.id
                  ) ?? []

                const reputacion =
                  reputacionPorMatriculado.get(
                    matriculado.id
                  )

                const usaValoracionReal =
                  reputacion?.mostrar_publicamente === true &&
                  reputacion.promedio_estrellas != null

                const valorEstrellas = usaValoracionReal
                  ? Number(reputacion?.promedio_estrellas ?? 0)
                  : Number(matriculado.estrellas_manuales ?? 0)

                const totalComentarios = Number(
                  reputacion?.total_calificaciones ?? 0
                )

                return (
                  <div
                    key={
                      matriculado.id
                    }
                    style={{
                      ...tarjeta,
                      marginTop:
                        "20px",
                    }}
                  >
                    <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}>
                      <div><h3>{matriculado.apellido_nombre}</h3><p><strong>{matriculado.numero_matricula||"SIN MATRÍCULA"}</strong></p>{matriculado.numero_matricula&&<EstadoSaludoNavidad fecha={lecturasNavidad.get(matriculado.id)} error={errorLecturasNavidad}/>}</div>
                      <EstadoPagoMatriculado m={matriculado} pago={pagosPorMatriculado.get(matriculado.id)} error={errorPagos} q={terminoBusqueda}/>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        flexWrap: "wrap",
                        margin: "12px 0 18px",
                      }}
                    >
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          padding: "8px 12px",
                          borderRadius: "10px",
                          border: "1px solid #fde68a",
                          background: "#fffbeb",
                        }}
                        aria-label={`${valorEstrellas.toFixed(1)} de 5 estrellas`}
                      >
                        {[1, 2, 3, 4, 5].map(estrella => (
                          <span
                            key={estrella}
                            style={{
                              color:
                                estrella <= Math.round(valorEstrellas)
                                  ? usaValoracionReal
                                    ? "#d97706"
                                    : "#facc15"
                                  : "#cbd5e1",
                              fontSize: "21px",
                              lineHeight: 1,
                            }}
                          >
                            ★
                          </span>
                        ))}

                        <strong
                          style={{
                            marginLeft: "6px",
                            color: "#475569",
                            fontSize: "13px",
                          }}
                        >
                          {valorEstrellas > 0
                            ? `${valorEstrellas.toFixed(
                                usaValoracionReal ? 2 : 0
                              )} / 5`
                            : "Sin valoración"}
                        </strong>
                      </div>

                      <a
                        href={`/administrador/comunicaciones?tab=calificaciones&tecnico=${matriculado.id}#tecnico-${matriculado.id}`}
                        style={{
                          ...botonBlanco,
                          padding: "9px 13px",
                          fontSize: "13px",
                        }}
                      >
                        Ver comentarios ({totalComentarios})
                      </a>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "18px",
                        flexWrap: "wrap",
                        margin: "18px 0 22px",
                        padding: "16px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        background: "#f8fafc",
                      }}
                    >
                      {matriculado.foto_url_visualizacion ? (
                        <img
                          src={matriculado.foto_url_visualizacion}
                          alt={`Foto de ${
                            matriculado.apellido_nombre ||
                            "matriculado"
                          }`}
                          style={{
                            width: "120px",
                            height: "145px",
                            objectFit: "cover",
                            borderRadius: "12px",
                            border:
                              "1px solid #cbd5e1",
                            background: "white",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: "120px",
                            height: "145px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            textAlign: "center",
                            padding: "10px",
                            borderRadius: "12px",
                            border:
                              "1px dashed #94a3b8",
                            background: "white",
                            color: "#64748b",
                            fontWeight: "bold",
                            fontSize: "13px",
                          }}
                        >
                          Sin foto cargada
                        </div>
                      )}

                      <div>
                        <p
                          style={{
                            margin: "0 0 6px",
                            fontWeight: "bold",
                            color: "#172033",
                          }}
                        >
                          Foto del matriculado
                        </p>

                        <p
                          style={{
                            margin: 0,
                            color:
                              matriculado.foto_url
                                ? "#15803d"
                                : "#b45309",
                            fontWeight: "bold",
                            fontSize: "14px",
                          }}
                        >
                          {matriculado.foto_url
                            ? "Foto cargada"
                            : "Falta cargar foto"}
                        </p>

                        <p
                          style={{
                            margin: "6px 0 0",
                            color: "#64748b",
                            fontSize: "13px",
                            maxWidth: "310px",
                            lineHeight: 1.45,
                          }}
                        >
                          Revisá que el rostro esté
                          centrado y que la imagen sea
                          adecuada para la credencial.
                        </p>
                        <a href={`/administrador?buscar=1&q=${encodeURIComponent(terminoBusqueda)}&editar=${matriculado.id}#foto-matriculado`} className="mt-3 inline-block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50">
                          {matriculado.foto_url ? "Cambiar foto" : "Cargar foto"}
                        </a>
                      </div>
                    </div>

                    <section style={{margin:"0 0 22px",padding:"16px",border:"1px solid #93c5fd",borderRadius:"12px",background:"#eff6ff",width:"100%",boxSizing:"border-box",minWidth:0}}>
                        
                        <h4 className="m-0 text-base font-bold text-blue-950">Credencial y documentos</h4>
                        <p className="mb-3 mt-1 text-sm text-slate-600">Tarjeta PVC · Frente y dorso · 85,60 × 53,98 mm</p>
                        {habilitacionDocumentosPorMatriculado.get(matriculado.id) === "habilitado" && !errorConsultaDocumentos && matriculado.numero_matricula ? (
                          <div style={{display:"flex",flexWrap:"wrap",alignItems:"flex-start",gap:10}}>
                            <BotonPdfCarnet matriculadoId={matriculado.id} numeroMatricula={matriculado.numero_matricula} codigoPdfVigente={documentosPdf.find(d=>d.activo)?.codigo_documento || null}/>
                            <a href={`/administrador/carnet/${matriculado.id}`} style={botonBlanco}>Ver credencial</a>
                          </div>
                        ) : (
                          <p className="rounded-lg bg-amber-50 p-2 text-sm font-semibold text-amber-900">{errorConsultaDocumentos || habilitacionDocumentosPorMatriculado.get(matriculado.id)==="error" ? "No se pudo comprobar la documentación. Actualizá la ficha." : "Emisión disponible con matrícula definitiva, vigente y acreditada."}</p>
                        )}
                        <a href={`/administrador?buscar=1&q=${encodeURIComponent(terminoBusqueda)}&editar=${matriculado.id}`} className="mt-3 inline-block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-blue-950 hover:bg-blue-50">Editar datos del matriculado</a>
                        <p className="mb-0 mt-2 text-xs text-slate-500">Imprimir al 100%, sin ajustar a la página. QR delantero: verificar. QR trasero: valorar.</p>
                    </section>

                    <div
                      style={{
                        margin: "0 0 22px",
                        padding: "16px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        background: consentimientoAceptado(
                          matriculado
                        )
                          ? "#f0fdf4"
                          : "#fffbeb",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent:
                            "space-between",
                          gap: "12px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          <p
                            style={{
                              margin: 0,
                              color: "#64748b",
                              fontSize: "12px",
                              fontWeight: "bold",
                              textTransform:
                                "uppercase",
                              letterSpacing:
                                "0.06em",
                            }}
                          >
                            Consentimiento del técnico
                          </p>

                          <p
                            style={{
                              margin: "5px 0 0",
                              fontWeight: "bold",
                              color: "#172033",
                            }}
                          >
                            {consentimientoAceptado(
                              matriculado
                            )
                              ? "Consentimiento aceptado"
                              : "Consentimiento pendiente"}
                          </p>
                        </div>

                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            borderRadius: "999px",
                            padding: "6px 10px",
                            fontSize: "12px",
                            fontWeight: "bold",
                            background:
                              consentimientoAceptado(
                                matriculado
                              )
                                ? "#dcfce7"
                                : "#fef3c7",
                            color:
                              consentimientoAceptado(
                                matriculado
                              )
                                ? "#166534"
                                : "#92400e",
                          }}
                        >
                          {consentimientoAceptado(
                            matriculado
                          )
                            ? "ACEPTADO"
                            : "PENDIENTE"}
                        </span>
                      </div>

                      {consentimientoAceptado(
                        matriculado
                      ) ? (
                        <div
                          style={{
                            marginTop: "12px",
                            display: "grid",
                            gap: "6px",
                            color: "#475569",
                            fontSize: "13px",
                          }}
                        >
                          <div>
                            Reglamento:{" "}
                            <strong>
                              v
                              {
                                matriculado.version_reglamento
                              }
                            </strong>
                          </div>

                          <div>
                            Privacidad:{" "}
                            <strong>
                              v
                              {
                                matriculado.version_privacidad
                              }
                            </strong>
                          </div>

                          <div>
                            Publicación de datos:{" "}
                            <strong>
                              {matriculado.autoriza_publicacion
                                ? "Autorizada"
                                : "No autorizada"}
                            </strong>
                          </div>

                          <div>
                            Fecha de aceptación:{" "}
                            <strong>
                              {matriculado.fecha_aceptacion_terminos
                                ? new Date(
                                    matriculado.fecha_aceptacion_terminos
                                  ).toLocaleString(
                                    "es-AR",
                                    {
                                      timeZone:
                                        "America/Argentina/Buenos_Aires",
                                    }
                                  )
                                : "-"}
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <p
                          style={{
                            margin: "10px 0 0",
                            color: "#64748b",
                            fontSize: "13px",
                            lineHeight: 1.45,
                          }}
                        >
                          El técnico todavía no
                          registró personalmente la
                          aceptación del Reglamento y
                          de la Política de Privacidad.
                        </p>
                      )}
                    </div>

                    <ClaveAppTecnico
                      matriculadoId={matriculado.id}
                      numeroMatricula={
                        matriculado.numero_matricula ??
                        "Sin matrícula"
                      }
                      estadoAcceso={errorAccesos?"error":!accesosPorMatriculado.has(matriculado.id)?"sin_clave":!accesosPorMatriculado.get(matriculado.id)?.habilitada?"deshabilitada":accesosPorMatriculado.get(matriculado.id)?.dispositivo_vinculado_at?"vinculado":"sin_vincular"}
                      action={guardarClaveAppTecnico}
                    />

                    <div
                      style={grilla}
                    >
                      <Dato
                        titulo="DNI"
                        valor={
                          matriculado.dni
                        }
                      />

                      <Dato
                        titulo="Estado"
                        valor={
                          estadoEfectivo(
                            matriculado
                          )
                        }
                      />

                      <Dato
                        titulo="Teléfono"
                        valor={
                          matriculado.telefono
                        }
                      />

                      <Dato
                        titulo="Especialidad"
                        valor={
                          matriculado.especialidad
                        }
                      />

                      <Dato
                        titulo="Categoría técnica"
                        valor={
                          matriculado.categoria_tecnica === "superior"
                            ? "Superior"
                            : matriculado.categoria_tecnica === "inverter"
                              ? "Inverter"
                              : "Base"
                        }
                      />

                      <Dato
                        titulo="Localidad"
                        valor={
                          matriculado.localidad
                        }
                      />

                      <Dato
                        titulo="Provincia"
                        valor={
                          matriculado.provincia
                        }
                      />

                      <Dato
                        titulo="Alta original"
                        valor={matriculado.registro_provisorio?"Pendiente de acreditación":formatearFecha(matriculado.fecha_emision)}
                      />

                      <Dato
                        titulo="Última acreditación"
                        valor={matriculado.registro_provisorio?"Pendiente de acreditación":formatearFecha(matriculado.fecha_ultima_acreditacion)}
                      />

                      <Dato
                        titulo="Vencimiento"
                        valor={matriculado.registro_provisorio?"Pendiente de acreditación":formatearFecha(matriculado.fecha_vencimiento)}
                      />
                    </div>

                    {!baja && (
                      <form
                        action={guardarEstrellasManuales}
                        style={{
                          marginTop: "22px",
                          padding: "16px",
                          border: "1px solid #fde68a",
                          borderRadius: "12px",
                          background: "#fffbeb",
                        }}
                      >
                        <input
                          type="hidden"
                          name="id"
                          value={matriculado.id}
                        />

                        <input
                          type="hidden"
                          name="q"
                          value={terminoBusqueda}
                        />

                        <div
                          style={{
                            fontWeight: "bold",
                            color: "#172033",
                            marginBottom: "6px",
                          }}
                        >
                          Estrellas provisorias
                        </div>

                        <p
                          style={{
                            margin: "0 0 12px",
                            color: "#64748b",
                            fontSize: "13px",
                            lineHeight: 1.5,
                          }}
                        >
                          Las elegís manualmente y se muestran hasta que el técnico alcanza el mínimo de calificaciones reales. Después se reemplazan automáticamente por el promedio de los clientes.
                        </p>

                        <div
                          style={{
                            display: "flex",
                            gap: "10px",
                            alignItems: "center",
                            flexWrap: "wrap",
                          }}
                        >
                          <select
                            name="estrellas_manuales"
                            defaultValue={
                              matriculado.estrellas_manuales ?? 0
                            }
                            style={{
                              minWidth: "210px",
                              padding: "11px 12px",
                              borderRadius: "8px",
                              border: "1px solid #d97706",
                              background: "white",
                              color: "#172033",
                              fontWeight: "bold",
                            }}
                          >
                            <option value="0">Sin estrellas provisorias</option>
                            <option value="1">★☆☆☆☆ — 1 estrella</option>
                            <option value="2">★★☆☆☆ — 2 estrellas</option>
                            <option value="3">★★★☆☆ — 3 estrellas</option>
                            <option value="4">★★★★☆ — 4 estrellas</option>
                            <option value="5">★★★★★ — 5 estrellas</option>
                          </select>

                          <button
                            type="submit"
                            style={botonAmarillo}
                          >
                            Guardar estrellas
                          </button>
                        </div>
                      </form>
                    )}

                    {!baja && (
                      <form
                        action={cambiarCategoriaTecnica}
                        style={{
                          marginTop: "22px",
                          padding: "16px",
                          border: "1px solid #bfdbfe",
                          borderRadius: "12px",
                          background: "#eff6ff",
                        }}
                      >
                        <input
                          type="hidden"
                          name="id"
                          value={matriculado.id}
                        />

                        <input
                          type="hidden"
                          name="q"
                          value={terminoBusqueda}
                        />

                        <div
                          style={{
                            fontWeight: "bold",
                            color: "#172033",
                            marginBottom: "6px",
                          }}
                        >
                          Autorizar categoría técnica
                        </div>

                        <p
                          style={{
                            margin: "0 0 12px",
                            color: "#64748b",
                            fontSize: "13px",
                            lineHeight: 1.5,
                          }}
                        >
                          Usá este control únicamente después de verificar la documentación que acredita los conocimientos del técnico. El número RNC no cambia.
                        </p>

                        <div
                          style={{
                            display: "flex",
                            gap: "10px",
                            alignItems: "center",
                            flexWrap: "wrap",
                          }}
                        >
                          <select
                            name="categoria_tecnica"
                            defaultValue={
                              matriculado.categoria_tecnica || "base"
                            }
                            required
                            style={{
                              minWidth: "190px",
                              padding: "11px 12px",
                              borderRadius: "8px",
                              border: "1px solid #94a3b8",
                              background: "white",
                              color: "#172033",
                              fontWeight: "bold",
                            }}
                          >
                            <option value="base">Técnico acreditado</option>
                            <option value="inverter">Técnico avanzado</option>
                            <option value="superior">Técnico superior</option>
                          </select>

                          <button
                            type="submit"
                            style={botonAzul}
                          >
                            Confirmar categoría
                          </button>
                        </div>
                      </form>
                    )}

                    <div
                      style={{
                        marginTop: "22px",
                        marginBottom: "22px",
                        padding: "16px",
                        border: "1px solid #dbe4ec",
                        borderRadius: "12px",
                        background: "#f8fafc",
                      }}
                    >
                      {(() => {
                        const documentoActivo =
                          documentosPdf.find(
                            documento => documento.activo
                          )

                        const documentosHistoricos =
                          documentosPdf.filter(
                            documento => !documento.activo
                          )

                        const tarjetaDocumento = (
                          documento: DocumentoPdfRenacli,
                          mostrarAnular: boolean
                        ) => (
                          <div
                            key={documento.id}
                            style={{
                              padding: "12px",
                              border: "1px solid #e2e8f0",
                              borderRadius: "10px",
                              background: "white",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: "12px",
                                flexWrap: "wrap",
                              }}
                            >
                              <div>
                                <div
                                  style={{
                                    fontWeight: "bold",
                                    color: "#172033",
                                  }}
                                >
                                  {documento.codigo_documento}
                                </div>

                                <div
                                  style={{
                                    marginTop: "5px",
                                    color: "#64748b",
                                    fontSize: "13px",
                                  }}
                                >
                                  Generado:{" "}
                                  {new Date(
                                    documento.generado_en
                                  ).toLocaleString(
                                    "es-AR",
                                    {
                                      timeZone:
                                        "America/Argentina/Buenos_Aires",
                                    }
                                  )}
                                </div>

                                <div
                                  style={{
                                    marginTop: "4px",
                                    color: "#64748b",
                                    fontSize: "13px",
                                  }}
                                >
                                  Matrícula:{" "}
                                  <strong>
                                    {documento.numero_matricula}
                                  </strong>
                                  {" · "}
                                  Vencimiento:{" "}
                                  <strong>
                                    {formatearFecha(
                                      documento.fecha_vencimiento
                                    )}
                                  </strong>
                                </div>
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                }}
                              >
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    borderRadius: "999px",
                                    padding: "5px 9px",
                                    fontSize: "11px",
                                    fontWeight: "bold",
                                    background: documento.activo
                                      ? "#dcfce7"
                                      : "#fee2e2",
                                    color: documento.activo
                                      ? "#166534"
                                      : "#991b1b",
                                  }}
                                >
                                  {documento.activo
                                    ? "ACTIVO"
                                    : "ANULADO"}
                                </span>

                                {mostrarAnular &&
                                  documento.activo && (
                                    <form
                                      action={anularDocumentoPdf}
                                    >
                                      <input
                                        type="hidden"
                                        name="documento_id"
                                        value={documento.id}
                                      />

                                      <input
                                        type="hidden"
                                        name="q"
                                        value={terminoBusqueda}
                                      />

                                      <button
                                        type="submit"
                                        style={{
                                          border: "1px solid #fecaca",
                                          borderRadius: "8px",
                                          padding: "6px 10px",
                                          background: "#fff1f2",
                                          color: "#be123c",
                                          fontSize: "11px",
                                          fontWeight: "bold",
                                          cursor: "pointer",
                                        }}
                                      >
                                        Anular PDF
                                      </button>
                                    </form>
                                  )}
                              </div>
                            </div>
                          </div>
                        )

                        return (
                          <>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: "12px",
                                flexWrap: "wrap",
                              }}
                            >
                              <div>
                                <p
                                  style={{
                                    margin: 0,
                                    color: "#64748b",
                                    fontSize: "12px",
                                    fontWeight: "bold",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.06em",
                                  }}
                                >
                                  Documento PDF vigente
                                </p>

                                <p
                                  style={{
                                    margin: "5px 0 0",
                                    color: "#172033",
                                    fontWeight: "bold",
                                  }}
                                >
                                  Credencial PDF actualmente activa
                                </p>
                              </div>

                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  borderRadius: "999px",
                                  padding: "6px 10px",
                                  fontSize: "12px",
                                  fontWeight: "bold",
                                  background: documentoActivo
                                    ? "#dcfce7"
                                    : "#e2e8f0",
                                  color: documentoActivo
                                    ? "#166534"
                                    : "#475569",
                                }}
                              >
                                {documentoActivo
                                  ? "1 ACTIVO"
                                  : "SIN PDF ACTIVO"}
                              </span>
                            </div>

                            {documentoActivo ? (
                              <div
                                style={{
                                  marginTop: "14px",
                                }}
                              >
                                {tarjetaDocumento(
                                  documentoActivo,
                                  true
                                )}
                              </div>
                            ) : (
                              <p
                                style={{
                                  margin: "12px 0 0",
                                  color: "#64748b",
                                  fontSize: "13px",
                                  lineHeight: 1.45,
                                }}
                              >
                                No hay una credencial PDF activa para este técnico.
                              </p>
                            )}

                            {documentosHistoricos.length > 0 && (
                              <details
                                style={{
                                  marginTop: "12px",
                                  borderTop: "1px solid #dbe4ec",
                                  paddingTop: "12px",
                                }}
                              >
                                <summary
                                  style={{
                                    cursor: "pointer",
                                    color: "#1e40af",
                                    fontSize: "13px",
                                    fontWeight: "bold",
                                    userSelect: "none",
                                  }}
                                >
                                  Mostrar historial de PDF (
                                  {documentosHistoricos.length})
                                </summary>

                                <div
                                  style={{
                                    display: "grid",
                                    gap: "10px",
                                    marginTop: "12px",
                                  }}
                                >
                                  {documentosHistoricos.map(
                                    documento =>
                                      tarjetaDocumento(
                                        documento,
                                        false
                                      )
                                  )}
                                </div>
                              </details>
                            )}
                          </>
                        )
                      })()}
                    </div>

                    {!baja && (
                      <div
                        style={botonera}
                      >
                        <a
                          href={`/administrador?buscar=1&q=${encodeURIComponent(
                            terminoBusqueda
                          )}&editar=${
                            matriculado.id
                          }`}
                          style={
                            botonBlanco
                          }
                        >
                          Editar
                        </a>

                        <a
                          href={`/administrador?buscar=1&q=${encodeURIComponent(
                            terminoBusqueda
                          )}&renovar=${
                            matriculado.id
                          }`}
                          style={botonVerde}
                        >
                          Renovar matrícula
                        </a>

                        <form
                          action={
                            cambiarEstado
                          }
                        >
                          <input
                            type="hidden"
                            name="id"
                            value={
                              matriculado.id
                            }
                          />

                          <input
                            type="hidden"
                            name="q"
                            value={
                              terminoBusqueda
                            }
                          />

                          <input
                            type="hidden"
                            name="estado"
                            value={
                              suspendida
                                ? "vigente"
                                : "suspendida"
                            }
                          />

                          <button
                            type="submit"
                            style={
                              suspendida
                                ? botonVerde
                                : botonAmarillo
                            }
                          >
                            {suspendida
                              ? "Rehabilitar"
                              : "Suspender"}
                          </button>
                        </form>

                        <a
                          href={`/administrador?buscar=1&q=${encodeURIComponent(
                            terminoBusqueda
                          )}&baja=${
                            matriculado.id
                          }`}
                          style={
                            botonRojo
                          }
                        >
                          Dar de baja
                        </a>
                      </div>
                    )}

                    {confirmarBaja &&
                      !baja && (
                        <div
                          style={{
                            marginTop:
                              "20px",
                            padding:
                              "20px",
                            background:
                              "#fff1f2",
                            border:
                              "1px solid #fecdd3",
                            borderRadius:
                              "10px",
                          }}
                        >
                          <strong>
                            Confirmar baja
                          </strong>

                          <p>
                            Esta acción dará de baja al
                            matriculado, pero el número{" "}
                            <strong>
                              {matriculado.numero_matricula}
                            </strong>{" "}
                            permanecerá reservado. No podrá
                            asignarse a otra persona mientras
                            no se cumplan 5 años consecutivos
                            desde el vencimiento.
                          </p>

                          <form
                            action={
                              darDeBaja
                            }
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={
                                matriculado.id
                              }
                            />

                            <input
                              type="hidden"
                              name="q"
                              value={
                                terminoBusqueda
                              }
                            />

                            <div
                              style={
                                botonera
                              }
                            >
                              <button
                                type="submit"
                                style={
                                  botonRojo
                                }
                              >
                                Sí, dar de baja
                              </button>

                              <a
                                href={`/administrador?buscar=1&q=${encodeURIComponent(
                                  terminoBusqueda
                                )}`}
                                style={
                                  botonBlanco
                                }
                              >
                                Cancelar
                              </a>
                            </div>
                          </form>
                        </div>
  
                    )}

                    {baja &&
                      matriculado.numero_matricula && (
                        <div
                          style={{
                            marginTop: "20px",
                            padding: "20px",
                            background: habilitaBajaDefinitiva
                              ? "#fff7ed"
                              : "#f8fafc",
                            border: habilitaBajaDefinitiva
                              ? "1px solid #fdba74"
                              : "1px solid #cbd5e1",
                            borderRadius: "10px",
                          }}
                        >
                          <strong>
                            Baja definitiva y liberación del RNC
                          </strong>

                          <p
                            style={{
                              lineHeight: 1.55,
                            }}
                          >
                            {habilitaBajaDefinitiva
                              ? `Ya se cumplieron 5 años desde el vencimiento. El número ${matriculado.numero_matricula} puede liberarse definitivamente y quedar disponible para otro técnico.`
                              : `El número ${matriculado.numero_matricula} sigue reservado. Solamente podrá liberarse cuando se cumplan 5 años consecutivos desde el vencimiento.`}
                          </p>

                          {habilitaBajaDefinitiva &&
                            !confirmarBajaDefinitiva && (
                              <a
                                href={`/administrador?buscar=1&q=${encodeURIComponent(
                                  terminoBusqueda
                                )}&baja_definitiva=${
                                  matriculado.id
                                }`}
                                style={botonRojo}
                              >
                                Solicitar baja definitiva
                              </a>
                            )}

                          {habilitaBajaDefinitiva &&
                            confirmarBajaDefinitiva && (
                              <div
                                style={{
                                  marginTop: "18px",
                                  padding: "16px",
                                  background: "#fff1f2",
                                  border: "1px solid #fecdd3",
                                  borderRadius: "9px",
                                }}
                              >
                                <strong>
                                  Confirmación final
                                </strong>

                                <p>
                                  Esta acción liberará el número{" "}
                                  <strong>
                                    {matriculado.numero_matricula}
                                  </strong>{" "}
                                  y podrá ser asignado en el futuro
                                  a otra persona. El historial del
                                  titular anterior permanecerá
                                  registrado.
                                </p>

                                <form
                                  action={
                                    darDeBajaDefinitiva
                                  }
                                >
                                  <input
                                    type="hidden"
                                    name="id"
                                    value={
                                      matriculado.id
                                    }
                                  />

                                  <input
                                    type="hidden"
                                    name="q"
                                    value={
                                      terminoBusqueda
                                    }
                                  />

                                  <div style={botonera}>
                                    <button
                                      type="submit"
                                      style={botonRojo}
                                    >
                                      Sí, baja definitiva y liberar RNC
                                    </button>

                                    <a
                                      href={`/administrador?buscar=1&q=${encodeURIComponent(
                                        terminoBusqueda
                                      )}`}
                                      style={botonBlanco}
                                    >
                                      Cancelar
                                    </a>
                                  </div>
                                </form>
                              </div>
                            )}
                        </div>
                      )}
                  </div>
                )
              }
            )}
          </>
        ) : (
          <>
            <div style={tarjeta}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "24px",
                  alignItems: "start",
                }}
              >
                <div>
                  <h3
                    style={{
                      marginTop: 0,
                      marginBottom: "10px",
                    }}
                  >
                    Gestión de matrículas
                  </h3>

                  <p
                    style={{
                      margin: 0,
                      color: "#475569",
                      lineHeight: 1.55,
                    }}
                  >
                    El estado VENCIDA se calcula
                    automáticamente según la fecha de
                    vencimiento. Suspensión y baja
                    continúan siendo administrativas.
                  </p>

                  <div
                    style={{
                      ...botonera,
                      marginTop: "24px",
                    }}
                  >
                    <a
                      href="/administrador?nuevo=1"
                      style={botonAzul}
                    >
                      + Nuevo matriculado
                    </a>

                    <a
                      href="/administrador?buscar=1"
                      style={{ ...botonBlanco, background: "#16803d", color: "#ffffff", border: "1px solid #16803d", boxShadow: "0 3px 8px rgba(15, 23, 42, 0.15)", borderRadius: "10px" }}
                    >
                      Buscar matriculado
                    </a>
                    <a href="/administrador?listado=navidad" style={{...botonBlanco,border:"1px solid #166534",color:"#166534"}}>✓ Lecturas saludo de Navidad</a>

                  </div>
                </div>

                <div
                  style={{
                    maxWidth: "340px",
                    width: "100%",
                    justifySelf: "end",
                    border: "1px solid #dbe4ec",
                    borderRadius: "14px",
                    background: "#f8fafc",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      padding: "12px 14px",
                      background: "white",
                      borderBottom:
                        "1px solid #e2e8f0",
                      fontSize: "12px",
                      fontWeight: "bold",
                      color: "#64748b",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    Resumen de matrículas
                  </div>

                  {[
                    {
                      titulo: "Registros provisorios",
                      cantidad: provisorias.length,
                      href: "/administrador?listado=provisorias",
                    },
                    {
                      titulo: "Vigentes",
                      cantidad: vigentes.length,
                      href: "/administrador?listado=vigentes",
                    },
                    {
                      titulo: "Vencidas",
                      cantidad: vencidas.length,
                      href: "/administrador?listado=vencidas",
                    },
                    {
                      titulo: "Suspendidas",
                      cantidad: suspendidas.length,
                      href: "/administrador?listado=suspendidas",
                    },
                    {
                      titulo: "Bajas",
                      cantidad: bajas.length,
                      href: "/administrador?listado=bajas",
                    },
                    {
                      titulo: "Próximas a vencer",
                      cantidad:
                        proximasAVencer.length,
                      href: "/administrador?listado=proximas",
                    },
                  ].map(
                    (
                      item,
                      index,
                      items
                    ) => (
                      <a
                        key={item.titulo}
                        href={item.href}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent:
                            "space-between",
                          gap: "14px",
                          padding: "12px 14px",
                          textDecoration: "none",
                          color: "#172033",
                          borderBottom:
                            index <
                            items.length - 1
                              ? "1px solid #e2e8f0"
                              : "none",
                          background:
                            "transparent",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "14px",
                            fontWeight: 600,
                          }}
                        >
                          {item.titulo}
                        </span>

                        <span
                          style={{
                            minWidth: "34px",
                            height: "28px",
                            padding: "0 8px",
                            borderRadius: "999px",
                            display:
                              "inline-flex",
                            alignItems: "center",
                            justifyContent:
                              "center",
                            background: "white",
                            border:
                              "1px solid #dbe4ec",
                            fontWeight: "bold",
                            color: "#0d4f7c",
                          }}
                        >
                          {item.cantidad}
                        </span>
                      </a>
                    )
                  )}
                </div>
              </div>
            </div>

            {tituloListado && (
              <div
                style={{
                  ...tarjeta,
                  marginTop: "22px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <h3 style={{ margin: 0 }}>
                    {tituloListado}
                  </h3>
                  <a
                    href="/administrador"
                    style={botonBlanco}
                  >
                    Cerrar listado
                  </a>
                </div>

                {listado==="navidad"&&<p role="status" style={{fontWeight:700,color:"#166534"}}>{errorLecturasNavidad?"No se pudieron consultar todas las confirmaciones. Actualizá el listado.":`${matriculadosListado.filter(m=>lecturasNavidad.has(m.id)).length} de ${matriculadosListado.length} matriculados confirmaron el saludo.`}</p>}
                {matriculadosListado.length === 0 ? (
                  <p style={{ marginTop: "22px" }}>
                    No hay registros en este listado.
                  </p>
                ) : (
                  <div style={{ marginTop: "22px" }}>
                    {matriculadosListado.map(m => (
                      <div
                        key={m.id}
                        style={{
                          padding: "16px 0",
                          borderBottom:
                            "1px solid #e2e8f0",
                        }}
                      >
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:14,flexWrap:"wrap"}}>
                          <div><strong>{m.apellido_nombre||"Sin nombre"}</strong>{m.numero_matricula&&<div style={{marginTop:6}}><EstadoSaludoNavidad fecha={lecturasNavidad.get(m.id)} error={errorLecturasNavidad}/></div>}</div>
                          <EstadoPagoMatriculado m={m} pago={pagosPorMatriculado.get(m.id)} error={errorPagos} listado={listado}/>
                        </div>
                        <div
                          style={{
                            marginTop: "5px",
                            color: "#475569",
                          }}
                        >
                          {m.numero_matricula ||
                            "SIN MATRÍCULA"}{" "}
                          · Estado:{" "}
                          {estadoEfectivo(m)} · {m.registro_provisorio?"Vigencia pendiente de acreditación":"Vence: "+formatearFecha(m.fecha_vencimiento)}
                        </div>
                        <div
                          style={{
                            marginTop: "10px",
                            display: "flex",
                            gap: "10px",
                            flexWrap: "wrap",
                          }}
                        >
                          <a
                            href={`/administrador?buscar=1&q=${encodeURIComponent(
                              m.numero_matricula ||
                                m.dni ||
                                m.apellido_nombre ||
                                ""
                            )}`}
                            style={{
                              color: "#0d5689",
                              fontWeight: "bold",
                              textDecoration: "none",
                            }}
                          >
                            Ver / administrar
                          </a>

                          {estadoEfectivo(m) !== "baja" && !m.registro_provisorio && (
                            <>
                              <a
                                href={`/administrador?renovar=${m.id}&q=${encodeURIComponent(
                                  m.numero_matricula ||
                                    m.dni ||
                                    m.apellido_nombre ||
                                    ""
                                )}`}
                                style={{
                                  ...botonVerde,
                                  padding: "8px 12px",
                                  textDecoration: "none",
                                }}
                              >
                                Renovar matrícula
                              </a>

                              <a
                                href={`/administrador/carnet/${m.id}`}
                                style={{
                                  ...botonAzul,
                                  padding: "8px 12px",
                                }}
                              >
                                Ver / Generar carnet
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  )
}

function Campo({
  nombre,
  etiqueta,
  tipo = "text",
  requerido = false,
  valor = null,
  sugerencias,
}: {
  nombre: string
  etiqueta: string
  tipo?: string
  requerido?: boolean
  valor?: string | null
  sugerencias?: string[]
}) {
  return (
    <label
      style={{
        fontWeight: "bold",
      }}
    >
      {etiqueta}
      {requerido ? " *" : ""}

      <input
        name={nombre}
        list={sugerencias?.length ? "sugerencias-"+nombre : undefined}
        type={tipo}
        required={requerido}
        defaultValue={
          tipo === "date" && valor
            ? valor.slice(0, 10)
            : valor ?? ""
        }
        style={{
          display: "block",
          width: "100%",
          boxSizing: "border-box",
          marginTop: "8px",
          padding: "13px",
          borderRadius: "8px",
          border:
            "1px solid #cbd5e1",
        }}
      />
      {sugerencias?.length ? <datalist id={"sugerencias-"+nombre}>{sugerencias.map(v=><option key={v} value={v}/>)}</datalist> : null}
      {sugerencias?.length ? <small style={{display:"block",marginTop:"5px",fontWeight:"normal",color:"#64748b"}}>Escribí para buscar una opción o ingresá un texto nuevo.</small> : null}
    </label>
  )
}

function Dato({
  titulo,
  valor,
}: {
  titulo: string
  valor: string | null
}) {
  return (
    <div>
      <strong>
        {titulo}
      </strong>

      <div
        style={{
          marginTop: "5px",
        }}
      >
        {valor || "-"}
      </div>
    </div>
  )
}

function Resumen({
  titulo,
  cantidad,
  href,
}: {
  titulo: string
  cantidad: number
  href: string
}) {
  return (
    <a
      href={href}
      style={{
        display: "block",
        padding: "18px",
        border: "1px solid #d7e0e7",
        borderRadius: "10px",
        background: "#f8fafc",
        color: "#172033",
        textDecoration: "none",
      }}
    >
      <div
        style={{
          fontSize: "13px",
          color: "#64748b",
          fontWeight: "bold",
        }}
      >
        {titulo}
      </div>
      <div
        style={{
          fontSize: "30px",
          fontWeight: "bold",
          marginTop: "6px",
        }}
      >
        {cantidad}
      </div>
    </a>
  )
}

function Aviso({
  texto,
  tipo,
}: {
  texto: string
  tipo: "ok" | "error"
}) {
  return (
    <div
      style={{
        padding: "16px",
        marginBottom: "22px",
        borderRadius: "10px",
        background:
          tipo === "ok"
            ? "#ecfdf5"
            : "#fff1f2",
        border:
          tipo === "ok"
            ? "1px solid #86efac"
            : "1px solid #fecdd3",
        color:
          tipo === "ok"
            ? "#166534"
            : "#be123c",
      }}
    >
      {texto}
    </div>
  )
}

const tarjeta = {
  background: "white",
  border: "1px solid #d7e0e7",
  borderRadius: "14px",
  padding: "30px",
  boxShadow:
    "0 2px 5px rgba(0,0,0,.08)",
}

const grilla = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(220px,1fr))",
  gap: "20px",
}

const botonera = {
  display: "flex",
  gap: "12px",
  flexWrap: "wrap" as const,
  marginTop: "25px",
}

const botonAzul = {
  padding: "13px 20px",
  border: "none",
  borderRadius: "8px",
  background: "#0d5689",
  color: "white",
  fontWeight: "bold",
  textDecoration: "none",
  cursor: "pointer",
}

const botonBlanco = {
  padding: "13px 20px",
  border:
    "1px solid #cbd5e1",
  borderRadius: "8px",
  background: "white",
  color: "#334155",
  fontWeight: "bold",
  textDecoration: "none",
  cursor: "pointer",
}

const botonAmarillo = {
  padding: "13px 20px",
  border: "none",
  borderRadius: "8px",
  background: "#f59e0b",
  color: "white",
  fontWeight: "bold",
  cursor: "pointer",
}

const botonVerde = {
  padding: "13px 20px",
  border: "none",
  borderRadius: "8px",
  background: "#15803d",
  color: "white",
  fontWeight: "bold",
  textDecoration: "none",
  cursor: "pointer",
}

const botonRojo = {
  padding: "13px 20px",
  border: "none",
  borderRadius: "8px",
  background: "#b91c1c",
  color: "white",
  fontWeight: "bold",
  textDecoration: "none",
  cursor: "pointer",
}
