'use strict';

const vscode = require('vscode');
const { COMMANDS } = require('../core/constants');
const { updateDatabases, updateConfFiles, updateModules, updateAll } = require('./updateCommands');
const { runOdoo } = require('./runOdoo');
const { pickDatabase, pickConfFile, pickModule } = require('./pickers');
const { debugOdoo, openShellInteractive } = require('../debug/odooDebugProvider');
const { runOdooCliCommand } = require('./odooCli');

/**
 * Registro centralizado de los comandos de la extensión.
 * @param {vscode.ExtensionContext} context
 */
function registerCommands(context) {
    /** @type {Record<string, (...args: unknown[]) => unknown>} */
    const handlers = {
        [COMMANDS.UPDATE_DATABASES]: () => updateDatabases(),
        [COMMANDS.UPDATE_CONF_FILES]: () => updateConfFiles(),
        [COMMANDS.UPDATE_MODULES]: () => updateModules(),
        [COMMANDS.UPDATE_ALL]: () => updateAll(),
        [COMMANDS.RUN_ODOO]: runOdoo,
        [COMMANDS.DEBUG_ODOO]: debugOdoo,
        [COMMANDS.OPEN_SHELL]: openShellInteractive,
        [COMMANDS.CLI]: runOdooCliCommand,
        [COMMANDS.PICK_DATABASE]: pickDatabase,
        [COMMANDS.PICK_CONF_FILE]: pickConfFile,
        [COMMANDS.PICK_MODULE]: pickModule
    };

    for (const [commandId, handler] of Object.entries(handlers)) {
        context.subscriptions.push(vscode.commands.registerCommand(commandId, handler));
    }
}

module.exports = { registerCommands };
