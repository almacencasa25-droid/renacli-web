import {createClient} from "npm:@supabase/supabase-js@2.49.4"
Deno.serve(async(req)=>{
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}})
 if(req.method!=="POST")return json({error:"Método no permitido"},405)
 const token=req.headers.get("x-renacli-limpieza")||""
 if(token.length!==72)return json({error:"No autorizado"},401)
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}})
 const {data:autorizado,error:a}=await db.rpc("renacli_autorizar_limpieza_pdf",{p_token:token})
 if(a||autorizado!==true)return json({error:"No autorizado"},401)
 const limite=new Date(Date.now()-90*86400000).toISOString()
 const {data:filas,error}=await db.from("documentos_pdf_renacli").select("id,matriculado_id,codigo_documento,pdf_path,archivado_en").eq("activo",false).is("verificado_en",null).lte("archivado_en",limite).limit(100)
 if(error)return json({error:"No se pudo consultar el archivo"},500)
 let borrados=0,fallidos=0
 for(const d of filas||[]){
  try{
   if(!/^RPDF-[A-F0-9]{16}$/.test(d.codigo_documento)||!Number.isSafeInteger(d.matriculado_id))throw Error("Código inválido")
   const rutas=["documentos/"+d.matriculado_id+"/"+d.codigo_documento+".pdf","solicitudes/"+d.matriculado_id+"/"+d.codigo_documento+".pdf"]
   // Only paths dedicated to this exact code. Never delete a shared legacy vigente.pdf.
   for(const ruta of rutas){
    const {count,error:e}=await db.from("documentos_pdf_renacli").select("id",{count:"exact",head:true}).eq("pdf_path",ruta).neq("id",d.id)
    if(e||count===null||count>0)throw Error("Ruta compartida o no verificable")
    const {count:sol,error:es}=await db.from("solicitudes_credencial_pdf").select("matriculado_id",{count:"exact",head:true}).eq("pdf_path",ruta)
    if(es||sol===null||sol>0)throw Error("Ruta usada por solicitud")
   }
   const {error:del}=await db.storage.from("credenciales-pdf").remove(rutas)
   if(del)throw Error("No se pudo quitar el archivo")
   const {data:eliminado,error:ed}=await db.from("documentos_pdf_renacli").delete().eq("id",d.id).eq("activo",false).is("verificado_en",null).lte("archivado_en",limite).select("id")
   if(ed||!eliminado?.length)throw Error("No se eliminó el registro")
   borrados++
  }catch{fallidos++}
 }
 return json({ok:fallidos===0,revisados:filas?.length||0,borrados,fallidos},fallidos?500:200)
})
