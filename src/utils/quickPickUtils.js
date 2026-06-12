'use strict';

const vscode = require('vscode');

/**
 * Utilidades para QuickPicks.
 */

/**
 * Mueve un valor al inicio de una lista de opciones (si está presente).
 * Útil para ofrecer primero la última opción usada.
 * @param {string[]} options
 * @param {string|null|undefined} value
 * @returns {string[]}
 */
function putFirst(options, value) {
    if (!value) {
        return options;
    }
    const index = options.indexOf(value);
    if (index <= 0) {
        return options;
    }
    return [value, ...options.slice(0, index), ...options.slice(index + 1)];
}

/**
 * QuickPick de selección múltiple que no se cancela por accidente:
 * si el usuario presiona Enter sin marcar ninguna casilla, se toma el
 * elemento resaltado como selección (en lugar de devolver una lista vacía).
 * @param {vscode.QuickPickItem[]} items - Items; usar `picked: true` para preseleccionar
 * @param {string} placeHolder
 * @returns {Promise<vscode.QuickPickItem[]|undefined>} Selección, o undefined si se canceló con ESC
 */
function showMultiPick(items, placeHolder) {
    return new Promise((resolve) => {
        const quickPick = vscode.window.createQuickPick();
        quickPick.items = items;
        quickPick.canSelectMany = true;
        quickPick.placeholder = placeHolder;
        quickPick.selectedItems = items.filter((item) => item.picked);

        let accepted = false;
        quickPick.onDidAccept(() => {
            accepted = true;
            const selection = quickPick.selectedItems.length > 0
                ? [...quickPick.selectedItems]
                : [...quickPick.activeItems];
            quickPick.hide();
            resolve(selection);
        });
        quickPick.onDidHide(() => {
            quickPick.dispose();
            if (!accepted) {
                resolve(undefined);
            }
        });
        quickPick.show();
    });
}

module.exports = { putFirst, showMultiPick };
