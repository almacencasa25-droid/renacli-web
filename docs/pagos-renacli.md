# Integración Mercado Pago (preparación)
Rama de revisión. No activar ni aplicar la migración en producción sin prueba aislada.
- Crear una aplicación Checkout Pro en Mercado Pago, comprobar disponibilidad del flujo clásico de pagos y configurar notificaciones del tópico payment.
- URL productiva de notificaciones: https://www.renacli.com.ar/api/pagos/mercadopago
- Configurar directamente en Vercel, como secretos del servidor: MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET, MP_COLLECTOR_ID (identificador de la cuenta receptora). No compartir claves por chat ni GitHub.
- RENACLI_PAGOS_ENABLED=true solo después de verificar el entorno y la migración. La ruta rechaza pagos de prueba; para pruebas de sandbox usar base aislada y adaptar exclusivamente el modo de prueba antes de activar producción.
- Aplicar supabase_pagos_renacli.sql en base aislada y verificar privilegios (solo service_role). La interfaz utiliza importe autorizado por el administrador, no se fijaron precios por defecto. El acceso está en /administrador/pagos.
- Probar firma incorrecta, pago pendiente, importe diferente, duplicados concurrentes, pago revertido, matrícula suspendida/liberada/cambiada después de emitir la orden, renovación anticipada y vencida, y falta de credenciales. Verificar que el vencimiento se extiende una única vez desde la mayor de la fecha actual y el vencimiento anterior.
- Altas nuevas: registra el pago asociado al trámite; todavía requiere completar alta administrativa, incluida la foto, asignación del número y la habilitación de credencial, conforme al flujo existente. No automatiza la aprobación de documentos.
- Pendiente: prueba integral de checkout/webhook, política de cancelación/conciliación y contracargos, configuración de tarifas, enlace público al trámite y automatización del alta después de validar todos los datos.
