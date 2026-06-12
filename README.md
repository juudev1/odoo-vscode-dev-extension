# VSCode PSQL Databases Input

Extensión para desarrollo con **Odoo + PostgreSQL** en VS Code. Descubre automáticamente las bases de datos de PostgreSQL, los módulos de Odoo y los archivos de configuración (`*.conf`), y los expone como *inputs* (`pickString`) en `.vscode/launch.json` para usarlos en tus configuraciones de depuración.

## Características

- **Bases de datos**: lista las bases de PostgreSQL con `psql` y las publica en el input `databases`.
- **Módulos de Odoo**: descubre módulos (carpetas con `__manifest__.py`) y los publica en el input `modules`.
- **Archivos de configuración**: encuentra archivos `*odoo*.conf` y los publica en el input `confFile`.
- **Actualizar Todo**: un solo comando que refresca las tres listas con barra de progreso.
- **Actualización automática**: refresca las listas periódicamente en segundo plano (configurable, sin notificaciones). Solo actúa si el workspace ya tiene un `launch.json`.
- **Ejecutar Odoo**: asistente interactivo para ejecutar/instalar/actualizar módulos con `odoo-bin`, con detección de entorno virtual (`env`, `venv`, `.venv`).

## Comandos

| Comando | Descripción |
|---|---|
| `odoo_launch_json: Actualizar Todo (config + bases de datos + módulos)` | Refresca las tres listas de una vez |
| `odoo_launch_json: Actualizar Bases de Datos` | Refresca solo el input `databases` |
| `odoo_launch_json: Actualizar Lista de Módulos` | Refresca solo el input `modules` |
| `odoo_launch_json: Actualizar Archivos de configuración` | Refresca solo el input `confFile` |
| `odoo_launch_json: Ejecutar Odoo` | Asistente para ejecutar odoo-bin |

## Configuración (settings.json)

| Setting | Default | Descripción |
|---|---|---|
| `odoo_launch_json.psqlPath` | `"psql"` | Ruta o nombre del ejecutable psql |
| `odoo_launch_json.pythonPath` | `""` | Intérprete de Python para el asistente (vacío = autodetectar) |
| `odoo_launch_json.abrirShell` | `true` | Abrir una shell de Odoo en paralelo al depurar |
| `odoo_launch_json.argumentosAdicionales` | `[]` | Argumentos que se agregan siempre a odoo-bin |
| `odoo_launch_json.servidores` | `[]` | Servidores PostgreSQL a consultar (host/port/user) |
| `odoo_launch_json.autoDetectarClusters` | `true` | Detectar clusters con `pg_lsclusters` |
| `odoo_launch_json.rutasConfiguracion` | `[]` | Rutas donde buscar archivos `.conf` |
| `odoo_launch_json.rutasModulos` | `[]` | Rutas donde buscar módulos |
| `odoo_launch_json.archivoManifiesto` | `"__manifest__.py"` | Archivo que identifica un módulo |
| `odoo_launch_json.exclusionesModulos` | `[]` | Carpetas adicionales a excluir |
| `odoo_launch_json.profundidadMaxima` | `5` | Profundidad máxima de búsqueda |
| `odoo_launch_json.autoUpdate.enabled` | `true` | Habilita la actualización automática |
| `odoo_launch_json.autoUpdate.intervalMinutes` | `10` | Intervalo de actualización (minutos) |

## Varios servidores PostgreSQL

Si tienes más de una instancia de PostgreSQL (p. ej. en los puertos 5432 y 5433), configúralas en `settings.json`:

```jsonc
{
    "odoo_launch_json.servidores": [
        { "port": 5432 },
        { "port": 5433 }
        // también admite "host" y "user": { "host": "10.0.0.5", "port": 5432, "user": "odoo" }
    ]
}
```

Las bases de datos de todos los servidores se combinan (sin duplicados) en el input `databases`.

Si `servidores` está vacío, la extensión intenta detectar los clusters en ejecución con `pg_lsclusters` (Debian/Ubuntu) y, si no está disponible, usa la conexión por defecto de psql (variables de entorno `PGHOST`, `PGPORT`, etc.).

