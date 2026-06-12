'use strict';

const vscode = require('vscode');
const path = require('path');
const crypto = require('crypto');
const { getLast, saveLast } = require('../core/state');
const { getSettings, onConfigChange } = require('../core/config');
const { CONFIG_SECTION } = require('../core/constants');
const databaseService = require('../services/databaseService');
const confFileService = require('../services/confFileService');
const moduleService = require('../services/moduleService');
const wizard = require('../debug/odooDebugProvider');
const { runOdooCliCommand } = require('../commands/odooCli');

/**
 * Panel lateral "Odoo": formulario webview para configurar y lanzar la
 * depuración. La UI vive en media/panel/ (panel.js + panel.css); este
 * provider solo genera el esqueleto HTML y maneja los mensajes.
 *
 * Las selecciones se guardan en la misma memoria que usa el asistente,
 * así que ambos quedan sincronizados.
 */

const VIEW_ID = 'odooLaunchPanel';

const PANEL_COMMANDS = {
    RUN: 'odoo_launch_json.panel.run',
    REFRESH: 'odoo_launch_json.panel.refresh'
};

/**
 * Recolecta los datos para el formulario (listas en vivo + selecciones guardadas).
 */
async function collectData() {
    const databases = await databaseService.listDatabases();
    const confFiles = confFileService.findOdooConfFiles();
    const modules = moduleService.discoverModules();
    const settings = getSettings();

    return {
        databases,
        confFiles: confFiles.map((fullPath) => ({
            path: fullPath,
            label: path.basename(fullPath),
            dir: path.dirname(fullPath)
        })),
        modules,
        customLabel: wizard.CUSTOM_ARGS_LABEL,
        state: {
            action: getLast('action') || wizard.ACTIONS.RUN,
            // undefined no sobrevive a JSON: usar marcador explícito
            confFile: getLast('confFile') === undefined ? '__unset__' : getLast('confFile'),
            database: getLast('database') === undefined ? '__unset__' : getLast('database'),
            modules: getLast('modules', []),
            devMode: getLast('devMode') || '',
            advancedFlags: getLast('advancedFlags', []),
            advancedCustom: getLast('advancedCustom', '')
        },
        settings: {
            openShell: settings.openShell,
            extraArgs: settings.extraArgs
        }
    };
}

/**
 * Provider del webview del panel.
 */
class OdooPanelViewProvider {
    /** @param {vscode.Uri} extensionUri */
    constructor(extensionUri) {
        this._extensionUri = extensionUri;
        /** @type {vscode.WebviewView|null} */
        this._view = null;
    }

    /** @param {vscode.WebviewView} webviewView */
    resolveWebviewView(webviewView) {
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this._extensionUri, 'media')]
        };
        webviewView.webview.html = this._buildHtml(webviewView.webview);
        webviewView.webview.onDidReceiveMessage((message) => this._onMessage(message));
    }

    /** Esqueleto HTML: la UI real está en media/panel/panel.js y panel.css */
    _buildHtml(webview) {
        const nonce = crypto.randomBytes(16).toString('hex');
        const cssUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, 'media', 'panel', 'panel.css')
        );
        const jsUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, 'media', 'panel', 'panel.js')
        );

        return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${cssUri}">
</head>
<body>
    <div id="app" class="muted">Cargando bases de datos, archivos y módulos...</div>
    <script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
    }

    /** Recolecta datos en vivo y los envía al webview */
    async refresh() {
        if (!this._view) {
            return;
        }
        const data = await collectData();
        this._view.webview.postMessage({ type: 'data', data });
    }

    /** @param {{type: string, key?: string, value?: unknown}} message */
    async _onMessage(message) {
        switch (message.type) {
            case 'ready':
                await this.refresh();
                break;
            case 'save':
                saveLast(message.key, message.value);
                break;
            case 'run':
                await wizard.debugOdooFromState();
                break;
            case 'shell':
                await wizard.openShellInteractive();
                break;
            case 'cli':
                await runOdooCliCommand();
                break;
            case 'toggleAutoShell': {
                const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
                await config.update('abrirShell', Boolean(message.value), vscode.ConfigurationTarget.Workspace);
                break;
            }
            case 'pickCustomDb': {
                const name = await vscode.window.showInputBox({
                    prompt: 'Nombre de la base de datos',
                    placeHolder: 'mi_bd',
                    validateInput: databaseService.validateDatabaseName
                });
                if (name) {
                    saveLast('database', name);
                }
                await this.refresh();
                break;
            }
        }
    }
}

/**
 * Registra el panel y sus comandos.
 * @param {vscode.ExtensionContext} context
 */
function registerPanel(context) {
    const provider = new OdooPanelViewProvider(context.extensionUri);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(VIEW_ID, provider, {
            webviewOptions: { retainContextWhenHidden: true }
        }),
        vscode.commands.registerCommand(PANEL_COMMANDS.RUN, () => wizard.debugOdooFromState()),
        vscode.commands.registerCommand(PANEL_COMMANDS.REFRESH, () => provider.refresh()),
        // Tras una sesión lanzada con el asistente, reflejar sus selecciones
        vscode.debug.onDidStartDebugSession(() => provider.refresh()),
        onConfigChange(() => provider.refresh())
    );
}

module.exports = { registerPanel, VIEW_ID };
