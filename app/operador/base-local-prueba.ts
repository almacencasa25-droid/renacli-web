// Base de datos del navegador, aislada por UUID del operador. No se conecta a Supabase.
import type {EvaluacionOperador} from "./evaluaciones-tipos"
export type Datos=Record<string,string>
export type Paso="datos"|"revisar"|"foto"|"disponibilidad"|"clave"|"entrega"|"vincular"|"solicitud"|"enviar"|"pago"|"aceptacion"|"bienvenida"|"final"
export type RegistroPrueba={id:string;matricula:string;datos:Datos;paso:Paso;numerada:boolean;suspendida:boolean;foto:Blob|null;fotoDemo?:string;importe:string;vence?:string;enfriar?:boolean;operacion?:string;fechaPago?:string;evaluacion_id?:string}
const seed=(id:string,nombre:string,matricula:string,domicilio:string,provincia:string,fotoDemo:string,paso:Paso,dni:string):RegistroPrueba=>({id,matricula,datos:{nombre,dni,telefono:"0000000000",email:id+"@example.invalid",domicilio,localidad:"Villa Demostración",provincia},paso,numerada:true,suspendida:false,foto:null,fotoDemo,importe:"52500"})
export const ejemplos=()=>[
 seed("demo-masculino","Martín Vega","RNC-TEST-0001","Calle Ejemplo Norte XXX","Buenos Aires (ficticio)","https://test.renacli.com.ar/masculino.webp","final","00000001"),
 seed("demo-femenino","Lucía Montes","RNC-TEST-0002","Calle Ejemplo Sur XXX","Córdoba (ficticio)","https://test.renacli.com.ar/femenino.webp","clave","00000002")
]
export function nuevoRegistro():RegistroPrueba{return {id:crypto.randomUUID(),matricula:"RNC-XXXXXX",datos:{},paso:"datos",numerada:false,suspendida:false,foto:null,importe:"52500"}}
function terminado(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error("Operación cancelada"));tx.onerror=()=>reject(tx.error||Error("Error de almacenamiento"))})}
export async function abrirBase(owner:string):Promise<{db:IDBDatabase;registros:RegistroPrueba[];evaluaciones:EvaluacionOperador[]}>{
 if(!/^[0-9a-f-]{36}$/i.test(owner))throw Error("Operador inválido")
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open("renacli-capacitacion-v1-"+owner,2);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("matriculados_prueba")){const store=req.result.createObjectStore("matriculados_prueba",{keyPath:"id"});for(const r of ejemplos())store.put(r)}if(!req.result.objectStoreNames.contains("evaluaciones_prueba")){const store=req.result.createObjectStore("evaluaciones_prueba",{keyPath:"consulta_id"});for(const r of ejemplosEvaluacion())store.put(r)}};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Base de prueba bloqueada"))})
 const tx=db.transaction("matriculados_prueba","readonly"),done=terminado(tx)
 const registros=await new Promise<RegistroPrueba[]>((resolve,reject)=>{const req=tx.objectStore("matriculados_prueba").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})
 await done
 const evtx=db.transaction("evaluaciones_prueba","readonly"),evdone=terminado(evtx);const evaluaciones=await new Promise<EvaluacionOperador[]>((resolve,reject)=>{const req=evtx.objectStore("evaluaciones_prueba").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});await evdone;return {db,registros,evaluaciones}
}
export function guardarLocal(db:IDBDatabase,r:RegistroPrueba){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx);tx.objectStore("matriculados_prueba").put(r);return done}
export function restaurarEjemplos(db:IDBDatabase){const tx=db.transaction("matriculados_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("matriculados_prueba");const registros=ejemplos();store.clear();registros.forEach(r=>store.put(r));return done.then(()=>registros)}

export function ejemplosEvaluacion():EvaluacionOperador[]{return [{consulta_id:"aspirante-demo-1",tramite:"REN-PRUEBA-0001",dni:"00000003",nombre:"Aspirante de prueba 1",email:"aspirante1@example.invalid",telefono:"0000000000",evaluacion_id:null,codigo:null,habilitada:false,aprobado:null,estado_examen:null,porcentaje:null,maximos:3,usados:0,aprobado_final:false,matriculado_id:null},{consulta_id:"aspirante-demo-2",tramite:"REN-PRUEBA-0002",dni:"00000004",nombre:"Aspirante de prueba 2",email:"aspirante2@example.invalid",telefono:"0000000000",evaluacion_id:"EVAL-PRUEBA-0002",codigo:"RNC-EVAL-XXXXXX",habilitada:true,aprobado:false,estado_examen:"finalizada",porcentaje:60,maximos:3,usados:1,aprobado_final:false,matriculado_id:null}]}
export function guardarEvaluacionLocal(db:IDBDatabase,r:EvaluacionOperador){const tx=db.transaction("evaluaciones_prueba","readwrite"),done=terminado(tx);tx.objectStore("evaluaciones_prueba").put(r);return done}
export function matricularEvaluacionLocal(db:IDBDatabase,r:RegistroPrueba,e:EvaluacionOperador){const tx=db.transaction(["matriculados_prueba","evaluaciones_prueba"],"readwrite"),done=terminado(tx);tx.objectStore("matriculados_prueba").put(r);tx.objectStore("evaluaciones_prueba").put({...e,matriculado_id:r.id});return done}
export function restaurarEvaluaciones(db:IDBDatabase){const tx=db.transaction("evaluaciones_prueba","readwrite"),done=terminado(tx),store=tx.objectStore("evaluaciones_prueba");const rows=ejemplosEvaluacion();store.clear();rows.forEach(r=>store.put(r));return done.then(()=>rows)}
