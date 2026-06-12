'use strict';

const logger = require('./core/logger');
const { onConfigChange } = require('./core/config');
const { initState } = require('./core/state');
const { registerCommands } = require('./commands');
const { registerOdooDebugProvider } = require('./debug/odooDebugProvider');
const { registerPanel } = require('./panel/odooPanel');
const { updateAll } = require('./commands/updateCommands');
const { AutoUpdateService } = require('./services/autoUpdateService');
const launchJsonService = require('./services/launchJsonService');

/**
 * Punto de entrada de la extensión.
 * Solo orquesta: registra comandos, arranca la actualización automática
 * y conecta los listeners de configuración.
 */

/**
 * Tarea periódica: actualiza todos los inputs en modo silencioso.
 * Solo actúa si el workspace ya tiene un launch.json, para no crear
 * archivos en proyectos que no usan la extensión.
 */
async function silentUpdateTask() {
    if (!launchJsonService.exists()) {
        return;
    }
    await updateAll(true);
}

/**
 * @param {import('vscode').ExtensionContext} context
 */
function activate(context) {
    logger.info('Extensión activada.');

    initState(context);
    registerCommands(context);
    registerOdooDebugProvider(context);
    registerPanel(context);

    const autoUpdateService = new AutoUpdateService(silentUpdateTask);
    autoUpdateService.refresh();

    context.subscriptions.push(
        autoUpdateService,
        onConfigChange(() => autoUpdateService.refresh()),
        logger
    );
}

function deactivate() { }

module.exports = { activate, deactivate };
