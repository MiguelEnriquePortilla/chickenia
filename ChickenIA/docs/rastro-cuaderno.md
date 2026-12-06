# Cuaderno semanal de Rastro

- Entrada: **Inicio → Manejo de inventario → Rastro · Cuaderno semanal**. El pedido existente de Rastro se conserva.
- Tres bloques de lunes a domingo: MERPOL (ROSTIZADO), BACHOCO (CRUJIENTE) y COSTILLA · CPIK. Se conservan los encabezados del cuaderno, los dos turnos, las firmas y el espacio de piezas sueltas en los bloques de pollo. Las piezas sueltas se anotan aparte; no hay conversión automática.
- Captura en el renglón. Cero declara que no hubo cantidad; blanco significa que falta capturar. El saldo es anterior más nuevo menos ambos turnos. Se usa el saldo cerrado del día anterior cuando no hay apertura explícita.
- Usa sesión de Inventarios. Los roles de gerencia y Rastro pueden guardar; cocina consulta. Las versiones se agregan en una pestaña dedicada y rechazan guardados sobre una versión antigua.
- No lee ni escribe conteos físicos, pedidos, saldos de CEDIS ni Poster. No confirma traslados. No hay datos reales en el repositorio.
- Pruebas de fecha, arrastre, decimales, ceros, revisión y persistencia simulada: `node --test test/rastro-cuaderno.test.js`. Build: `node scripts/build-static.js`.
