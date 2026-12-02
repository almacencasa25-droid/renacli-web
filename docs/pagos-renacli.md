# Integración Checkout Pro con Orders API
Rama de revisión; no activar ni aplicar la migración en producción sin pruebas.
## Prueba aislada
- Configurar MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET de prueba exclusivamente en Preview de integracion-pagos-renacli.
- Configurar MP_TEST_PASSWORD (secreto exclusivo, al menos 16 caracteres) en la misma rama.
- URL de webhook: https://renacli-web-git-integracion-pagos-renacli-renacli.vercel.app/api/pagos/mercadopago, evento Order (Mercado Pago).
- /prueba-pagos permite crear una orden ficticia de ARS 1000 y consultar su estado. No accede a Supabase. Solo permite IDs ORDTST. La recepción del webhook queda registrada en logs; consultar también el panel de Mercado Pago.
- Verificar acceso externo al webhook (la protección de despliegue puede bloquearlo). No deshabilitar protección general ni exponer secretos.
- Probar tarjetas de prueba según https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/integration-test/test-purchase-with-card .
- Un 200 con orden no encontrada solo confirma recepción firmada de una simulación, no acredita pago.
## Producción (pendiente)
- Verificar migración SQL en entorno aislado antes de aplicarla. Configurar MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET, MP_COLLECTOR_ID de producción como secretos del servidor y RENACLI_PAGOS_ENABLED=true únicamente tras las pruebas.
- URL de webhook de producción: https://www.renacli.com.ar/api/pagos/mercadopago, evento Order (Mercado Pago).
- Probar firma incorrecta, pago pendiente, diferencia de importe, concurrencia y duplicados, reembolso, contracargo, suspensión y cambio de matrícula, renovación anticipada o vencida. Probar también cancelación y conciliación.
- La pantalla de producción /administrador/pagos permite generar links por importe autorizado. Las altas requieren completar el legajo y asignar matrícula manualmente. No está implementado todavía el alta automática ni la publicación de enlaces en el trámite público. 
