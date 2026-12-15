export const COLORES_CREDENCIAL = { azul:"#07539A", verde:"#087443", bordo:"#8B2444", violeta:"#6941A5", petroleo:"#076B75", cobre:"#97451D" } as const
export type ColorCredencial = keyof typeof COLORES_CREDENCIAL
export type DisenoCredencial = {anio:number|null;color:ColorCredencial;version:number}
export function esColorCredencial(v:unknown):v is ColorCredencial{
 return typeof v==="string"&&Object.prototype.hasOwnProperty.call(COLORES_CREDENCIAL,v)
}
export function esAnioCredencial(v:unknown):v is number|null{
 return v===null||(typeof v==="number"&&Number.isInteger(v)&&v>=2026&&v<=2100)
}
