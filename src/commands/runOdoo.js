'use strict';

const vscode = require('vscode');
const notifications = require('../core/notifications');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const odooRunner = require('../services/odooRunnerService');
const { getPrimaryWorkspacePath } = require('../utils/workspaceUtils');

/**
 * Comando interactivo para ejecutar Odoo (odoo-bin) desde VS Code.
 * Guía al usuario por: acción → módulo → archivo de configuración → base de datos.
 */

const ACTIONS = {
    RUN: 'ejecutar',
    UPDATE: 'actualizar',
    INSTALL: 'instalar'
};

/**
 * Pregunta al usuario qué acción desea realizar.
 * @returns {Promise<string|null>}
 */
async function pickAction() {
    const action = await vscode.window.showQuickPick(
        [
            { label: 'Ejecutar', description: 'Ejecutar odoo-bin sin parámetros adicionales', value: ACTIONS.RUN },
            { label: 'Actualizar módulo', description: 'Actualizar un módulo existente (-u)', value: ACTIONS.UPDATE },
            { label: 'Instalar módulo', description: 'Instalar un nuevo módulo (-i)', value: ACTIONS.INSTALL }
        ],
        { placeHolder: 'Seleccione la acción que desea realizar' }
    );
    return action ? action.value : null;
}

/**
 * Pregunta por el módulo a usar cuando la acción lo requiere.
 * @param {string} action
 * @returns {Promise<{cancelled: boolean, module: string|null}>}
 */
async function pickModule(action) {
    const modules = moduleService.discoverModules();
    if (modules.length === 0) {
        notifications.warn('No se encontraron módulos. Se ejecutará sin especificar módulo.');
        return { cancelled: false, module: null };
    }

    const selected = await vscode.window.showQuickPick(modules, {
        placeHolder: `Seleccione el módulo a ${action}`
    });
    return { cancelled: !selected, module: selected || null };
}

/**
 * Pregunta por el archivo de configuración (opcional).
 * @returns {Promise<{cancelled: boolean, confFile: string|null}>}
 */
async function pickConfFile() {
    const SIN_ARCHIVO = 'Sin archivo de configuración';
    const confFiles = confFileService.findOdooConfFiles();

    if (confFiles.length === 0) {
        notifications.warn('No se encontraron archivos de configuración .conf');
        return { cancelled: false, confFile: null };
    }

    const selected = await vscode.window.showQuickPick([...confFiles, SIN_ARCHIVO], {
        placeHolder: 'Seleccione el archivo de configuración (opcional)'
    });

    if (!selected) {
        return { cancelled: true, confFile: null };
    }
    return { cancelled: false, confFile: selected === SIN_ARCHIVO ? null : selected };
}

/**
 * Pide al usuario el nombre de una base de datos nueva, con validación.
 * @param {string[]} existingDatabases
 * @returns {Promise<string|null>}
 */
async function promptNewDatabaseName(existingDatabases) {
    return vscode.window.showInputBox({
        prompt: 'Ingrese el nombre de la nueva base de datos',
        placeHolder: 'mi_nueva_bd',
        validateInput: (value) => {
            const error = databaseService.validateDatabaseName(value);
            if (error) {
                return error;
            }
            if (existingDatabases.includes(value)) {
                return 'Esta base de datos ya existe';
            }
            return null;
        }
    });
}

/**
 * Pregunta por la base de datos: existente, nueva o ninguna.
 * @returns {Promise<{cancelled: boolean, database: string|null, isNew: boolean}>}
 */
async function pickDatabase() {
    const NUEVA = '➕ Nueva base de datos';
    const SIN_BD = '⏭️ Continuar sin base de datos';

    const databases = await databaseService.listDatabases();
    const options = databases.length > 0
        ? [NUEVA, SIN_BD, ...databases]
        : [NUEVA, SIN_BD];

    const placeHolder = databases.length > 0
        ? 'Seleccione la base de datos'
        : 'No se encontraron bases de datos. ¿Desea crear una nueva?';

    const selected = await vscode.window.showQuickPick(options, { placeHolder });
    if (!selected) {
        return { cancelled: true, database: null, isNew: false };
    }
    if (selected === SIN_BD) {
        return { cancelled: false, database: null, isNew: false };
    }
    if (selected === NUEVA) {
        const name = await promptNewDatabaseName(databases);
        if (!name) {
            return { cancelled: true, database: null, isNew: false };
        }
        notifications.info(`Se creará la nueva base de datos: ${name}`);
        return { cancelled: false, database: name, isNew: true };
    }
    return { cancelled: false, database: selected, isNew: false };
}

/**
 * Flujo principal del comando "Ejecutar Odoo".
 */
async function runOdoo() {
    try {
        if (!getPrimaryWorkspacePath()) {
            notifications.error('No hay carpeta de trabajo abierta.');
            return;
        }

        // Paso 1: acción
        const action = await pickAction();
        if (!action) {
            return;
        }

        // Paso 2: módulo (solo para actualizar/instalar)
        let module = null;
        if (action === ACTIONS.UPDATE || action === ACTIONS.INSTALL) {
            const result = await pickModule(action);
            if (result.cancelled) {
                return;
            }
            module = result.module;
        }

        // Paso 3: archivo de configuración
        const confResult = await pickConfFile();
        if (confResult.cancelled) {
            return;
        }

        // Paso 4: base de datos
        const dbResult = await pickDatabase();
        if (dbResult.cancelled) {
            return;
        }

        if (!dbResult.database && (action === ACTIONS.UPDATE || action === ACTIONS.INSTALL)) {
            notifications.warn('Se recomienda especificar una base de datos al actualizar o instalar un módulo.');
        }

        // Paso 5: construir y ejecutar el comando
        const command = odooRunner.buildOdooCommand({
            confFile: confResult.confFile,
            database: dbResult.database,
            moduleToUpdate: action === ACTIONS.UPDATE ? module : null,
            moduleToInstall: action === ACTIONS.INSTALL ? module : null,
            initBase: dbResult.isNew && action === ACTIONS.RUN
        });

        const { usedVirtualEnv } = odooRunner.runInTerminal(command);
        if (!usedVirtualEnv) {
            notifications.warn('No se encontró entorno virtual (env/venv). Asegúrese de tenerlo configurado.');
        }

        notifications.info('Ejecutando Odoo...');
    } catch (error) {
        notifications.error(`Error al ejecutar Odoo: ${error.message}`, error);
    }
}

module.exports = { runOdoo };
