'use strict';

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const logger = require('../core/logger');

/**
 * Utilidades relacionadas con el workspace de VS Code.
 */

/**
 * Obtiene las carpetas del workspace.
 * @returns {readonly vscode.WorkspaceFolder[]}
 */
function getWorkspaceFolders() {
    return vscode.workspace.workspaceFolders || [];
}

/**
 * Obtiene la ruta raíz de la primera carpeta del workspace.
 * @returns {string|null}
 */
function getPrimaryWorkspacePath() {
    const folders = getWorkspaceFolders();
    return folders.length > 0 ? folders[0].uri.fsPath : null;
}

/**
 * Valida y normaliza una ruta. Las rutas relativas se resuelven
 * contra la primera carpeta del workspace.
 * @param {string} originalPath
 * @returns {string|null} Ruta absoluta válida o null si no existe
 */
function resolvePath(originalPath) {
    let absolutePath = originalPath;

    const workspacePath = getPrimaryWorkspacePath();
    if (!path.isAbsolute(originalPath) && workspacePath) {
        absolutePath = path.join(workspacePath, originalPath);
    }

    try {
        fs.accessSync(absolutePath);
        return absolutePath;
    } catch {
        logger.warn(`Ruta inválida o inaccesible: ${originalPath}`);
        return null;
    }
}

module.exports = { getWorkspaceFolders, getPrimaryWorkspacePath, resolvePath };
