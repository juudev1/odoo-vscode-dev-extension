'use strict';

/**
 * Constantes globales de la extensión.
 * Centralizar IDs y valores por defecto evita strings mágicos dispersos.
 */

/** Nombre visible de la extensión (canal de salida, terminal, etc.) */
const EXTENSION_NAME = 'Odoo Launch JSON';

/** Sección de configuración en settings.json */
const CONFIG_SECTION = 'odoo_launch_json';

/** Identificadores de comandos expuestos por la extensión */
const COMMANDS = {
    UPDATE_DATABASES: 'extension.actualizarOpcionesDatabase',
    UPDATE_MODULES: 'extension.actualizarListaModulos',
    UPDATE_CONF_FILES: 'extension.actualizarArchivosConfiguracion',
    UPDATE_ALL: 'extension.actualizarTodo',
    RUN_ODOO: 'extension.ejecutarOdoo',
    DEBUG_ODOO: 'odoo_launch_json.debugOdoo',
    OPEN_SHELL: 'odoo_launch_json.openShell',
    CLI: 'odoo_launch_json.cli',
    // Pickers en tiempo real para inputs de tipo "command" en launch.json
    PICK_DATABASE: 'odoo_launch_json.pickDatabase',
    PICK_CONF_FILE: 'odoo_launch_json.pickConfFile',
    PICK_MODULE: 'odoo_launch_json.pickModule'
};

/** IDs de los inputs gestionados dentro de launch.json */
const INPUT_IDS = {
    DATABASES: 'databases',
    MODULES: 'modules',
    CONF_FILE: 'confFile'
};

/** Valores por defecto de la configuración */
const DEFAULTS = {
    PSQL_PATH: 'psql',
    MANIFEST_FILE: '__manifest__.py',
    MAX_SEARCH_DEPTH: 5,
    EXCLUDED_DIRS: ['.git', 'node_modules', '__pycache__', '.vscode', 'venv', 'env', '.idea'],
    AUTO_UPDATE_INTERVAL_MINUTES: 10,
    PSQL_TIMEOUT_MS: 15000
};

module.exports = {
    EXTENSION_NAME,
    CONFIG_SECTION,
    COMMANDS,
    INPUT_IDS,
    DEFAULTS
};
