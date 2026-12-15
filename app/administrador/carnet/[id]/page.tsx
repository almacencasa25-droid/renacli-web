import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { createClient } from "@supabase/supabase-js"
import { createHash, timingSafeEqual } from "crypto"
import { BotonPdfCarnet } from "@/components/boton-pdf-carnet"

const COOKIE_ADMIN = "renacli_admin_session"

type PageProps = {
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

  const sesion =
    cookieStore.get(COOKIE_ADMIN)?.value

  const password =
    process.env.RENACLI_ADMIN_PASSWORD

  if (!sesion || !password) {
    return false
  }

  const esperado =
    crearTokenAdmin(password)

  const a = Buffer.from(sesion)
  const b = Buffer.from(esperado)

  if (a.length !== b.length) {
    return false
  }

  return timingSafeEqual(a, b)
}

export default async function CarnetPage({params}:PageProps){
  if(!await adminAutorizado()) redirect("/administrador")
  const {id}=await params
  const matriculadoId=Number(id)
  if(!Number.isSafeInteger(matriculadoId)||matriculadoId<=0) notFound()
  const db=obtenerSupabaseAdmin()
  const {data:matriculado,error}=await db.from("matriculados")
    .select("id,numero_matricula,apellido_nombre")
    .eq("id",matriculadoId).maybeSingle()
  if(error||!matriculado?.numero_matricula) notFound()
  const [habilitacion,pdfVigente]=await Promise.all([
    db.rpc("renacli_documentos_habilitados",{p_id:matriculadoId}),
    db.from("documentos_pdf_renacli").select("codigo_documento").eq("matriculado_id",matriculadoId).eq("activo",true).order("generado_en",{ascending:false}).limit(1).maybeSingle()
  ])
  const habilitado=habilitacion.data===true&&!habilitacion.error&&!pdfVigente.error
  const vista="/api/carnet-pdf/"+matriculadoId+"?vista=1"
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-950">
      <div className="mx-auto max-w-[1450px]">
        <a href={"/administrador?buscar=1&q="+encodeURIComponent(matriculado.numero_matricula)} className="inline-block rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold print:hidden">Volver a la ficha del matriculado</a>
        <header className="my-4 rounded-xl border border-blue-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-blue-950">Vista previa de la credencial</h1>
              <p className="mt-1 font-semibold">{matriculado.apellido_nombre} · {matriculado.numero_matricula}</p>
              <p className="mt-1 text-sm text-slate-600">Tarjeta PVC CR80 · Horizontal · 85,60 × 53,98 mm · Frente y dorso</p>
            </div>
            {habilitado&&<BotonPdfCarnet matriculadoId={matriculadoId} numeroMatricula={matriculado.numero_matricula} codigoPdfVigente={pdfVigente.data?.codigo_documento||null}/>}
          </div>
          <p className="mt-3 text-sm text-slate-600"><strong>Vista previa sin validez documental.</strong> No emite ni anula documentos. Para obtener el PDF oficial con sello verificable, usá «Generar PDF frente y dorso».</p>
        </header>
        {habilitado?(
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              {[{n:1,titulo:"FRENTE · VERIFICAR MATRÍCULA (M)"},{n:2,titulo:"DORSO · VALORAR AL TÉCNICO (R)"}].map(cara=>(
                <section key={cara.n} className="min-w-0 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                  <h2 className="bg-blue-950 px-4 py-3 text-center text-sm font-bold text-white">{cara.titulo}</h2>
                  <div className="bg-slate-100 p-3 sm:p-4">
                    <img src={vista+"&cara="+cara.n+"&v=6"} alt={cara.titulo} width={856} height={540} className="mx-auto block h-auto w-full rounded-xl shadow-md" style={{aspectRatio:"85.60 / 53.98",objectFit:"contain"}}/>
                  </div>
                </section>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a href={vista+"#view=FitH"} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-blue-950 bg-white px-4 py-2 font-bold text-blue-950">Abrir vista previa completa (2 páginas)</a>
              <p className="text-sm text-slate-600">Para imprimir el documento oficial: tamaño real (100%), sin ajustar a página. Margen blanco de seguridad de al menos 2 mm en los cuatro bordes. La foto conserva su margen interno y proporción original. No imprimas la vista previa.</p>
            </div>
          </>
        ):<p className="rounded-xl border border-amber-300 bg-amber-50 p-4 font-semibold text-amber-900">{habilitacion.error||pdfVigente.error?"No se pudo comprobar la documentación. Volvé a la ficha e intentá nuevamente.":"La credencial se habilita únicamente con matrícula definitiva, vigente y acreditada."}</p>}
      </div>
    </main>
  )
}
