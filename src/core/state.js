'use strict';

/**
 * Memoria de selecciones del usuario, persistida por workspace
 * (ExtensionContext.workspaceState). Permite que los pickers recuerden
 * la última opción usada y la ofrezcan primero/preseleccionada.
 */

const KEY_PREFIX = 'odoo_launch_json.last.';

/** @type {import('vscode').Memento|null} */
let storage = null;

/**
 * Inicializa el almacenamiento. Llamar una vez en activate().
 * @param {import('vscode').ExtensionContext} context
 */
function initState(context) {
    storage = context.workspaceState;
}

/**
 * Última selección guardada para una clave.
 * @template T
 * @param {string} key
 * @param {T} [defaultValue]
 * @returns {T}
 */
function getLast(key, defaultValue = undefined) {
    return storage ? storage.get(KEY_PREFIX + key, defaultValue) : defaultValue;
}

/**
 * Guarda la selección para recordarla en la próxima ejecución.
 * @param {string} key
 * @param {unknown} value
 */
function saveLast(key, value) {
    if (storage) {
        storage.update(KEY_PREFIX + key, value);
    }
}

module.exports = { initState, getLast, saveLast };
