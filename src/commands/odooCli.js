'use strict';

const vscode = require('vscode');
const notifications = require('../core/notifications');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const odooRunner = require('../services/odooRunnerService');
const { showMultiPick } = require('../utils/quickPickUtils');

/**
 * Asistente genérico para el CLI de Odoo (odoo-bin).
 * Cada subcomando se describe de forma declarativa con "pasos"; el ejecutor
 * recorre los pasos pidiendo los datos (con listas en vivo donde aplica)
 * y construye la línea de comandos final.
 *
 * Tipos de paso:
 *  - conf:    archivo .conf (-c), opcional
 *  - db:      base de datos (lista en vivo + escribir nombre); flag o posicional
 *  - modules: módulos (multi-selección en vivo); flag o posicional
 *  - input:   texto libre (con validación opcional); flag o posicional
 *  - choice:  selección única entre valores fijos
 *  - flags:   multi-selección de banderas booleanas
 *  - file / files / saveFile / folder: diálogos nativos de archivos
 *  - confirm: confirmación modal (para operaciones destructivas)
 */

/** Marca de cancelación del asistente */
const CANCELLED = Symbol('cancelled');

/** Encierra en comillas los valores con espacios */
function quote(value) {
    return /\s/.test(value) ? `"${value}"` : value;
}

/** Empuja un valor con su flag (o posicional si no hay flag) */
function pushValue(args, flag, value) {
    if (flag) {
        args.push(flag);
    }
    args.push(quote(value));
}

// ---------------------------------------------------------------------------
// Ejecutores de cada tipo de paso. Devuelven true, o CANCELLED si el usuario
// canceló un paso obligatorio.
// ---------------------------------------------------------------------------

async function stepConf(step, args) {
    const SKIP = '⏭️ Sin archivo de configuración';
    const confFiles = confFileService.findOdooConfFiles();
    if (confFiles.length === 0) {
        return true;
    }
    const selected = await vscode.window.showQuickPick([...confFiles, SKIP], {
        placeHolder: 'Archivo de configuración (-c)'
    });
    if (!selected) {
        return CANCELLED;
    }
    if (selected !== SKIP) {
        pushValue(args, '-c', selected);
    }
    return true;
}

async function stepDb(step, args) {
    const SKIP = '⏭️ Omitir';
    const MANUAL = '✏️ Otra (escribir nombre)...';
    const databases = await databaseService.listDatabases();
    const options = [...databases, MANUAL];
    if (step.optional) {
        options.unshift(SKIP);
    }

    let selected = await vscode.window.showQuickPick(options, {
        placeHolder: step.prompt || 'Seleccione la base de datos'
    });
    if (!selected) {
        return CANCELLED;
    }
    if (selected === SKIP) {
        return true;
    }
    if (selected === MANUAL) {
        selected = await vscode.window.showInputBox({
            prompt: step.prompt || 'Nombre de la base de datos',
            validateInput: databaseService.validateDatabaseName
        });
        if (!selected) {
            return CANCELLED;
        }
    }
    pushValue(args, step.flag || null, selected);
    return true;
}

async function stepModules(step, args) {
    const modules = moduleService.discoverModules();
    if (modules.length === 0) {
        notifications.warn('No se encontraron módulos con archivo manifiesto.');
        return CANCELLED;
    }
    const selected = await showMultiPick(
        modules.map((name) => ({ label: name })),
        step.prompt || 'Seleccione el/los módulo(s)'
    );
    if (!selected || selected.length === 0) {
        return CANCELLED;
    }
    const names = selected.map((item) => item.label);
    pushValue(args, step.flag || null, names.join(step.join || ' '));
    return true;
}

async function stepInput(step, args) {
    const value = await vscode.window.showInputBox({
        prompt: step.prompt,
        placeHolder: step.placeholder || '',
        password: Boolean(step.password),
        validateInput: step.validate === 'dbname' ? databaseService.validateDatabaseName : undefined
    });
    if (value === undefined) {
        return CANCELLED;
    }
    if (value.trim() === '') {
        return step.optional ? true : CANCELLED;
    }
    pushValue(args, step.flag || null, value.trim());
    return true;
}

async function stepChoice(step, args) {
    const SKIP = '⏭️ Omitir';
    const options = step.optional ? [SKIP, ...step.choices] : step.choices;
    const selected = await vscode.window.showQuickPick(options, { placeHolder: step.prompt });
    if (!selected) {
        return CANCELLED;
    }
    if (selected !== SKIP) {
        pushValue(args, step.flag || null, selected);
    }
    return true;
}

