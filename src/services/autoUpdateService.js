'use strict';

const logger = require('../core/logger');
const { getSettings } = require('../core/config');

/**
 * Servicio de actualización automática periódica.
 * Ejecuta una tarea en segundo plano según el intervalo configurado
 * y se reconfigura solo cuando cambian los settings.
 */
class AutoUpdateService {
    /**
     * @param {() => Promise<void>} task - Tarea a ejecutar periódicamente
     */
    constructor(task) {
        this._task = task;
        this._timer = null;
        this._running = false;
    }

    /**
     * (Re)configura el temporizador según la configuración actual.
     * Llamar al activar la extensión y cada vez que cambien los settings.
     */
    refresh() {
        this.stop();

        const { autoUpdate } = getSettings();
        if (!autoUpdate.enabled) {
            logger.info('Actualización automática deshabilitada.');
            return;
        }

        const intervalMs = autoUpdate.intervalMinutes * 60 * 1000;
        this._timer = setInterval(() => this._runTask(), intervalMs);
        logger.info(`Actualización automática habilitada: cada ${autoUpdate.intervalMinutes} minuto(s).`);
    }

    /** Ejecuta la tarea evitando solapamientos si una ejecución tarda más que el intervalo */
    async _runTask() {
        if (this._running) {
            logger.warn('Actualización automática omitida: la anterior sigue en curso.');
            return;
        }
        this._running = true;
        try {
            await this._task();
        } catch (error) {
            logger.error('Error en la actualización automática', error);
        } finally {
            this._running = false;
        }
    }

    /** Detiene el temporizador */
    stop() {
        if (this._timer) {
            clearInterval(this._timer);
            this._timer = null;
        }
    }

    /** Permite registrar el servicio en context.subscriptions */
    dispose() {
        this.stop();
    }
}

module.exports = { AutoUpdateService };
