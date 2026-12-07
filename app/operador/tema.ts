import type {CSSProperties} from "react"
const paleta=[210,158,267,25,190,333,82,242,45,296,128,352]
export function temaOperador(indice:unknown):CSSProperties {
 const n=Number(indice),i=Number.isSafeInteger(n)&&n>0?n-1:0;
 const h=i<paleta.length?paleta[i]:(i*137.508)%360;
 return {"--op-bg":`hsl(${h} 48% 92%)`,"--op-strong":`hsl(${h} 55% 29%)`,"--op-line":`hsl(${h} 44% 65%)`,"--op-field":`hsl(${h} 30% 97%)`} as CSSProperties
}
