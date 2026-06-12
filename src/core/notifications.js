'use strict';

const vscode = require('vscode');
const logger = require('./logger');

/**
 * Notificaciones al usuario con soporte de modo silencioso.
 * Todo mensaje queda registrado en el log aunque no se muestre,
 * lo que permite que la actualización automática no genere ruido visual.
 */

/**
 * @param {string} message
 * @param {boolean} [silent=false] - Si es true, solo registra en el log
 */
function info(message, silent = false) {
    logger.info(message);
    if (!silent) {
        vscode.window.showInformationMessage(message);
    }
}

/**
 * @param {string} message
 * @param {boolean} [silent=false]
 */
function warn(message, silent = false) {
    logger.warn(message);
    if (!silent) {
        vscode.window.showWarningMessage(message);
    }
}

/**
 * @param {string} message
 * @param {unknown} [errorDetail] - Error original para el log
 * @param {boolean} [silent=false]
 */
function error(message, errorDetail, silent = false) {
    logger.error(message, errorDetail);
    if (!silent) {
        vscode.window.showErrorMessage(message);
    }
}

module.exports = { info, warn, error };
