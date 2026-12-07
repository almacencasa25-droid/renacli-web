"use client"
import {useEffect,useState} from "react"
import TestPanel from "./TestPanel"
export default function LabOnly(){const [allowed,setAllowed]=useState(false),[renacli,setRenacli]=useState(false);useEffect(()=>{setAllowed(window.location.pathname==="/"&&window.location.hostname!=="demo.enfriar.com.ar");setRenacli(window.location.hostname==="test.renacli.com.ar")},[]);return allowed?<><TestPanel/>{renacli&&<div style={{padding:"12px",textAlign:"center",background:"#fff7ed"}}><a href="/laboratorio/" style={{display:"inline-block",background:"#c2410c",color:"white",padding:"12px 18px",borderRadius:8,fontWeight:700,textDecoration:"none"}}>Laboratorio de pruebas RENACLI</a></div>}</>:null}
