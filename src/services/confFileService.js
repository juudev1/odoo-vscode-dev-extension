'use strict';

const path = require('path');
const logger = require('../core/logger');
const { getSettings } = require('../core/config');
const { DEFAULTS } = require('../core/constants');
const { safeReadDir, isExcludedDir } = require('../utils/fsUtils');
const { getWorkspaceFolders, resolvePath } = require('../utils/workspaceUtils');

/**
 * Servicio de descubrimiento de archivos de configuración de Odoo (*.conf).
 */

/**
 * Determina si un archivo es un archivo de configuración de Odoo.
 * @param {string} fileName
 * @returns {boolean}
 */
function isOdooConfFile(fileName) {
    const lower = fileName.toLowerCase();
    return lower.includes('odoo') && lower.endsWith('.conf');
}

/**
 * Busca archivos .conf de Odoo de forma recursiva.
 * @param {string} dir - Directorio raíz de la búsqueda
 * @param {number} maxDepth - Profundidad máxima
 * @param {number} [depth=0] - Profundidad actual
 * @returns {string[]} Rutas absolutas de los archivos encontrados
 */
function searchDirectory(dir, maxDepth, depth = 0) {
    if (depth > maxDepth) {
        return [];
    }

    const found = [];
    for (const entry of safeReadDir(dir)) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            if (!isExcludedDir(entry.name, DEFAULTS.EXCLUDED_DIRS)) {
                found.push(...searchDirectory(fullPath, maxDepth, depth + 1));
            }
        } else if (entry.isFile() && isOdooConfFile(entry.name)) {
            found.push(fullPath);
        }
    }
    return found;
}

/**
 * Busca archivos de configuración de Odoo en las rutas configuradas,
 * las carpetas del workspace y (en Linux/macOS) /etc.
 * @returns {string[]} Lista de rutas únicas encontradas
 */
function findOdooConfFiles() {
    const { configSearchPaths, maxSearchDepth } = getSettings();

    // Rutas configuradas por el usuario (validadas) o ubicaciones por defecto
    const searchRoots = configSearchPaths.length > 0
        ? configSearchPaths.map(resolvePath).filter((p) => p !== null)
        : (process.platform === 'win32' ? [] : ['/etc']);

    // Agregar siempre las carpetas del workspace
    for (const folder of getWorkspaceFolders()) {
        if (!searchRoots.includes(folder.uri.fsPath)) {
            searchRoots.push(folder.uri.fsPath);
        }
    }

    logger.info(`Buscando archivos .conf de Odoo en: ${searchRoots.join(', ')}`);

    const found = [];
    for (const root of searchRoots) {
        found.push(...searchDirectory(root, maxSearchDepth));
    }

    const unique = [...new Set(found)].sort((a, b) => a.localeCompare(b));
    logger.info(`Archivos de configuración encontrados: ${unique.length}`);
    return unique;
}

module.exports = { findOdooConfFiles };
