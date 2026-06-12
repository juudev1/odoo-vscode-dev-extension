'use strict';

const vscode = require('vscode');
const path = require('path');
const logger = require('../core/logger');
const notifications = require('../core/notifications');
const { getSettings } = require('../core/config');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const odooRunner = require('../services/odooRunnerService');
const { pathExists } = require('../utils/fsUtils');
const { putFirst, showMultiPick } = require('../utils/quickPickUtils');
const { getLast, saveLast } = require('../core/state');

/**
 * Asistente de depuración de Odoo: una única configuración de launch.json
 * ("type": "odoo") que al lanzarse pregunta qué hacer y construye
 * dinámicamente la configuración real de debugpy.
 */

/** Tipo de debugger contribuido por la extensión */
const DEBUG_TYPE = 'odoo';

const ACTIONS = {
    RUN: 'run',
    UPDATE: 'update',
    INSTALL: 'install',
    UPDATE_ALL: 'updateAll'
};

/** Resultado de un paso del asistente: cancelado o con valor */
const CANCELLED = Symbol('cancelled');

/** Etiqueta del item de argumentos libres en opciones avanzadas */
const CUSTOM_ARGS_LABEL = '✏️ Otros argumentos (escribir)...';

/**
 * Paso 1: acción a realizar.
 * @returns {Promise<string|typeof CANCELLED>}
 */
async function pickAction() {
    const items = [
        { label: '❖ Ejecutar Odoo', description: 'Levantar el servidor', action: ACTIONS.RUN },
        { label: '✔ Actualizar módulo(s)', description: 'odoo-bin -u <módulos>', action: ACTIONS.UPDATE },
        { label: '☀ Instalar módulo(s)', description: 'odoo-bin -i <módulos> --stop-after-init', action: ACTIONS.INSTALL },
        { label: '❰❱ Actualizar TODOS los módulos', description: 'odoo-bin -u all --stop-after-init', action: ACTIONS.UPDATE_ALL }
    ];

    // La última acción usada se ofrece primero
    const lastIndex = items.findIndex((item) => item.action === getLast('action'));
    if (lastIndex > 0) {
        items.unshift(items.splice(lastIndex, 1)[0]);
    }

    const selected = await vscode.window.showQuickPick(items, { placeHolder: '¿Qué desea hacer?' });
    if (!selected) {
        return CANCELLED;
    }
    saveLast('action', selected.action);
    return selected.action;
}

/**
 * Paso 2: archivo de configuración (en vivo).
 * @returns {Promise<string|null|typeof CANCELLED>} Ruta, null (sin archivo) o cancelado
 */
async function pickConfFile() {
    const SIN_ARCHIVO = '⏭️ Sin archivo de configuración';
    const confFiles = confFileService.findOdooConfFiles();

    if (confFiles.length === 0) {
        notifications.warn('No se encontraron archivos de configuración .conf; se lanzará sin -c.');
        return null;
    }

    // El último archivo usado se ofrece primero (null guardado = "sin archivo")
    const last = getLast('confFile');
    const options = putFirst([...confFiles, SIN_ARCHIVO], last === null ? SIN_ARCHIVO : last);

    const selected = await vscode.window.showQuickPick(options, {
        placeHolder: 'Seleccione el archivo de configuración'
    });

    if (!selected) {
        return CANCELLED;
    }
    const value = selected === SIN_ARCHIVO ? null : selected;
    saveLast('confFile', value);
    return value;
}

/**
 * Paso 3: base de datos (en vivo, de todos los servidores).
 * @param {boolean} optional - Si se permite continuar sin base de datos
 * @returns {Promise<string|null|typeof CANCELLED>} Nombre, null (sin BD) o cancelado
 */
