'use strict';

const vscode = require('vscode');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const { putFirst, showMultiPick } = require('../utils/quickPickUtils');
const { getLast, saveLast } = require('../core/state');

/**
 * Pickers en tiempo real para inputs de tipo "command" en launch.json.
 *
 * A diferencia de los inputs pickString (listas estáticas que hay que
 * pre-actualizar), estos comandos se ejecutan al lanzar el debugger,
 * consultan el estado real en ese momento y devuelven el valor elegido.
 *
 * Si el usuario cancela, devuelven undefined y VS Code aborta el lanzamiento.
 *
 * Uso en launch.json:
 *   "inputs": [
 *     { "id": "database", "type": "command", "command": "odoo_launch_json.pickDatabase" }
 *   ]
 */

/**
 * Muestra las bases de datos actuales de PostgreSQL y devuelve la elegida.
 * Incluye una opción para escribir un nombre manualmente (p. ej. una BD nueva).
 * @returns {Promise<string|undefined>}
 */
async function pickDatabase() {
    const MANUAL = '✏️ Otra (escribir nombre)...';

    const databases = await databaseService.listDatabases();
    const options = putFirst(
        databases.length > 0 ? [...databases, MANUAL] : [MANUAL],
        getLast('database')
    );

    const selected = await vscode.window.showQuickPick(options, {
        placeHolder: databases.length > 0
            ? 'Seleccione la base de datos'
            : 'No se encontraron bases de datos. Puede escribir un nombre.'
    });

    if (selected === MANUAL) {
        const name = await vscode.window.showInputBox({
            prompt: 'Nombre de la base de datos',
            placeHolder: 'mi_bd',
            validateInput: databaseService.validateDatabaseName
        });
        if (name) {
            saveLast('database', name);
        }
        return name;
    }
    if (selected) {
        saveLast('database', selected);
    }
    return selected;
}

/**
 * Muestra los archivos .conf de Odoo encontrados ahora mismo y devuelve el elegido.
 * @returns {Promise<string|undefined>}
 */
async function pickConfFile() {
    const confFiles = confFileService.findOdooConfFiles();
    if (confFiles.length === 0) {
        vscode.window.showWarningMessage('No se encontraron archivos de configuración de Odoo (.conf).');
        return undefined;
    }

    const selected = await vscode.window.showQuickPick(putFirst(confFiles, getLast('confFile')), {
        placeHolder: 'Seleccione el archivo de configuración'
    });
    if (selected) {
        saveLast('confFile', selected);
    }
    return selected;
}

/**
 * Muestra los módulos de Odoo descubiertos ahora mismo.
 * Permite selección múltiple: devuelve los nombres separados por coma,
 * el formato que aceptan los flags -u / -i de odoo-bin.
 * @returns {Promise<string|undefined>}
 */
async function pickModule() {
    const modules = moduleService.discoverModules();
    if (modules.length === 0) {
        vscode.window.showWarningMessage('No se encontraron módulos con archivo manifiesto.');
        return undefined;
    }

    // Los últimos módulos usados se ofrecen primero y preseleccionados;
    // Enter sin marcar casillas toma el elemento resaltado
    const lastModules = getLast('modules', []);
    const ordered = [...modules].sort(
        (a, b) => Number(lastModules.includes(b)) - Number(lastModules.includes(a))
    );
    const items = ordered.map((name) => ({
        label: name,
        picked: lastModules.includes(name)
    }));

    const selected = await showMultiPick(
        items,
        'Seleccione el/los módulo(s) — odoo-bin acepta varios separados por coma'
    );

    if (!selected || selected.length === 0) {
        return undefined;
    }

    const names = selected.map((item) => item.label);
    saveLast('modules', names);
    return names.join(',');
}

module.exports = { pickDatabase, pickConfFile, pickModule };