async function stepFlags(step, args) {
    const items = step.choices.map((choice) => ({
        label: typeof choice === 'string' ? choice : choice.flag,
        description: typeof choice === 'string' ? '' : choice.desc
    }));
    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: step.prompt || 'Opciones (Enter sin seleccionar para omitir)',
        canPickMany: true
    });
    if (!selected) {
        return CANCELLED;
    }
    for (const item of selected) {
        args.push(item.label);
    }
    return true;
}

async function stepFileDialog(step, args, { many = false, folders = false, save = false } = {}) {
    let paths = [];
    if (save) {
        const uri = await vscode.window.showSaveDialog({ title: step.prompt });
        if (uri) {
            paths = [uri.fsPath];
        }
    } else {
        const uris = await vscode.window.showOpenDialog({
            title: step.prompt,
            canSelectMany: many,
            canSelectFiles: !folders,
            canSelectFolders: folders,
            openLabel: 'Seleccionar'
        });
        paths = (uris || []).map((uri) => uri.fsPath);
    }

    if (paths.length === 0) {
        return step.optional ? true : CANCELLED;
    }
    if (step.flag) {
        for (const p of paths) {
            pushValue(args, step.flag, p);
        }
    } else {
        for (const p of paths) {
            args.push(quote(p));
        }
    }
    return true;
}

async function stepConfirm(step) {
    const answer = await vscode.window.showWarningMessage(step.message, { modal: true }, 'Continuar');
    return answer === 'Continuar' ? true : CANCELLED;
}

/** Despacha un paso según su tipo */
async function runStep(step, args) {
    switch (step.kind) {
        case 'conf': return stepConf(step, args);
        case 'db': return stepDb(step, args);
        case 'modules': return stepModules(step, args);
        case 'input': return stepInput(step, args);
        case 'choice': return stepChoice(step, args);
        case 'flags': return stepFlags(step, args);
        case 'file': return stepFileDialog(step, args);
        case 'files': return stepFileDialog(step, args, { many: true });
        case 'saveFile': return stepFileDialog(step, args, { save: true });
        case 'folder': return stepFileDialog(step, args, { folders: true });
        case 'confirm': return stepConfirm(step);
        default: return true;
    }
}

// ---------------------------------------------------------------------------
// Catálogo de subcomandos del CLI de Odoo
// ---------------------------------------------------------------------------

