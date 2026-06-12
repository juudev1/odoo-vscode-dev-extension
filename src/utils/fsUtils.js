'use strict';

const fs = require('fs');
const logger = require('../core/logger');

/**
 * Utilidades de sistema de archivos tolerantes a errores.
 * Los errores de acceso (permisos, rutas rotas, etc.) se registran
 * en el log pero nunca interrumpen una búsqueda recursiva.
 */

/**
 * Lee las entradas de un directorio sin lanzar excepciones.
 * @param {string} dir
 * @returns {fs.Dirent[]} Entradas del directorio, o [] si no se pudo leer
 */
function safeReadDir(dir) {
    try {
        return fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        logger.warn(`No se pudo leer el directorio: ${dir}`);
        return [];
    }
}

/**
 * Verifica si una ruta existe.
 * @param {string} targetPath
 * @returns {boolean}
 */
function pathExists(targetPath) {
    return fs.existsSync(targetPath);
}

/**
 * Determina si el nombre de un directorio está excluido de una búsqueda.
 * Soporta los patrones glob simples usados en la configuración (`**​/nombre`).
 * @param {string} dirName - Nombre del directorio (no la ruta completa)
 * @param {string[]} exclusions - Lista de exclusiones
 * @returns {boolean}
 */
function isExcludedDir(dirName, exclusions) {
    return exclusions.some((exclusion) => {
        const normalized = exclusion.replace(/^\*\*\//, '').replace(/\/$/, '');
        return dirName === normalized;
    });
}

module.exports = { safeReadDir, pathExists, isExcludedDir };
