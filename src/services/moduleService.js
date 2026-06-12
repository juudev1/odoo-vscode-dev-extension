'use strict';

const path = require('path');
const logger = require('../core/logger');
const { getSettings } = require('../core/config');
const { DEFAULTS } = require('../core/constants');
const { safeReadDir, pathExists, isExcludedDir } = require('../utils/fsUtils');
const { getWorkspaceFolders, resolvePath } = require('../utils/workspaceUtils');

/**
 * Servicio de descubrimiento de módulos de Odoo.
 * Un directorio se considera módulo si contiene el archivo manifiesto
 * (por defecto __manifest__.py).
 */

/**
 * Busca módulos recursivamente a partir de un directorio.
 * Si un directorio es módulo, no se desciende a sus subdirectorios.
 * @param {string} dir - Directorio actual
 * @param {Object} options
 * @param {string} options.manifestFile - Nombre del archivo manifiesto
 * @param {string[]} options.exclusions - Carpetas a excluir
 * @param {number} options.maxDepth - Profundidad máxima
 * @param {number} [depth=0] - Profundidad actual
 * @returns {string[]} Nombres de los módulos encontrados
 */
function searchModules(dir, options, depth = 0) {
    if (depth > options.maxDepth) {
        return [];
    }

    // Si este directorio contiene el manifiesto, es un módulo: no descender más
    if (pathExists(path.join(dir, options.manifestFile))) {
        return [path.basename(dir)];
    }

    const found = [];
    for (const entry of safeReadDir(dir)) {
        if (!entry.isDirectory()) {
            continue;
        }
        if (isExcludedDir(entry.name, options.exclusions)) {
            continue;
        }
        found.push(...searchModules(path.join(dir, entry.name), options, depth + 1));
    }
    return found;
}

/**
 * Descubre los módulos de Odoo en las rutas configuradas o en el workspace.
 * @returns {string[]} Nombres únicos de módulos, ordenados alfabéticamente
 */
function discoverModules() {
    const settings = getSettings();

    const options = {
        manifestFile: settings.manifestFile,
        exclusions: [...new Set([...DEFAULTS.EXCLUDED_DIRS, ...settings.moduleExclusions])],
        maxDepth: settings.maxSearchDepth
    };

    // Rutas configuradas (validadas) o, por defecto, las carpetas del workspace
    const validatedPaths = settings.moduleSearchPaths
        .map(resolvePath)
        .filter((p) => p !== null);

    const searchRoots = validatedPaths.length > 0
        ? validatedPaths
        : getWorkspaceFolders().map((folder) => folder.uri.fsPath);

    if (searchRoots.length === 0) {
        logger.warn('No hay rutas donde buscar módulos (sin workspace ni rutas configuradas).');
        return [];
    }

    logger.info(`Buscando módulos en: ${searchRoots.join(', ')}`);

    const found = [];
    for (const root of searchRoots) {
        found.push(...searchModules(root, options));
    }

    const unique = [...new Set(found)].sort((a, b) => a.localeCompare(b));
    logger.info(`Módulos encontrados: ${unique.length}`);
    return unique;
}

module.exports = { discoverModules };