/** @type {Array<{label: string, description: string, command: string, steps: Object[], fixedArgs?: string[], terminal?: string}>} */
const CLI_CATALOG = [
    {
        label: 'shell',
        description: 'Consola Python con el ORM cargado',
        command: 'shell',
        terminal: 'Odoo Shell',
        fixedArgs: ['--no-http'],
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '-d', optional: true, prompt: 'Base de datos (opcional)' },
            { kind: 'choice', flag: '--shell-interface', optional: true, prompt: 'REPL preferido (opcional)', choices: ['ipython', 'ptpython', 'bpython', 'python'] }
        ]
    },
    {
        label: 'db init',
        description: 'Crear e inicializar una base de datos nueva',
        command: 'db init',
        steps: [
            { kind: 'conf' },
            { kind: 'input', prompt: 'Nombre de la nueva base de datos', validate: 'dbname' },
            { kind: 'input', flag: '--language', optional: true, prompt: 'Idioma (opcional)', placeholder: 'es_AR' },
            { kind: 'input', flag: '--country', optional: true, prompt: 'Código de país (opcional)', placeholder: 'ar' },
            { kind: 'flags', choices: [{ flag: '--with-demo', desc: 'instalar datos de demostración' }, { flag: '--force', desc: 'eliminar la BD si ya existe' }] }
        ]
    },
    {
        label: 'db dump',
        description: 'Guardar un respaldo de la base de datos',
        command: 'db dump',
        steps: [
            { kind: 'conf' },
            { kind: 'db', prompt: 'Base de datos a respaldar' },
            { kind: 'saveFile', prompt: 'Archivo de destino del dump' },
            { kind: 'choice', flag: '--format', optional: true, prompt: 'Formato (opcional, zip por defecto)', choices: ['zip', 'dump'] },
            { kind: 'flags', choices: [{ flag: '--no-filestore', desc: 'sin filestore' }] }
        ]
    },
    {
        label: 'db load',
        description: 'Restaurar un dump en una base de datos',
        command: 'db load',
        steps: [
            { kind: 'conf' },
            { kind: 'input', optional: true, prompt: 'Nombre de la BD destino (vacío = nombre del archivo)', validate: 'dbname' },
            { kind: 'file', prompt: 'Archivo .zip o dump a restaurar' },
            { kind: 'flags', choices: [{ flag: '--force', desc: 'eliminar la BD si ya existe' }, { flag: '--neutralize', desc: 'neutralizar tras restaurar' }] }
        ]
    },
    {
        label: 'db duplicate',
        description: 'Duplicar una base de datos (incluye filestore)',
        command: 'db duplicate',
        steps: [
            { kind: 'conf' },
            { kind: 'db', prompt: 'Base de datos origen' },
            { kind: 'input', prompt: 'Nombre de la base de datos destino', validate: 'dbname' },
            { kind: 'flags', choices: [{ flag: '--force', desc: 'eliminar destino si existe' }, { flag: '--neutralize', desc: 'neutralizar la copia' }] }
        ]
    },
    {
        label: 'db rename',
        description: 'Renombrar una base de datos',
        command: 'db rename',
        steps: [
            { kind: 'conf' },
            { kind: 'db', prompt: 'Base de datos a renombrar' },
            { kind: 'input', prompt: 'Nuevo nombre', validate: 'dbname' },
            { kind: 'flags', choices: [{ flag: '--force', desc: 'eliminar destino si existe' }] }
        ]
    },
    {
        label: 'db drop',
        description: '⚠️ Eliminar una base de datos',
        command: 'db drop',
        steps: [
            { kind: 'conf' },
            { kind: 'db', prompt: 'Base de datos a ELIMINAR' },
            { kind: 'confirm', message: '⚠️ La base de datos se eliminará de forma permanente. ¿Continuar?' }
        ]
    },
    {
        label: 'i18n loadlang',
        description: 'Cargar y activar idiomas en la base de datos',
        command: 'i18n loadlang',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'input', prompt: 'Códigos de idioma (separados por espacio)', placeholder: 'es es_AR' }
        ]
    },
    {
        label: 'i18n import',
        description: 'Importar archivos de traducción (.po / .csv)',
        command: 'i18n import',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'files', prompt: 'Archivos .po o .csv a importar' },
            { kind: 'input', flag: '-l', prompt: 'Código de idioma de los archivos', placeholder: 'es_AR' },
            { kind: 'flags', choices: [{ flag: '--overwrite', desc: 'sobrescribir traducciones existentes' }] }
        ]
    },
    {
        label: 'i18n export',
        description: 'Exportar traducciones de módulos',
        command: 'i18n export',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'modules', prompt: 'Módulos a exportar' },
            { kind: 'input', flag: '-l', optional: true, prompt: 'Idiomas (vacío = plantilla pot)', placeholder: 'es_AR' },
            { kind: 'saveFile', flag: '-o', optional: true, prompt: 'Archivo de salida (opcional)' }
        ]
    },
    {
        label: 'module install',
        description: 'Instalar módulos directamente',
        command: 'module install',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'modules', prompt: 'Módulos a instalar' }
        ]
    },
    {
        label: 'module uninstall',
        description: 'Desinstalar módulos directamente',
        command: 'module uninstall',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'modules', prompt: 'Módulos a desinstalar' },
            { kind: 'confirm', message: 'Se desinstalarán los módulos seleccionados (y sus datos). ¿Continuar?' }
        ]
    },
    {
        label: 'module upgrade',
        description: 'Actualizar módulos directamente',
        command: 'module upgrade',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'modules', prompt: 'Módulos a actualizar' },
            { kind: 'flags', choices: [{ flag: '--outdated', desc: 'solo si hay versión más nueva en disco' }] }
        ]
    },
    {
        label: 'module forcedemo',
        description: '⚠️ Forzar la instalación de datos de demostración',
        command: 'module forcedemo',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '--database', prompt: 'Base de datos' },
            { kind: 'confirm', message: '⚠️ Instalar datos demo es IRREVERSIBLE. Se recomienda un db dump antes. ¿Continuar?' }
        ]
    },
    {
        label: 'neutralize',
        description: 'Neutralizar una base de datos (desactivar correos, crons...)',
        command: 'neutralize',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '-d', prompt: 'Base de datos a neutralizar' },
            { kind: 'flags', choices: [{ flag: '--stdout', desc: 'mostrar el SQL en lugar de aplicarlo' }] }
        ]
    },
    {
        label: 'scaffold',
        description: 'Crear el esqueleto de un módulo nuevo',
        command: 'scaffold',
        steps: [
            { kind: 'input', prompt: 'Nombre del módulo nuevo', placeholder: 'mi_modulo' },
            { kind: 'folder', optional: true, prompt: 'Carpeta destino (vacío = directorio actual)' },
            { kind: 'folder', flag: '-t', optional: true, prompt: 'Carpeta de plantilla (opcional)' }
        ]
    },
    {
        label: 'populate',
        description: 'Poblar una base de datos con datos duplicados (benchmarking)',
        command: 'populate',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '-d', prompt: 'Base de datos a poblar' },
            { kind: 'input', flag: '--models', prompt: 'Modelos a poblar', placeholder: 'res.partner,account.move' },
            { kind: 'input', flag: '--factors', optional: true, prompt: 'Factores (opcional)', placeholder: '1000' }
        ]
    },
    {
        label: 'cloc',
        description: 'Contar líneas de código de módulos extra',
        command: 'cloc',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '-d', optional: true, prompt: 'Base de datos (opcional)' },
            { kind: 'folder', flag: '-p', optional: true, prompt: 'Carpeta a procesar (opcional)' },
            { kind: 'flags', choices: [{ flag: '--verbose', desc: 'detalle por archivo' }] }
        ]
    },
    {
        label: 'obfuscate',
        description: '⚠️ Ofuscar datos de la base (no es anonimización segura)',
        command: 'obfuscate',
        steps: [
            { kind: 'conf' },
            { kind: 'db', flag: '-d', prompt: 'Base de datos' },
            { kind: 'input', flag: '--pwd', prompt: 'Contraseña de ofuscación', password: true },
            { kind: 'flags', choices: [
                { flag: '--unobfuscate', desc: 'revertir la ofuscación' },
                { flag: '--pertablecommit', desc: 'commit por tabla' },
                { flag: '-y', desc: 'sin confirmación manual' }
            ] },
            { kind: 'confirm', message: '⚠️ La ofuscación modifica los datos de la base. ¿Continuar?' }
        ]
    },
    {
        label: 'deploy',
        description: 'Subir e instalar un módulo en un servidor remoto',
        command: 'deploy',
        steps: [
            { kind: 'folder', prompt: 'Carpeta del módulo a desplegar' },
            { kind: 'input', optional: true, prompt: 'URL del servidor (vacío = http://localhost:8069)' },
            { kind: 'input', flag: '--db', optional: true, prompt: 'Base de datos (opcional)' },
            { kind: 'input', flag: '--login', optional: true, prompt: 'Usuario admin (vacío = admin)' },
            { kind: 'input', flag: '--password', optional: true, password: true, prompt: 'Contraseña (vacío = admin)' },
            { kind: 'flags', choices: [{ flag: '--verify-ssl', desc: 'verificar certificado SSL' }, { flag: '--force', desc: 'reinstalar si ya existe' }] }
        ]
    },
    {
        label: 'upgrade_code',
        description: 'Reescribir el código fuente con scripts de migración',
        command: 'upgrade_code',
        steps: [
            { kind: 'input', flag: '--from', prompt: 'Versión origen', placeholder: '18.0' },
            { kind: 'input', flag: '--to', optional: true, prompt: 'Versión destino (opcional)', placeholder: '19.0' },
            { kind: 'input', flag: '--glob', optional: true, prompt: 'Filtro de archivos (opcional)', placeholder: '**/*.py' },
            { kind: 'flags', choices: [{ flag: '--dry-run', desc: 'solo listar, sin aplicar cambios' }] }
        ]
    }
];

