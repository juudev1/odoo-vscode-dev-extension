'use strict';

const { exec } = require('child_process');
const logger = require('../core/logger');
const { getSettings } = require('../core/config');
const { DEFAULTS } = require('../core/constants');

/**
 * Servicio de acceso a PostgreSQL mediante el cliente psql.
 * Soporta múltiples servidores/clusters: los definidos en la configuración
 * (`odoo_launch_json.servidores`) o los detectados con pg_lsclusters.
 */

/**
 * @typedef {Object} PgServer
 * @property {string} [host] - Host del servidor (omitir para usar el default)
 * @property {number} [port] - Puerto del servidor (omitir para usar el default)
 * @property {string} [user] - Usuario de conexión (omitir para usar el default)
 */

/**
 * Ejecuta un comando y devuelve su stdout, o null si falla.
 * @param {string} command
 * @returns {Promise<string|null>}
 */
function execCommand(command) {
    return new Promise((resolve) => {
        exec(command, { timeout: DEFAULTS.PSQL_TIMEOUT_MS }, (error, stdout) => {
            if (error) {
                logger.warn(`Comando falló: ${command}`, error.message);
                return resolve(null);
            }
            resolve(stdout);
        });
    });
}

/**
 * Detecta clusters de PostgreSQL con pg_lsclusters (Debian/Ubuntu).
 * Solo se incluyen los clusters con estado "online".
 * @returns {Promise<PgServer[]>} Lista de servidores detectados, o [] si no está disponible
 */
async function detectClusters() {
    const stdout = await execCommand('pg_lsclusters --no-header');
    if (stdout === null) {
        return [];
    }

    // Formato: Ver Cluster Port Status Owner "Data directory" "Log file"
    const servers = [];
    for (const line of stdout.split('\n')) {
        const columns = line.trim().split(/\s+/);
        if (columns.length < 4) {
            continue;
        }
        const port = Number(columns[2]);
        const status = columns[3];
        if (Number.isInteger(port) && status.includes('online')) {
            servers.push({ port });
        }
    }

    logger.info(`Clusters detectados con pg_lsclusters: ${servers.map((s) => s.port).join(', ') || 'ninguno'}`);
    return servers;
}

/**
 * Determina los servidores a consultar, por prioridad:
 * 1. Los configurados en `odoo_launch_json.servidores`.
 * 2. Los detectados con pg_lsclusters (si la autodetección está habilitada).
 * 3. La conexión por defecto de psql (variables de entorno PG* o localhost:5432).
 * @returns {Promise<PgServer[]>}
 */
async function getServers() {
    const { servers, autoDetectClusters } = getSettings();

    if (servers.length > 0) {
        return servers;
    }

    if (autoDetectClusters) {
        const detected = await detectClusters();
        if (detected.length > 0) {
            return detected;
        }
    }

    // Conexión por defecto (sin -h/-p/-U explícitos)
    return [{}];
}

/**
 * Construye el comando psql para listar bases de datos de un servidor.
 * Usa -w para fallar en lugar de colgarse si pide contraseña
 * (configure .pgpass o autenticación trust/peer si es necesario).
 * @param {PgServer} server
 * @returns {string}
 */
function buildListCommand(server) {
    const { psqlPath } = getSettings();
    let command = `"${psqlPath}" -w -l -t -A -F "|"`;
    if (server.host) {
        command += ` -h "${server.host}"`;
    }
    if (server.port) {
        command += ` -p ${Number(server.port)}`;
    }
    if (server.user) {
        command += ` -U "${server.user}"`;
    }
    return command;
}

/**
 * Etiqueta legible de un servidor para los logs.
 * @param {PgServer} server
 * @returns {string}
 */
function serverLabel(server) {
    const host = server.host || 'localhost';
    const port = server.port || 5432;
    return `${host}:${port}`;
}

/**
 * Lista las bases de datos de un servidor concreto.
 * @param {PgServer} server
 * @returns {Promise<string[]>}
 */
async function listDatabasesForServer(server) {
    const stdout = await execCommand(buildListCommand(server));
    if (stdout === null) {
        logger.warn(`No se pudo consultar el servidor ${serverLabel(server)}`);
        return [];
    }

    // Primera columna de cada línea = nombre de la base de datos
    const databases = stdout.split('\n')
        .map((line) => line.split('|')[0].trim())
        .filter((name) => name !== '' && !name.startsWith('template'));

    logger.info(`Servidor ${serverLabel(server)}: ${databases.length} base(s) de datos`);
    return databases;
}

/**
 * Obtiene la lista combinada de bases de datos de todos los servidores.
 * Los nombres duplicados entre servidores se unifican.
 * @returns {Promise<string[]>} Nombres únicos, ordenados alfabéticamente
 */
async function listDatabases() {
    const servers = await getServers();
    const results = await Promise.all(servers.map(listDatabasesForServer));

    const databases = [...new Set(results.flat())].sort((a, b) => a.localeCompare(b));
    logger.info(`Bases de datos encontradas en total: ${databases.length} (${servers.length} servidor(es))`);
    return databases;
}

/**
 * Valida un nombre de base de datos (evita inyección en comandos de shell).
 * @param {string} name
 * @returns {string|null} Mensaje de error o null si es válido
 */
function validateDatabaseName(name) {
    if (!name || name.trim() === '') {
        return 'El nombre no puede estar vacío';
    }
    if (!/^[A-Za-z_][A-Za-z0-9_$-]*$/.test(name)) {
        return 'Nombre inválido: use solo letras, números, guiones y guiones bajos (sin espacios)';
    }
    return null;
}

module.exports = { listDatabases, validateDatabaseName };