async function pickDatabase(optional) {
    const SIN_BD = '⏭️ Sin base de datos';
    const MANUAL = '✏️ Otra (escribir nombre)...';

    const databases = await databaseService.listDatabases();
    let options = [...databases, MANUAL];
    if (optional) {
        options.unshift(SIN_BD);
    }

    // La última base usada se ofrece primero (null guardado = "sin base de datos")
    const last = getLast('database');
    options = putFirst(options, last === null ? SIN_BD : last);

    const selected = await vscode.window.showQuickPick(options, {
        placeHolder: databases.length > 0
            ? 'Seleccione la base de datos'
            : 'No se encontraron bases de datos. Puede escribir un nombre.'
    });

    if (!selected) {
        return CANCELLED;
    }
    if (selected === SIN_BD) {
        saveLast('database', null);
        return null;
    }
    if (selected === MANUAL) {
        const name = await vscode.window.showInputBox({
            prompt: 'Nombre de la base de datos',
            placeHolder: 'mi_bd',
            validateInput: databaseService.validateDatabaseName
        });
        if (!name) {
            return CANCELLED;
        }
        saveLast('database', name);
        return name;
    }
    saveLast('database', selected);
    return selected;
}

/**
 * Paso 4: módulos (en vivo, selección múltiple).
 * @returns {Promise<string|typeof CANCELLED>} Módulos separados por coma, o cancelado
 */
async function pickModules() {
    const modules = moduleService.discoverModules();
    if (modules.length === 0) {
        notifications.warn('No se encontraron módulos con archivo manifiesto.');
        return CANCELLED;
    }

    // Los últimos módulos usados se ofrecen primero y preseleccionados
    const lastModules = getLast('modules', []);
    const ordered = [...modules].sort(
        (a, b) => Number(lastModules.includes(b)) - Number(lastModules.includes(a))
    );
    const items = ordered.map((name) => ({
        label: name,
        picked: lastModules.includes(name)
    }));

    // showMultiPick acepta el elemento resaltado si no se marcó ninguna casilla
    // (antes, Enter sin casillas devolvía vacío y se cancelaba el asistente)
    const selected = await showMultiPick(items, 'Seleccione el/los módulo(s)');
    if (!selected || selected.length === 0) {
        return CANCELLED;
    }

    const names = selected.map((item) => item.label);
    saveLast('modules', names);
    return names.join(',');
}

/**
 * Paso 5: modo desarrollo (opcional).
 * Enter sin seleccionar nada = sin --dev. ESC = cancelar el asistente.
 * @returns {Promise<string|null|typeof CANCELLED>} Valor para --dev (p. ej. "all" o "reload,xml"), null si no se usa
 */
async function pickDevMode() {
    // Las opciones usadas la última vez vienen preseleccionadas
    const lastParts = (getLast('devMode') || '').split(',');

    const items = [
        { label: 'all', description: 'Todas las opciones de desarrollo' },
        { label: 'reload', description: 'Recargar al cambiar código Python' },
        { label: 'qweb', description: 'Depurar plantillas QWeb' },
        { label: 'xml', description: 'Leer vistas desde XML en lugar de la BD' },
        { label: 'werkzeug', description: 'Traceback interactivo en errores HTTP' }
    ].map((item) => ({ ...item, picked: lastParts.includes(item.label) }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Modo desarrollo --dev (opcional): Enter sin seleccionar para omitirlo',
        canPickMany: true
    });

    if (!selected) {
        return CANCELLED;
    }

    let value = null;
    if (selected.length > 0) {
        // "all" engloba al resto
        value = selected.some((item) => item.label === 'all')
            ? 'all'
            : selected.map((item) => item.label).join(',');
    }
    saveLast('devMode', value);
    return value;
}

/**
 * Convierte una línea de argumentos escrita por el usuario en un arreglo argv,
 * respetando comillas simples y dobles.
 * @param {string} input
 * @returns {string[]}
 */
