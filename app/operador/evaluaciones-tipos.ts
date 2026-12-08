export type EvaluacionOperador={consulta_id:number|string;tramite:string;dni:string;nombre:string;email:string;telefono:string|null;evaluacion_id:number|string|null;codigo:string|null;habilitada:boolean|null;aprobado:boolean|null;estado_examen:string|null;porcentaje:number|null;maximos:number;usados:number;aprobado_final:boolean|null;matriculado_id:number|string|null}
export type DatosEvaluaciones={registros:EvaluacionOperador[];intentos:number}
export type AltaEvaluacion={id:string;datos:Record<string,string>}
export function estadoEvaluacion(r:EvaluacionOperador){return r.matriculado_id?"matriculado":r.aprobado_final?"aprobado":r.evaluacion_id&&r.usados>=r.maximos?"agotado":r.aprobado===false&&r.habilitada?"desaprobado":r.habilitada?"pendiente":!r.evaluacion_id||r.usados===0?"sin_habilitar":"suspendido"}
export function altaEvaluacion(r:EvaluacionOperador):AltaEvaluacion{return {id:String(r.evaluacion_id),datos:{nombre:r.nombre,dni:r.dni,telefono:r.telefono||"",email:r.email}}}
