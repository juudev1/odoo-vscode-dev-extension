'use strict';

const vscode = require('vscode');
const { EXTENSION_NAME } = require('./constants');

/**
 * Logger centralizado sobre un OutputChannel de VS Code.
 * Permite diagnosticar la extensión sin depender de la consola de desarrollo.
 */
class Logger {
    constructor(channelName) {
        this._channel = vscode.window.createOutputChannel(channelName);
    }

    /**
     * @param {'INFO'|'WARN'|'ERROR'} level
     * @param {string} message
     * @param {unknown} [detail]
     */
    _write(level, message, detail) {
        const timestamp = new Date().toISOString();
        this._channel.appendLine(`[${timestamp}] [${level}] ${message}`);
        if (detail !== undefined) {
            const texto = detail instanceof Error
                ? (detail.stack || detail.message)
                : typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2);
            this._channel.appendLine(texto);
        }
    }

    /** @param {string} message @param {unknown} [detail] */
    info(message, detail) {
        this._write('INFO', message, detail);
    }

    /** @param {string} message @param {unknown} [detail] */
    warn(message, detail) {
        this._write('WARN', message, detail);
    }

    /** @param {string} message @param {unknown} [detail] */
    error(message, detail) {
        this._write('ERROR', message, detail);
    }

    /** Muestra el canal de salida al usuario */
    show() {
        this._channel.show(true);
    }

    dispose() {
        this._channel.dispose();
    }
}

// Singleton: toda la extensión comparte el mismo canal de salida
module.exports = new Logger(EXTENSION_NAME);
