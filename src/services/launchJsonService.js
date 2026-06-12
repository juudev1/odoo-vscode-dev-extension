'use strict';

const fs = require('fs');
const path = require('path');
const jsonc = require('../utils/jsonc');
const logger = require('../core/logger');
const { getPrimaryWorkspacePath } = require('../utils/workspaceUtils');

/**
 * Servicio responsable de leer y modificar el archivo .vscode/launch.json.
 * Es el único módulo con permiso para escribir en ese archivo.
 */

/** Esqueleto usado cuando el archivo aún no existe */
const LAUNCH_JSON_SKELETON = { version: '0.2.0', configurations: [] };

/**
 * Ruta absoluta del launch.json del workspace actual.
 * @returns {string|null} null si no hay workspace abierto
 */
function getLaunchJsonPath() {
    const workspacePath = getPrimaryWorkspacePath();
    if (!workspacePath) {
        return null;
    }
    return path.join(workspacePath, '.vscode', 'launch.json');
}

/**
 * Indica si el launch.json existe en el workspace actual.
 * @returns {boolean}
 */
function exists() {
    const launchPath = getLaunchJsonPath();
    return launchPath !== null && fs.existsSync(launchPath);
}

/**
 * Lee el launch.json. Si no existe devuelve un esqueleto válido.
 * @returns {Object}
 * @throws {Error} Si no hay workspace abierto o el JSON es inválido
 */
function read() {
    const launchPath = getLaunchJsonPath();
    if (!launchPath) {
        throw new Error('No hay carpeta de trabajo abierta.');
    }
    if (!fs.existsSync(launchPath)) {
        return JSON.parse(JSON.stringify(LAUNCH_JSON_SKELETON));
    }
    return jsonc.parse(fs.readFileSync(launchPath, 'utf8'));
}

/**
 * Escribe el launch.json asegurando que exista la carpeta .vscode.
 * @param {Object} launchJson
 * @throws {Error} Si no hay workspace abierto
 */
function write(launchJson) {
    const launchPath = getLaunchJsonPath();
    if (!launchPath) {
        throw new Error('No hay carpeta de trabajo abierta.');
    }
    fs.mkdirSync(path.dirname(launchPath), { recursive: true });
    fs.writeFileSync(launchPath, JSON.stringify(launchJson, null, 4), 'utf8');
    logger.info(`launch.json actualizado: ${launchPath}`);
}

/**
 * Crea o actualiza un input de tipo pickString en launch.json.
 * Conserva el valor `default` previo si sigue siendo una opción válida.
 * @param {Object} params
 * @param {string} params.id - ID del input (p. ej. "databases")
 * @param {string} params.description - Descripción mostrada al usuario
 * @param {string[]} params.options - Opciones disponibles
 */
function upsertPickStringInput({ id, description, options }) {
    const launchJson = read();

    if (!Array.isArray(launchJson.inputs)) {
        launchJson.inputs = [];
    }

    const existingIndex = launchJson.inputs.findIndex((input) => input && input.id === id);
    const previous = existingIndex !== -1 ? launchJson.inputs[existingIndex] : null;

    const input = {
        id,
        type: 'pickString',
        description,
        options
    };

    // Conservar el default anterior solo si sigue existiendo entre las opciones
    if (previous && previous.default && options.includes(previous.default)) {
        input.default = previous.default;
    }

    if (existingIndex !== -1) {
        launchJson.inputs[existingIndex] = input;
    } else {
        launchJson.inputs.push(input);
    }

    write(launchJson);
}

module.exports = { getLaunchJsonPath, exists, read, write, upsertPickStringInput };