> **Nota:** psql se ejecuta con `-w` (sin prompt de contraseña) para evitar bloqueos. Si un servidor requiere contraseña, configúrala en [`~/.pgpass`](https://www.postgresql.org/docs/current/libpq-pgpass.html) (en Windows: `%APPDATA%\postgresql\pgpass.conf`).

## Panel lateral "Odoo"

En la barra de actividades aparece el icono **Odoo** con un formulario para configurar y lanzar la depuración:

- **Acción** (dropdown con búsqueda): Ejecutar / Actualizar módulo(s) / Instalar módulo(s) / Actualizar TODOS.
- **Archivo de configuración** (dropdown con búsqueda): archivos .conf encontrados en vivo.
- **Base de datos** (dropdown con búsqueda): bases consultadas en vivo a todos los servidores, con opciones "(sin base de datos)" y "✏️ Otra...".
- **Módulos** (lista de checkboxes con filtro): visible solo cuando la acción los usa.
- **Modo --dev** y **opciones avanzadas** (checkboxes) + campo de argumentos libres.
- **▶ Ejecutar**: lanza el debugger directamente con la configuración del formulario, sin preguntar nada.
- **❯_ Shell**: abre `odoo-bin shell` sobre la base seleccionada, cuando tú quieras.

El formulario guarda cada cambio al instante y comparte memoria con el asistente F5: lo que elijas en uno se refleja en el otro. El botón ↻ de la barra del panel recarga las listas.

## Uso con el debugger: una sola configuración con asistente

En lugar de mantener varias configuraciones (ejecutar, actualizar módulo, instalar, actualizar todo), usa una única configuración de tipo `odoo`. Al presionar F5 se abre un asistente que pregunta **qué hacer**, el archivo de configuración, la base de datos (consultada en vivo) y los módulos, y lanza debugpy con los argumentos correctos:

```jsonc
{
    "version": "0.2.0",
    "configurations": [
        { "name": "🚀 Odoo (asistente)", "type": "odoo", "request": "launch" }
    ]
}
```

Acciones disponibles en el asistente:

| Acción | Argumentos generados |
|---|---|
| ❖ Ejecutar Odoo | (BD opcional) |
| ✔ Actualizar módulo(s) | `-u mod1,mod2` |
| ☀ Instalar módulo(s) | `-i mod1,mod2 --stop-after-init` |
| ❰❱ Actualizar TODOS los módulos | `-u all --stop-after-init` |

Para "Ejecutar" y "Actualizar módulo(s)" el asistente ofrece un paso opcional de **modo desarrollo** (`--dev`): puedes marcar `all`, `reload`, `qweb`, `xml` y/o `werkzeug`, o presionar Enter sin seleccionar nada para omitirlo.

### Opciones avanzadas

El último paso del asistente (también opcional, Enter para omitir) permite marcar flags avanzados de odoo-bin — `--test-enable`, `--log-sql`, `--log-web`, `--log-level=debug`, `--stop-after-init`, `--no-http`, `--i18n-overwrite`, `--with-demo`, `--skip-auto-install` — y con "✏️ Otros argumentos" escribir cualquier argumento libre (p. ej. `--test-tags /mi_modulo --http-port 8070`).

Para flags que quieras **siempre**, sin que el asistente los pregunte, usa el setting:

```jsonc
"odoo_launch_json.argumentosAdicionales": ["--limit-time-real=0"]
```

### Shell de Odoo

El comando `odoo_launch_json: Abrir Shell de Odoo` (también disponible como botón ❯_ en el panel) abre una terminal **"Odoo Shell"** con `odoo-bin shell -c <conf> -d <bd_seleccionada> --no-http`, para interactuar con el ORM mientras depuras (el `--no-http` evita el conflicto de puerto con el servidor). Si prefieres que se abra automáticamente cada vez que lanzas el debugger, activa `"odoo_launch_json.abrirShell": true`.

El intérprete de Python se autodetecta (`env`, `venv` o `.venv` del workspace), se puede fijar con `odoo_launch_json.pythonPath`, o si no hay ninguno se usa el intérprete seleccionado en la extensión de Python.

También puedes lanzar el asistente sin tocar launch.json: paleta de comandos → `odoo_launch_json: Depurar Odoo (asistente)`.

## Uso con el debugger: inputs en tiempo real (control manual)

Si prefieres mantener tus propias configuraciones de debugpy con flags personalizados, usa inputs de tipo `command`: las listas se consultan **en el momento de presionar F5**, siempre actualizadas:

```jsonc
{
    "version": "0.2.0",
    "configurations": [
        {
            "name": "✔ Actualizar módulo",
            "type": "debugpy",
            "python": "${workspaceFolder}/env/bin/python3.10",
            "request": "launch",
            "program": "${workspaceFolder}/odoo-bin",
            "args": [
                "-c", "${input:confFile}",
                "-d", "${input:database}",
                "-u", "${input:modules}",
                "--dev=all"
            ],
            "console": "integratedTerminal",
            "logToFile": true
        }
    ],
    "inputs": [
        { "id": "confFile", "type": "command", "command": "odoo_launch_json.pickConfFile" },
        { "id": "database", "type": "command", "command": "odoo_launch_json.pickDatabase" },
        { "id": "modules", "type": "command", "command": "odoo_launch_json.pickModule" }
    ]
}
```

- `pickDatabase` consulta psql en vivo (todos los servidores configurados) e incluye la opción de escribir un nombre manualmente.
- `pickModule` permite **selección múltiple**: los módulos se devuelven separados por coma, formato que aceptan `-u` / `-i`.
- Si cancelas un picker (ESC), el lanzamiento del debugger se aborta.

## Uso con listas estáticas (alternativa)

Los inputs `pickString` que generan los comandos "Actualizar..." siguen funcionando. Su ventaja es que no dependen de la extensión al momento de lanzar (las opciones quedan escritas en `launch.json`); su desventaja es que pueden quedar desactualizadas — para eso existe la actualización automática periódica.

```jsonc
{
    "version": "0.2.0",
    "configurations": [
        {
            "name": "Odoo",
            "type": "debugpy",
            "request": "launch",
            "program": "${workspaceFolder}/odoo-bin",
            "args": ["-c", "${input:confFile}", "-d", "${input:databases}", "-u", "${input:modules}"]
        }
    ]
    // Los inputs "databases", "modules" y "confFile" los genera/actualiza la extensión
}
```

## Arquitectura

```
src/
├── extension.js              # Punto de entrada: orquestación y ciclo de vida
├── core/
│   ├── constants.js          # IDs de comandos, inputs y valores por defecto
│   ├── config.js             # Acceso centralizado a settings
│   ├── logger.js             # Logger sobre OutputChannel
│   └── notifications.js      # Notificaciones con modo silencioso
├── commands/
│   ├── index.js              # Registro de comandos
│   ├── updateCommands.js     # Comandos de actualización de inputs
│   └── runOdoo.js            # Asistente "Ejecutar Odoo"
├── services/
│   ├── databaseService.js    # Acceso a PostgreSQL (psql)
│   ├── moduleService.js      # Descubrimiento de módulos de Odoo
│   ├── confFileService.js    # Descubrimiento de archivos .conf
│   ├── launchJsonService.js  # Lectura/escritura de launch.json
│   ├── autoUpdateService.js  # Temporizador de actualización automática
│   └── odooRunnerService.js  # Construcción y ejecución de comandos odoo-bin
└── utils/
    ├── fsUtils.js            # Sistema de archivos tolerante a errores
    ├── jsonc.js              # Parser de JSON con comentarios
    └── workspaceUtils.js     # Utilidades de workspace
```

Los logs de diagnóstico están en el panel **Output → Odoo Launch JSON**.

## Desarrollo

- Clona el repositorio y ejecuta `npm install`.
- Presiona `F5` para lanzar la extensión en modo de depuración.
- `npm run lint` para validar el código.

## Contribuciones

Las contribuciones son bienvenidas. Por favor, abre un issue o un pull request para proponer mejoras.

## Licencia

[MIT](LICENSE)
