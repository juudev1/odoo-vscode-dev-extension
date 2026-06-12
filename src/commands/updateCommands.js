'use strict';

const vscode = require('vscode');
const notifications = require('../core/notifications');
const { INPUT_IDS } = require('../core/constants');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const launchJsonService = require('../services/launchJsonService');

/**
 * Comandos de actualización de los inputs de launch.json.
 * Todos aceptan un flag `silent` para poder ejecutarse en segundo plano
 * (actualización automática) sin generar notificaciones.
 */

/**
 * Actualiza el input "databases" con las bases de datos de PostgreSQL.
 * @param {boolean} [silent=false]
 */
async function updateDatabases(silent = false) {
    try {
        const databases = await databaseService.listDatabases();
        if (databases.length === 0) {
            notifications.warn('No se encontraron bases de datos.', silent);
            return;
        }

        launchJsonService.upsertPickStringInput({
            id: INPUT_IDS.DATABASES,
            description: 'Seleccione la base de datos',
            options: databases
        });
        notifications.info(`Bases de datos actualizadas: ${databases.join(', ')}`, silent);
    } catch (error) {
        notifications.error(`No se pudieron actualizar las bases de datos: ${error.message}`, error, silent);
    }
}

/**
 * Actualiza el input "confFile" con los archivos .conf de Odoo encontrados.
 * @param {boolean} [silent=false]
 */
async function updateConfFiles(silent = false) {
    try {
        const confFiles = confFileService.findOdooConfFiles();
        if (confFiles.length === 0) {
            notifications.warn('No se encontraron archivos de configuración de Odoo (.conf).', silent);
            return;
        }

        launchJsonService.upsertPickStringInput({
            id: INPUT_IDS.CONF_FILE,
            description: 'Seleccione el archivo de configuración',
            options: confFiles
        });
        notifications.info(`Archivos de configuración actualizados: ${confFiles.length} encontrados.`, silent);
    } catch (error) {
        notifications.error(`No se pudieron actualizar los archivos de configuración: ${error.message}`, error, silent);
    }
}

/**
 * Actualiza el input "modules" con los módulos de Odoo descubiertos.
 * @param {boolean} [silent=false]
 */
async function updateModules(silent = false) {
    try {
        const modules = moduleService.discoverModules();
        if (modules.length === 0) {
            notifications.warn('No se encontraron módulos con archivo manifiesto.', silent);
            return;
        }

        launchJsonService.upsertPickStringInput({
            id: INPUT_IDS.MODULES,
            description: 'Seleccione el módulo a utilizar',
            options: modules
        });
        notifications.info(`Lista de módulos actualizada: ${modules.length} encontrados.`, silent);
    } catch (error) {
        notifications.error(`No se pudo actualizar la lista de módulos: ${error.message}`, error, silent);
    }
}

/**
 * Actualiza todo: archivos de configuración, bases de datos y módulos.
 * @param {boolean} [silent=false]
 */
async function updateAll(silent = false) {
    if (silent) {
        // Modo segundo plano: sin barra de progreso ni notificaciones
        await updateConfFiles(true);
        await updateDatabases(true);
        await updateModules(true);
        return;
    }

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'Actualizando configuración de Odoo',
            cancellable: false
        },
        async (progress) => {
            progress.report({ message: 'Archivos de configuración...' });
            await updateConfFiles(true);

            progress.report({ message: 'Bases de datos...' });
            await updateDatabases(true);

            progress.report({ message: 'Módulos...' });
            await updateModules(true);
        }
    );

    notifications.info('Actualización completa: archivos de configuración, bases de datos y módulos.');
}

module.exports = { updateDatabases, updateConfFiles, updateModules, updateAll };
