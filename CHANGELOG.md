# Change Log

All notable changes to the "vscode-psql-databases-input" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.1.0] - 2026-06-12

### Added
- **Asistente de depuración** (`"type": "odoo"` en launch.json o comando `odoo_launch_json: Depurar Odoo (asistente)`): una sola configuración que pregunta acción (ejecutar / actualizar / instalar / actualizar todo), archivo .conf, base de datos y módulos, y lanza debugpy con los argumentos correctos. El modo `--dev` es un paso opcional (all/reload/qweb/xml/werkzeug, multi-selección). Autodetecta el intérprete de Python (`env`/`venv`/`.venv`, configurable con `odoo_launch_json.pythonPath`).
- **Opciones avanzadas en el asistente**: paso opcional con flags comunes de odoo-bin (--test-enable, --log-sql, --no-http, etc.) y entrada libre de argumentos; setting `odoo_launch_json.argumentosAdicionales` para flags persistentes.
- **Shell de Odoo en paralelo**: al depurar con el asistente se abre una terminal "Odoo Shell" con `odoo-bin shell` sobre la misma base de datos y `--no-http` (setting `odoo_launch_json.abrirShell`).
- **Pickers en tiempo real para el debugger**: comandos `odoo_launch_json.pickDatabase`, `pickConfFile` y `pickModule` para usar con inputs de tipo `command` en launch.json — las listas se consultan al presionar F5, sin pre-actualización. `pickModule` admite selección múltiple (separados por coma para `-u`/`-i`).
- **Soporte multi-servidor PostgreSQL**: setting `odoo_launch_json.servidores` para consultar varias instancias (host/port/user) y combinar sus bases de datos; autodetección de clusters con `pg_lsclusters` (`odoo_launch_json.autoDetectarClusters`). psql se ejecuta con `-w` para no bloquearse si pide contraseña.
- Comando **Actualizar Todo**: refresca archivos de configuración, bases de datos y módulos en una sola acción con barra de progreso.
- **Actualización automática periódica** de las listas (configurable con `odoo_launch_json.autoUpdate.enabled` e `intervalMinutes`), en modo silencioso y solo si el workspace ya tiene `launch.json`.
- Declaración de settings en `package.json` (`psqlPath`, `rutasConfiguracion`, `rutasModulos`, `archivoManifiesto`, `exclusionesModulos`, `profundidadMaxima`, `autoUpdate.*`), ahora visibles en la UI de configuración.
- Canal de salida **Odoo Launch JSON** con logs de diagnóstico.
- Soporte para `.venv` además de `env` y `venv` al detectar entornos virtuales.

### Changed
- **Refactorización completa** a arquitectura modular (`src/` con capas core, services, commands y utils).
- El input conserva su valor `default` previo si sigue siendo una opción válida.
- Las listas se ordenan alfabéticamente y `launch.json` se crea automáticamente si no existe.

### Added
- **Panel lateral "Odoo"** en la barra de actividades: formulario (webview) con dropdowns **con búsqueda** para acción, archivo .conf y base de datos; checkboxes con filtro para módulos, --dev y opciones avanzadas; campo de argumentos libres; y botones ▶ Ejecutar y ❯_ Shell. Guarda cada cambio al instante y comparte memoria con el asistente. La UI vive en `media/panel/` (HTML/CSS/JS separados del provider).
- **Shell de Odoo bajo demanda**: comando `odoo_launch_json: Abrir Shell de Odoo` y botón en el panel. El auto-lanzado al depurar ahora es opt-in (`odoo_launch_json.abrirShell`, default `false`).
- **Memoria de selecciones** (por workspace): la última acción, archivo .conf, base de datos, módulos, modo --dev y opciones avanzadas se ofrecen primero y/o preseleccionados en la siguiente ejecución.

### Fixed
- **"Actualizar módulo(s)" se cancelaba en silencio** si se presionaba Enter sin marcar la casilla del módulo: ahora la selección múltiple toma el elemento resaltado cuando no hay casillas marcadas.
- El listado de bases de datos no funcionaba en Windows: el comando usaba sintaxis de PowerShell pero `exec` ejecuta `cmd.exe`. Ahora el filtrado se hace en JavaScript y es multiplataforma.
- Se eliminó la ejecución de `find /etc` en Windows (siempre fallaba).
- Validación estricta del nombre de base de datos nueva (evita inyección de comandos en la terminal).

## [Unreleased]

- Initial release
