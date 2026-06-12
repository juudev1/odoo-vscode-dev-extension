'use strict';

const vscode = require('vscode');
const path = require('path');
const logger = require('../core/logger');
const { EXTENSION_NAME } = require('../core/constants');
const { pathExists } = require('../utils/fsUtils');
const { getPrimaryWorkspacePath } = require('../utils/workspaceUtils');

/**
 * Servicio para construir y ejecutar comandos de odoo-bin en una terminal.
 */

/**
 * Busca el script de activación de un entorno virtual (env/venv) en el workspace.
 * @returns {string|null} Ruta del script de activación o null
 */
function findVirtualEnvActivation() {
    const workspacePath = getPrimaryWorkspacePath();
    if (!workspacePath) {
        return null;
    }

    const candidates = [];
    for (const envDir of ['env', 'venv', '.venv']) {
        if (process.platform === 'win32') {
            candidates.push(path.join(workspacePath, envDir, 'Scripts', 'activate.ps1'));
        } else {
            candidates.push(path.join(workspacePath, envDir, 'bin', 'activate'));
        }
    }

    return candidates.find(pathExists) || null;
}

/**
 * @typedef {Object} OdooCommandOptions
 * @property {string|null} confFile - Archivo de configuración (-c)
 * @property {string|null} database - Base de datos (-d)
 * @property {string|null} moduleToUpdate - Módulo a actualizar (-u)
 * @property {string|null} moduleToInstall - Módulo a instalar (-i)
 * @property {boolean} initBase - Si debe inicializar la BD nueva (--init=base)
 */

/**
 * Construye el comando odoo-bin a partir de las opciones seleccionadas.
 * @param {OdooCommandOptions} options
 * @returns {string}
 */
function buildOdooCommand(options) {
    let command = process.platform === 'win32' ? 'python odoo-bin' : './odoo-bin';

    if (options.confFile) {
        command += ` -c "${options.confFile}"`;
    }
    if (options.moduleToUpdate) {
        command += ` -u ${options.moduleToUpdate}`;
    }
    if (options.moduleToInstall) {
        command += ` -i ${options.moduleToInstall}`;
    }
    if (options.database) {
        command += ` -d ${options.database}`;
        if (options.initBase) {
            command += ' --init=base';
        }
    }

    return command;
}

/**
 * Construye el comando para abrir una shell de Odoo (odoo-bin shell).
 * Usa --no-http para no chocar con el puerto del servidor en ejecución.
 * @param {Object} options
 * @param {string|null} options.confFile - Archivo de configuración (-c)
 * @param {string|null} options.database - Base de datos (-d)
 * @returns {string}
 */
function buildShellCommand({ confFile, database }) {
    let command = process.platform === 'win32' ? 'python odoo-bin shell' : './odoo-bin shell';
    if (confFile) {
        command += ` -c "${confFile}"`;
    }
    if (database) {
        command += ` -d ${database}`;
    }
    command += ' --no-http';
    return command;
}

/**
 * Ejecuta los comandos en una terminal dedicada (reutilizable por nombre),
 * activando antes el entorno virtual si existe.
 * Si ya existe una terminal con el mismo nombre, se cierra y se crea de nuevo.
 * @param {string} odooCommand - Comando odoo-bin ya construido
 * @param {string} [terminalName] - Nombre de la terminal
 * @returns {{usedVirtualEnv: string|null}}
 */
function runInTerminal(odooCommand, terminalName = EXTENSION_NAME) {
    const commands = [];

    const activation = findVirtualEnvActivation();
    if (activation) {
        commands.push(process.platform === 'win32' ? `& "${activation}"` : `source "${activation}"`);
    }
    commands.push(odooCommand);

    const existing = vscode.window.terminals.find((t) => t.name === terminalName);
    if (existing) {
        existing.dispose();
    }

    const terminal = vscode.window.createTerminal(terminalName);
    terminal.show(true);
    for (const cmd of commands) {
        terminal.sendText(cmd);
    }

    logger.info(`Ejecutando en terminal "${terminalName}": ${commands.join(' && ')}`);
    return { usedVirtualEnv: activation };
}

/**
 * Abre una shell de Odoo en una terminal paralela, sobre la base de datos indicada.
 * @param {Object} options
 * @param {string|null} options.confFile
 * @param {string|null} options.database
 */
function openOdooShell({ confFile, database }) {
    runInTerminal(buildShellCommand({ confFile, database }), 'Odoo Shell');
}

/**
 * Ejecuta un subcomando del CLI de odoo-bin en una terminal.
 * @param {string} argsLine - Subcomando y argumentos ya armados (p. ej. "db init mi_bd --force")
 * @param {string} [terminalName]
 */
function runCli(argsLine, terminalName = 'Odoo CLI') {
    const base = process.platform === 'win32' ? 'python odoo-bin' : './odoo-bin';
    runInTerminal(`${base} ${argsLine}`, terminalName);
}

module.exports = {
    findVirtualEnvActivation,
    buildOdooCommand,
    buildShellCommand,
    runInTerminal,
    openOdooShell,
    runCli
};
