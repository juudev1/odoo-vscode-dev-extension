'use strict';

const vscode = require('vscode');
const { CONFIG_SECTION, DEFAULTS } = require('./constants');

/**
 * Acceso tipado y centralizado a la configuración de la extensión.
 * Ningún otro módulo debe leer `workspace.getConfiguration` directamente.
 */

/**
 * @typedef {Object} ExtensionSettings
 * @property {string} psqlPath - Ruta o nombre del ejecutable psql
 * @property {string} pythonPath - Intérprete de Python para el debugger (vacío = autodetectar)
 * @property {boolean} openShell - Abrir una shell de Odoo en paralelo al depurar
 * @property {string[]} extraArgs - Argumentos adicionales que se agregan siempre a odoo-bin
 * @property {Array<{host?: string, port?: number, user?: string}>} servers - Servidores PostgreSQL a consultar
 * @property {boolean} autoDetectClusters - Detectar clusters con pg_lsclusters si no hay servidores configurados
 * @property {string[]} configSearchPaths - Rutas donde buscar archivos .conf de Odoo
 * @property {string[]} moduleSearchPaths - Rutas donde buscar módulos de Odoo
 * @property {string} manifestFile - Nombre del archivo manifiesto que identifica un módulo
 * @property {string[]} moduleExclusions - Patrones de carpetas a excluir en la búsqueda de módulos
 * @property {number} maxSearchDepth - Profundidad máxima de búsqueda recursiva
 * @property {{enabled: boolean, intervalMinutes: number}} autoUpdate - Actualización automática
 */

/**
 * Lee la configuración actual de la extensión.
 * @returns {ExtensionSettings}
 */
function getSettings() {
    const cfg = vscode.workspace.getConfiguration(CONFIG_SECTION);
    return {
        psqlPath: cfg.get('psqlPath', DEFAULTS.PSQL_PATH),
        pythonPath: cfg.get('pythonPath', ''),
        openShell: cfg.get('abrirShell', false),
        extraArgs: cfg.get('argumentosAdicionales', []),
        servers: cfg.get('servidores', []),
        autoDetectClusters: cfg.get('autoDetectarClusters', true),
        configSearchPaths: cfg.get('rutasConfiguracion', []),
        moduleSearchPaths: cfg.get('rutasModulos', []),
        manifestFile: cfg.get('archivoManifiesto', DEFAULTS.MANIFEST_FILE),
        moduleExclusions: cfg.get('exclusionesModulos', []),
        maxSearchDepth: cfg.get('profundidadMaxima', DEFAULTS.MAX_SEARCH_DEPTH),
        autoUpdate: {
            enabled: cfg.get('autoUpdate.enabled', true),
            intervalMinutes: Math.max(1, cfg.get('autoUpdate.intervalMinutes', DEFAULTS.AUTO_UPDATE_INTERVAL_MINUTES))
        }
    };
}

/**
 * Suscribe un callback a los cambios de configuración de esta extensión.
 * @param {() => void} callback
 * @returns {vscode.Disposable}
 */
function onConfigChange(callback) {
    return vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration(CONFIG_SECTION)) {
            callback();
        }
    });
}

module.exports = { getSettings, onConfigChange };
