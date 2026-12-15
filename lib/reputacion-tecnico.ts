import { createClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY

export async function obtenerReputacion(numeroMatricula: string) {
  if (!supabaseUrl || !supabaseSecretKey) {
    return {
      totalCalificaciones: 0,
      promedioEstrellas: null,
      porcentajeValoracion: null,
      mostrarPublicamente: false,
      estrellasManuales: null,
    }
  }

  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data: matriculado, error: errorMatriculado } =
    await supabase
      .from("matriculados")
      .select("id, estrellas_manuales")
      .eq("numero_matricula", numeroMatricula)
      .maybeSingle()

  if (errorMatriculado || !matriculado) {
    console.error(
      "Error obteniendo matriculado para reputación RENACLI:",
      errorMatriculado
    )

    return {
      totalCalificaciones: 0,
      promedioEstrellas: null,
      porcentajeValoracion: null,
      mostrarPublicamente: false,
      estrellasManuales: null,
    }
  }

  const { data, error } = await supabase
      .from("reputacion_matriculados")
      .select(
        "total_calificaciones, promedio_estrellas, porcentaje_valoracion, mostrar_publicamente"
      )
      .eq("matriculado_id", matriculado.id)
      .maybeSingle()

  if (error) {
    console.error("Error obteniendo reputación RENACLI:", error)

    return {
      totalCalificaciones: 0,
      promedioEstrellas: null,
      porcentajeValoracion: null,
      mostrarPublicamente: false,
      estrellasManuales: null,
    }
  }

  return {
    totalCalificaciones: Number(data?.total_calificaciones ?? 0),
    promedioEstrellas:
      data?.promedio_estrellas == null
        ? null
        : Number(data.promedio_estrellas),
    porcentajeValoracion:
      data?.porcentaje_valoracion == null
        ? null
        : Number(data.porcentaje_valoracion),
    mostrarPublicamente:
      data?.mostrar_publicamente === true,
    estrellasManuales:
      matriculado.estrellas_manuales == null
        ? null
        : Number(matriculado.estrellas_manuales),
  }
}

