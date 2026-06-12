'use strict';

/**
 * Parser tolerante para JSON con comentarios (JSONC),
 * el formato que usa VS Code en launch.json y settings.json.
 */

/**
 * Parsea contenido JSONC: elimina comentarios y comas finales antes de parsear.
 * @param {string} content - Contenido del archivo
 * @returns {Object} Objeto parseado
 * @throws {SyntaxError} Si el contenido no es JSON válido tras la limpieza
 */
function parse(content) {
    let cleaned = content;

    // Eliminar comentarios de línea (// ...)
    cleaned = cleaned.replace(/\/\/.*$/gm, '');

    // Eliminar comentarios de bloque (/* ... */)
    cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, '');

    // Eliminar comas finales (inválidas en JSON estricto)
    cleaned = cleaned.replace(/,\s*}/g, '}').replace(/,\s*\]/g, ']');

    return JSON.parse(cleaned);
}

module.exports = { parse };
