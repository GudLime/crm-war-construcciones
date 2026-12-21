# v19 — Bandeja, oportunidades, asignaciones y tareas (21/12)

Automatizado en `scripts/e2e-v19.mjs` (app viva con wa-mock y `BOT_API_KEY`):

```bash
node --env-file=.env scripts/e2e-v19.mjs   # PLAYWRIGHT_CHROME=/ruta/chrome si hace falta
```

1. **La IA contesta → leído.** Entra un mensaje (1 no leído); el cerebro contesta por `/api/bot/messages`; el chat queda con 0 no leídos y sin globito.
2. **DERIVADO.** El cerebro deriva por `/api/bot/handoff`; la fila muestra el globito «DERIVADO» (`[data-derivado]`). Una persona contesta y el globito se va.
3. **Adjunto con progreso.** Con la subida demorada: al tocar Enviar, el adjunto sale de la barra, aparece en el hilo con el relojito y su vista previa local, y el botón muestra el anillo (`svg[data-progreso]`). Al terminar queda el mensaje real y el anillo se va.
4. **Link interno.** Con filtros guardados que dejan afuera al chat, `/inbox?conversation=<id>` lo abre igual y los filtros guardados quedan limpios.
5. **«Ir al chat» gris.** Una oportunidad de un contacto sin chat: la API trae `conChat: false` y en el panel lateral el botón está gris (`aria-disabled`).
6. **Crear contacto desde la oportunidad.** En «Nueva oportunidad», «Contacto asociado» → «+ Crear contacto nuevo…» abre la ventana «Nuevo contacto» encima; al crearlo se cierra, queda elegido y la oportunidad sigue abierta.
7. **Asignaciones.** Una sin asignar con chat: sin desplegar no hay mensajes; «Ver chat» los trae y muestra dentro de la tarjeta sin elegirla; «Ocultar chat» los pliega.
8. **Tareas.** Una llamada y una visita; con el filtro de tipo en «Llamada» solo queda la llamada.
