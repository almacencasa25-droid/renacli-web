import {dbEconomia} from "./economia"
export const camposComerciales="procedencia_tramite,arancel_snapshot,descuento_snapshot,beneficio_snapshot,promocion_snapshot,concepto_snapshot,solicitud_vence_en,desvinculacion_vence_en,desvinculado_impago_en"
export const leyendaBeneficios="El beneficio ENFRI.AR es exclusivo de primeras matriculaciones sobre el arancel regular. No es acumulable con promociones vigentes de RENACLI ni aplicable a renovaciones o ampliaciones."
export async function calcularTransferencia(codigo:string,f:FormData,matriculadoId?:number){
 const {data:t,error}=await dbEconomia().from("renacli_valores_vigentes").select("importe,descuento,promocion_nombre,promocion_fin,beneficio_enfriar,solicitud_horas").eq("codigo",codigo).maybeSingle()
 if(error||!t||t.importe==null)return null
 const vencido=matriculadoId&&codigo==="alta"?await dbEconomia().rpc("renacli_beneficio_vencido",{p_id:matriculadoId}):null
 if(vencido?.error)return null
 const arancel=Number(t.importe),derivado=f.get("enfriar")==="on",promo=codigo==="alta"&&vencido?.data!==true?Number(t.descuento):0
 const raw=String(f.get("bonificacion")||"").trim().replace(",",".")
 const motivo=String(f.get("motivo_bonificacion")||"").trim()
 const especial=raw!==""
 if(especial&&(!/^\d{1,3}(\.\d{1,2})?$/.test(raw)||Number(raw)<=0||Number(raw)>100||motivo.length<4||motivo.length>300||f.get("autorizar_bonificacion")!=="on"))return null
 if(especial&&codigo!=="alta")return null
 const beneficio=especial?"especial":promo>0?"promocion":derivado&&codigo==="alta"&&vencido?.data!==true&&Number(t.beneficio_enfriar)>0?"enfriar":"regular"
 const descuento=especial?Number(raw):beneficio==="promocion"?promo:beneficio==="enfriar"?Number(t.beneficio_enfriar):0
 if(!Number.isFinite(arancel)||arancel<=0||!Number.isFinite(descuento)||descuento<0||descuento>100)return null
 const total=Math.round(arancel*(100-descuento))/100
 const horas=Number(t.solicitud_horas)
 const limite=Date.now()+horas*3600000
 const finPromo=beneficio==="promocion"&&t.promocion_fin?Date.parse(t.promocion_fin+"T23:59:59.999-03:00"):limite
 const vence=Math.min(limite,finPromo)
 if(!Number.isFinite(vence)||vence<=Date.now())return null
 return {total,bonificado:descuento===100,campos:{procedencia_tramite:derivado?"enfriar":null,arancel_snapshot:arancel,descuento_snapshot:descuento,beneficio_snapshot:beneficio,promocion_snapshot:beneficio==="promocion"?t.promocion_nombre:null,concepto_snapshot:codigo,solicitud_vence_en:descuento===100?null:new Date(vence).toISOString(),bonificacion_motivo:especial?motivo:null}}
}
