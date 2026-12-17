import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { adminCredenciales, dbCredenciales } from "@/lib/admin-credenciales"
import { leerDisenoPublico } from "@/lib/diseno-publico"

export const dynamic = "force-dynamic"
export const metadata = { title: "Apariencia de la portada | RENACLI", robots: { index: false, follow: false } }
const ruta = "/administrador/apariencia"

async function cambiarDiseno(formData: FormData) {
  "use server"
  if (!(await adminCredenciales())) redirect("/administrador")
  if (process.env.VERCEL_ENV === "preview") redirect(ruta + "?resultado=preview")
  const tema = formData.get("tema")
  if ((tema !== "clasico" && tema !== "institucional") || formData.get("confirmar") !== "si") redirect(ruta + "?resultado=datos")
  let guardado = false
  try {
    const { data, error } = await dbCredenciales().from("renacli_diseno_publico")
      .update({ tema, actualizado_en: new Date().toISOString() })
      .eq("id", 1).select("tema").maybeSingle()
    guardado = !error && data?.tema === tema
  } catch { /* Se conserva el valor anterior ante error. */ }
  if (!guardado) redirect(ruta + "?resultado=error")
  revalidatePath("/")
  revalidatePath(ruta)
  redirect(ruta + "?resultado=guardado")
}

export default async function AparienciaPublica({ searchParams }: { searchParams: Promise<{ resultado?: string }> }) {
  if (!(await adminCredenciales())) redirect("/administrador")
  const [tema, params] = await Promise.all([leerDisenoPublico(), searchParams])
  const preview = process.env.VERCEL_ENV === "preview"
  const mensajes: Record<string, string> = {
    guardado: "Apariencia guardada. La portada pública utiliza el diseño seleccionado en las nuevas visitas.",
    datos: "Confirmá la acción para aplicar el cambio.",
    error: "No se pudo confirmar el cambio. Volvé a consultar el estado antes de intentarlo otra vez.",
    preview: "Vista previa: no se pueden modificar las preferencias de producción."
  }
  const resultado = params.resultado
  return <main className="min-h-dvh bg-slate-100 p-4 sm:p-8">
    <div className="mx-auto max-w-3xl space-y-5">
      <a href="/administrador?seccion=configuracion" className="inline-block font-semibold text-blue-800 underline">← Volver a administración</a>
      <header className="rounded-xl bg-[#1b3a6b] p-6 text-white">
        <h1 className="text-2xl font-bold">Apariencia de la página pública</h1>
        <p className="mt-2 text-sm text-blue-100">Cambiar únicamente el diseño de la portada. No modifica el logo, las matrículas, los trámites ni otros datos.</p>
      </header>
      {resultado && Object.hasOwn(mensajes, resultado) && <p role="status" className={`rounded-lg border p-4 text-sm font-semibold ${resultado === "guardado" ? "border-green-300 bg-green-50 text-green-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>{mensajes[resultado]}</p>}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <p className="text-sm font-semibold text-slate-600">Diseño seleccionado</p>
          <p className="mt-1 text-xl font-bold text-[#1b3a6b]">{tema === "institucional" ? "Institucional" : tema === "clasico" ? "Clásico (original)" : "Clásico de respaldo · no se pudo consultar la preferencia"}</p>
        </div>
        {preview && <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">Vista previa: cambios deshabilitados.</p>}
        <form action={cambiarDiseno} className="space-y-4">
          <label className="flex items-start gap-2 text-sm font-medium text-slate-700"><input type="checkbox" name="confirmar" value="si" required disabled={preview} className="mt-0.5 size-4"/>Confirmo que deseo cambiar la apariencia para todos los visitantes.</label>
          <div className="flex flex-wrap gap-3">
            <button name="tema" value="clasico" type="submit" disabled={preview || tema === "clasico"} className="rounded-lg bg-amber-700 px-4 py-3 font-bold text-white hover:bg-amber-800 disabled:opacity-50">Deshacer · restaurar diseño anterior</button>
            <button name="tema" value="institucional" type="submit" disabled={preview || tema === "institucional"} className="rounded-lg bg-[#1b3a6b] px-4 py-3 font-bold text-white hover:bg-blue-800 disabled:opacity-50">Activar diseño institucional</button>
          </div>
        </form>
        <a href="/" target="_blank" rel="noopener noreferrer" className="inline-block rounded-lg border border-blue-200 px-4 py-2 font-bold text-blue-900 hover:bg-blue-50">Ver página pública ↗</a>
        <p className="text-xs text-slate-600">Si la configuración no está disponible, se muestra el diseño original como medida de seguridad. Recargá la portada para ver un cambio recién guardado.</p>
      </section>
    </div>
  </main>
}