/**
 * Comando "Odoo CLI": elige un subcomando, completa sus argumentos y lo
 * ejecuta en una terminal (con el entorno virtual activado).
 */
async function runOdooCliCommand() {
    try {
        const entry = await vscode.window.showQuickPick(
            CLI_CATALOG.map((item) => ({ label: item.label, description: item.description, entry: item })),
            { placeHolder: 'Subcomando de odoo-bin', matchOnDescription: true }
        );
        if (!entry) {
            return;
        }

        const definition = entry.entry;
        const args = [definition.command];

        for (const step of definition.steps) {
            const result = await runStep(step, args);
            if (result === CANCELLED) {
                return;
            }
        }

        // Argumentos libres para cualquier opción no contemplada
        const extra = await vscode.window.showInputBox({
            prompt: 'Argumentos adicionales (opcional, Enter para omitir)',
            placeHolder: '--addons-path addons --log-level=debug'
        });
        if (extra === undefined) {
            return;
        }
        if (extra.trim() !== '') {
            args.push(extra.trim());
        }

        if (definition.fixedArgs) {
            args.push(...definition.fixedArgs);
        }

        odooRunner.runCli(args.join(' '), definition.terminal);
    } catch (error) {
        notifications.error(`Error al ejecutar el comando CLI: ${error.message}`, error);
    }
}

module.exports = { runOdooCliCommand, CLI_CATALOG };