function tokenizeArgs(input) {
    const tokens = input.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    return tokens.map((token) => token.replace(/^["']|["']$/g, ''));
}

/**
 * Paso 6: opciones avanzadas (opcional).
 * Multi-selección de flags comunes de odoo-bin más entrada libre.
 * Enter sin seleccionar nada = sin opciones avanzadas. ESC = cancelar.
 * @returns {Promise<string[]|typeof CANCELLED>}
 */
async function pickAdvancedOptions() {
    const CUSTOM = CUSTOM_ARGS_LABEL;

    // Los flags usados la última vez vienen preseleccionados
    const lastFlags = getLast('advancedFlags', []);

    const items = [
        { label: '--test-enable', description: 'Ejecutar tests tras instalar/actualizar módulos' },
        { label: '--log-sql', description: 'Log DEBUG de las consultas SQL' },
        { label: '--log-web', description: 'Log DEBUG de peticiones/respuestas HTTP' },
        { label: '--log-level=debug', description: 'Nivel de log debug' },
        { label: '--stop-after-init', description: 'Detener el servidor tras la inicialización' },
        { label: '--no-http', description: 'No levantar el servidor HTTP' },
        { label: '--i18n-overwrite', description: 'Sobrescribir traducciones al actualizar' },
        { label: '--with-demo', description: 'Instalar datos de demostración' },
        { label: '--skip-auto-install', description: 'No auto-instalar módulos dependientes' },
        { label: CUSTOM, description: 'Escribir argumentos libres (p. ej. --test-tags /mi_modulo)' }
    ].map((item) => ({ ...item, picked: lastFlags.includes(item.label) }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Opciones avanzadas (opcional): Enter sin seleccionar para omitir',
        canPickMany: true
    });

    if (!selected) {
        return CANCELLED;
    }
    saveLast('advancedFlags', selected.map((item) => item.label));

    const args = selected
        .filter((item) => item.label !== CUSTOM)
        .map((item) => item.label);

    if (selected.some((item) => item.label === CUSTOM)) {
        const custom = await vscode.window.showInputBox({
            prompt: 'Argumentos adicionales para odoo-bin',
            placeHolder: '--test-tags /mi_modulo --log-handler odoo.models:DEBUG',
            value: getLast('advancedCustom', '')
        });
        if (custom === undefined) {
            return CANCELLED;
        }
        saveLast('advancedCustom', custom);
        args.push(...tokenizeArgs(custom));
    }

    return args;
}

/**
 * Detecta el intérprete de Python del proyecto:
 * 1. El configurado en `odoo_launch_json.pythonPath`.
 * 2. El de un entorno virtual (env/venv/.venv) del workspace.
 * 3. Ninguno: debugpy usará el intérprete seleccionado en la extensión de Python.
 * @param {string} workspacePath
 * @returns {string|null}
 */
function resolvePythonInterpreter(workspacePath) {
    const { pythonPath } = getSettings();
    if (pythonPath) {
        return pythonPath;
    }

    const candidates = [];
    for (const envDir of ['env', 'venv', '.venv']) {
        if (process.platform === 'win32') {
            candidates.push(path.join(workspacePath, envDir, 'Scripts', 'python.exe'));
        } else {
            candidates.push(path.join(workspacePath, envDir, 'bin', 'python3'));
            candidates.push(path.join(workspacePath, envDir, 'bin', 'python'));
        }
    }
    return candidates.find(pathExists) || null;
}

/**
 * Construye los argumentos de odoo-bin según la acción elegida.
 * @param {string} action
 * @param {string|null} confFile
 * @param {string|null} database
 * @param {string|null} modules
 * @param {string|null} devMode - Valor para --dev, o null para omitirlo
 * @returns {string[]}
 */
function buildArgs(action, confFile, database, modules, devMode) {
    const args = [];
    if (confFile) {
        args.push('-c', confFile);
    }
    if (database) {
        args.push('-d', database);
    }
    switch (action) {
        case ACTIONS.UPDATE:
            args.push('-u', modules);
            break;
        case ACTIONS.INSTALL:
            args.push('-i', modules, '--stop-after-init');
            break;
        case ACTIONS.UPDATE_ALL:
            args.push('-u', 'all', '--stop-after-init');
            break;
    }
    if (devMode) {
        args.push(`--dev=${devMode}`);
    }
    return args;
}

/**
 * @typedef {Object} WizardResult
 * @property {vscode.DebugConfiguration} config - Configuración debugpy lista
 * @property {string|null} confFile - Archivo de configuración elegido
 * @property {string|null} database - Base de datos elegida
 */

/**
 * Arma el resultado final (configuración debugpy) a partir de las piezas elegidas.
 * @param {vscode.WorkspaceFolder} folder
 * @param {Object} parts
 * @param {string} parts.action
 * @param {string|null} parts.confFile
 * @param {string|null} parts.database
 * @param {string|null} parts.modules
 * @param {string|null} parts.devMode
 * @param {string[]} parts.advancedArgs
 * @returns {WizardResult}
 */
function createWizardResult(folder, { action, confFile, database, modules, devMode, advancedArgs }) {
    const args = [
        ...buildArgs(action, confFile, database, modules, devMode),
        ...advancedArgs,
        // Argumentos persistentes configurados en settings.json
        ...getSettings().extraArgs
    ];

    /** @type {vscode.DebugConfiguration} */
    const config = {
        name: 'Odoo (debugpy)',
        type: 'debugpy',
        request: 'launch',
        program: '${workspaceFolder}/odoo-bin',
        args,
        console: 'integratedTerminal'
    };

    const python = resolvePythonInterpreter(folder.uri.fsPath);
    if (python) {
        config.python = python;
    }

    logger.info(`Lanzando debugpy: odoo-bin ${args.join(' ')}`);
    return { config, confFile, database };
}

/**
 * Reconstruye los argumentos avanzados desde las selecciones guardadas.
 * @returns {string[]}
 */
function buildAdvancedArgsFromState() {
    const flags = getLast('advancedFlags', []);
    const args = flags.filter((flag) => flag !== CUSTOM_ARGS_LABEL);
    if (flags.includes(CUSTOM_ARGS_LABEL)) {
        args.push(...tokenizeArgs(getLast('advancedCustom', '')));
    }
    return args;
}

/**
 * Ejecuta el asistente completo y devuelve la configuración de debugpy lista,
 * o undefined si el usuario canceló algún paso.
 * @param {vscode.WorkspaceFolder} folder
 * @returns {Promise<WizardResult|undefined>}
 */
async function buildDebugConfiguration(folder) {
    const action = await pickAction();
    if (action === CANCELLED) {
        return undefined;
    }

    const confFile = await pickConfFile();
    if (confFile === CANCELLED) {
        return undefined;
    }

    // La base de datos es opcional solo al ejecutar (puede venir del .conf)
    const database = await pickDatabase(action === ACTIONS.RUN || action === ACTIONS.UPDATE_ALL);
    if (database === CANCELLED) {
        return undefined;
    }

    let modules = null;
    if (action === ACTIONS.UPDATE || action === ACTIONS.INSTALL) {
        modules = await pickModules();
        if (modules === CANCELLED) {
            return undefined;
        }
    }

    // Modo desarrollo opcional, solo para acciones que dejan el servidor corriendo
    let devMode = null;
    if (action === ACTIONS.RUN || action === ACTIONS.UPDATE) {
        devMode = await pickDevMode();
        if (devMode === CANCELLED) {
            return undefined;
        }
    }

    // Opciones avanzadas opcionales (flags de testing, logging, HTTP, etc.)
    const advancedArgs = await pickAdvancedOptions();
    if (advancedArgs === CANCELLED) {
        return undefined;
    }

    return createWizardResult(folder, { action, confFile, database, modules, devMode, advancedArgs });
}

/**
 * Construye la configuración directamente desde las selecciones guardadas
 * (usado por el panel). Solo pregunta lo que falte por elegir.
 * @param {vscode.WorkspaceFolder} folder
 * @returns {Promise<WizardResult|undefined>}
 */
async function buildConfigurationFromState(folder) {
    let action = getLast('action');
    if (!action) {
        action = await pickAction();
        if (action === CANCELLED) {
            return undefined;
        }
    }

    // undefined = nunca elegido; null = elegido "sin archivo"
    let confFile = getLast('confFile');
    if (confFile === undefined) {
        confFile = await pickConfFile();
        if (confFile === CANCELLED) {
            return undefined;
        }
    }

    let database = getLast('database');
    if (database === undefined) {
        database = await pickDatabase(action === ACTIONS.RUN || action === ACTIONS.UPDATE_ALL);
        if (database === CANCELLED) {
            return undefined;
        }
    }

    let modules = null;
    if (action === ACTIONS.UPDATE || action === ACTIONS.INSTALL) {
        const stored = getLast('modules', []);
        if (stored.length > 0) {
            modules = stored.join(',');
        } else {
            modules = await pickModules();
            if (modules === CANCELLED) {
                return undefined;
            }
        }
    }

    const devMode = (action === ACTIONS.RUN || action === ACTIONS.UPDATE)
        ? (getLast('devMode') || null)
        : null;

    return createWizardResult(folder, {
        action,
        confFile,
        database,
        modules,
        devMode,
        advancedArgs: buildAdvancedArgsFromState()
    });
}

/**
 * Abre una shell de Odoo bajo demanda, usando el .conf y la base de datos
 * guardados (pregunta solo lo que falte por elegir).
 */
async function openShellInteractive() {
    let confFile = getLast('confFile');
    if (confFile === undefined) {
        confFile = await pickConfFile();
        if (confFile === CANCELLED) {
            return;
        }
    }

    let database = getLast('database');
    if (database === undefined || database === null) {
        database = await pickDatabase(true);
        if (database === CANCELLED) {
            return;
        }
    }

    odooRunner.openOdooShell({ confFile, database });
}

/**
 * Lanza el debugger usando la configuración guardada (sin asistente).
 * Usado por el botón "Ejecutar" del panel.
 */
async function debugOdooFromState() {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
        notifications.error('No hay carpeta de trabajo abierta.');
        return;
    }

    const result = await buildConfigurationFromState(folders[0]);
    if (result) {
        await startOdooSession(folders[0], result);
    }
}

/**
 * Lanza la sesión de depuración y, si está habilitado, abre en paralelo
 * una shell de Odoo sobre la misma base de datos.
 * @param {vscode.WorkspaceFolder} folder
 * @param {WizardResult} result
 */
async function startOdooSession(folder, result) {
    const started = await vscode.debug.startDebugging(folder, result.config);

    if (started && getSettings().openShell) {
        odooRunner.openOdooShell({
            confFile: result.confFile,
            database: result.database
        });
    }
}

/**
 * Comando "Depurar Odoo (asistente)": ejecuta el asistente y lanza el debugger.
 */
async function debugOdoo() {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
        notifications.error('No hay carpeta de trabajo abierta.');
        return;
    }

    const result = await buildDebugConfiguration(folders[0]);
    if (result) {
        await startOdooSession(folders[0], result);
    }
}

/**
 * Provider del tipo "odoo": cuando el usuario lanza una configuración
 * { "type": "odoo" }, corre el asistente y arranca la sesión debugpy real.
 */
class OdooDebugConfigurationProvider {
    /**
     * @param {vscode.WorkspaceFolder|undefined} folder
     * @returns {Promise<undefined>}
     */
    async resolveDebugConfiguration(folder) {
        const targetFolder = folder
            || (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0]);

        if (!targetFolder) {
            notifications.error('No hay carpeta de trabajo abierta.');
            return undefined;
        }

        const result = await buildDebugConfiguration(targetFolder);
        if (result) {
            await startOdooSession(targetFolder, result);
        }

        // Siempre undefined: la sesión "odoo" se cancela y en su lugar
        // corre la sesión debugpy lanzada arriba.
        return undefined;
    }

    /** Configuración inicial sugerida al crear un launch.json de tipo odoo */
    provideDebugConfigurations() {
        return [{ name: '🚀 Odoo (asistente)', type: DEBUG_TYPE, request: 'launch' }];
    }
}

/**
 * Registra el provider del tipo de debugger "odoo".
 * @param {vscode.ExtensionContext} context
 */
function registerOdooDebugProvider(context) {
    const provider = new OdooDebugConfigurationProvider();
    context.subscriptions.push(
        vscode.debug.registerDebugConfigurationProvider(DEBUG_TYPE, provider),
        vscode.debug.registerDebugConfigurationProvider(
            DEBUG_TYPE,
            provider,
            vscode.DebugConfigurationProviderTriggerKind.Dynamic
        )
    );
}

module.exports = {
    DEBUG_TYPE,
    ACTIONS,
    CANCELLED,
    CUSTOM_ARGS_LABEL,
    registerOdooDebugProvider,
    debugOdoo,
    debugOdooFromState,
    openShellInteractive,
    pickAction,
    pickConfFile,
    pickDatabase,
    pickModules,
    pickDevMode,
    pickAdvancedOptions
};
