import { dbCredenciales } from "@/lib/admin-credenciales"

export type DisenoPublico = "clasico" | "institucional"

// Preferencia independiente de los registros. Si no es posible leerla,
 // no se aplica ninguna regla del diseño nuevo.
export async function leerDisenoPublico(): Promise<DisenoPublico | null> {
  try {
    const { data, error } = await dbCredenciales()
      .from("renacli_diseno_publico")
      .select("tema")
      .eq("id", 1)
      .abortSignal(AbortSignal.timeout(2500))
      .maybeSingle()
    if (error || (data?.tema !== "clasico" && data?.tema !== "institucional")) return null
    return data.tema
  } catch {
    return null
  }
}
