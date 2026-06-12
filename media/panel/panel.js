// UI del panel "Odoo". Se comunica con la extensión por mensajes:
//   → { type: 'ready' }                       al cargar
//   ← { type: 'data', data }                  datos en vivo + selecciones guardadas
//   → { type: 'save', key, value }            persistir una selección
//   → { type: 'run' | 'shell' | 'pickCustomDb' | 'toggleAutoShell' }
(function () {
    'use strict';

    const vscode = acquireVsCodeApi();
    const app = document.getElementById('app');

    window.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'data') {
            render(event.data.data);
        }
    });
    vscode.postMessage({ type: 'ready' });

    function save(key, value) {
        vscode.postMessage({ type: 'save', key, value });
    }

    /** Crea un elemento con clase opcional */
    function el(tag, className) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        return node;
    }

    function sectionLabel(text) {
        const label = el('label', 'section');
        label.textContent = text;
        return label;
    }

    /**
     * Combobox con búsqueda (estilo quickpick).
     * @param {Object} cfg
     * @param {Array<{value: *, label: string, detail?: string, title?: string}>} cfg.options
     * @param {*} cfg.value - Valor seleccionado inicial
     * @param {string} [cfg.placeholder]
     * @param {(value: *) => void} cfg.onSelect
     * @returns {{root: HTMLElement, setValue: (v: *) => void}}
     */
    function createCombo({ options, value, placeholder, onSelect }) {
        const root = el('div', 'combo');
        const input = el('input');
        input.type = 'text';
        input.placeholder = placeholder || 'Escriba para buscar...';
        const list = el('div', 'combo-list hidden');
        root.appendChild(input);
        root.appendChild(list);

        let current = value;
        let visibleOptions = [];
        let activeIndex = -1;

        function labelFor(v) {
            const option = options.find((o) => o.value === v);
            return option ? option.label : '';
        }

        function renderList(filter) {
            list.innerHTML = '';
            const needle = (filter || '').toLowerCase();
            visibleOptions = options.filter((o) =>
                !needle
                || o.label.toLowerCase().includes(needle)
                || (o.detail || '').toLowerCase().includes(needle)
            );

            visibleOptions.forEach((option, index) => {
                let cls = 'combo-item';
                if (option.value === current) { cls += ' selected'; }
                if (index === activeIndex) { cls += ' active'; }
                const item = el('div', cls);
                item.title = option.title || '';

                const label = el('span');
                label.textContent = option.label;
                item.appendChild(label);

                if (option.detail) {
                    const detail = el('span', 'combo-detail');
                    detail.textContent = option.detail;
                    item.appendChild(detail);
                }

                // mousedown (no click) para ganarle al blur del input
                item.addEventListener('mousedown', (ev) => {
                    ev.preventDefault();
                    choose(option);
                });
                list.appendChild(item);
            });

            if (visibleOptions.length === 0) {
                const empty = el('div', 'combo-empty');
                empty.textContent = 'Sin coincidencias';
                list.appendChild(empty);
            }
        }

        function open() {
            activeIndex = -1;
            renderList('');
            list.classList.remove('hidden');
            input.select();
        }

        function close() {
            list.classList.add('hidden');
            input.value = labelFor(current);
        }

        function choose(option) {
            current = option.value;
            close();
            input.blur();
            onSelect(option.value);
        }

        input.addEventListener('focus', open);
        input.addEventListener('input', () => {
            activeIndex = -1;
            renderList(input.value);
            list.classList.remove('hidden');
        });
        input.addEventListener('blur', close);
        input.addEventListener('keydown', (ev) => {
            if (ev.key === 'ArrowDown') {
                activeIndex = Math.min(activeIndex + 1, visibleOptions.length - 1);
                renderList(input.value);
                ev.preventDefault();
            } else if (ev.key === 'ArrowUp') {
                activeIndex = Math.max(activeIndex - 1, 0);
                renderList(input.value);
                ev.preventDefault();
            } else if (ev.key === 'Enter') {
                if (visibleOptions[activeIndex]) {
                    choose(visibleOptions[activeIndex]);
                } else if (visibleOptions.length === 1) {
                    choose(visibleOptions[0]);
                }
                ev.preventDefault();
            } else if (ev.key === 'Escape') {
                close();
                input.blur();
            }
        });

        input.value = labelFor(current);
        return {
            root,
            setValue(v) {
                current = v;
                input.value = labelFor(v);
            }
        };
    }

    /**
     * Lista de checkboxes con descripciones.
     * @param {Array<{value: string, desc?: string, checked: boolean}>} entries
     * @param {(selected: string[]) => void} onChange
     */
    function createChecklist(entries, onChange) {
        const container = el('div', 'checklist');
        const selected = new Set(entries.filter((e) => e.checked).map((e) => e.value));

        for (const entry of entries) {
            const label = el('label');
            const checkbox = el('input');
            checkbox.type = 'checkbox';
            checkbox.checked = entry.checked;
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) { selected.add(entry.value); } else { selected.delete(entry.value); }
                onChange(Array.from(selected));
            });
            label.appendChild(checkbox);
            label.appendChild(document.createTextNode(entry.value));
            if (entry.desc) {
                const desc = el('span', 'desc');
                desc.textContent = entry.desc;
                label.appendChild(desc);
            }
            container.appendChild(label);
        }
        return container;
    }

    /** Reconstruye el formulario completo a partir de los datos */
    function render(data) {
        const st = data.state;
        app.innerHTML = '';

        // ---------- Botones ----------
        const buttons = el('div', 'buttons');
        const btnRun = el('button');
        btnRun.id = 'btnRun';
        btnRun.textContent = '▶ Ejecutar';
        btnRun.title = 'Lanzar el debugger con esta configuración';
        btnRun.addEventListener('click', () => vscode.postMessage({ type: 'run' }));
        const btnShell = el('button');
        btnShell.id = 'btnShell';
        btnShell.textContent = '❯_ Shell';
        btnShell.title = 'Abrir odoo-bin shell sobre la base de datos seleccionada';
        btnShell.addEventListener('click', () => vscode.postMessage({ type: 'shell' }));
        const btnCli = el('button');
        btnCli.id = 'btnCli';
        btnCli.textContent = '⌘ CLI';
        btnCli.title = 'Ejecutar un subcomando de odoo-bin (db, i18n, module, scaffold...)';
        btnCli.addEventListener('click', () => vscode.postMessage({ type: 'cli' }));
        buttons.appendChild(btnRun);
        buttons.appendChild(btnShell);
        buttons.appendChild(btnCli);
        app.appendChild(buttons);

        // ---------- Acción ----------
        app.appendChild(sectionLabel('Acción'));
        const modulesSection = el('div'); // se define aquí para poder alternar visibilidad

        function updateModulesVisibility(action) {
            const needs = action === 'update' || action === 'install';
            modulesSection.classList.toggle('hidden', !needs);
        }

        const actionCombo = createCombo({
            options: [
                { value: 'run', label: '❖ Ejecutar Odoo' },
                { value: 'update', label: '✔ Actualizar módulo(s)' },
                { value: 'install', label: '☀ Instalar módulo(s)' },
                { value: 'updateAll', label: '❰❱ Actualizar TODOS los módulos' }
            ],
            value: st.action,
            placeholder: 'Buscar acción...',
            onSelect: (value) => {
                save('action', value);
                updateModulesVisibility(value);
            }
        });
        app.appendChild(actionCombo.root);
        save('action', st.action); // sincroniza si nunca se había elegido

        // ---------- Archivo de configuración ----------
        app.appendChild(sectionLabel('Archivo de configuración'));
        const confOptions = [{ value: null, label: '(sin archivo de configuración)' }];
        for (const conf of data.confFiles) {
            confOptions.push({ value: conf.path, label: conf.label, detail: conf.dir, title: conf.path });
        }
        let confValue = st.confFile;
        if (confValue === '__unset__') {
            confValue = data.confFiles.length > 0 ? data.confFiles[0].path : null;
        } else if (confValue && !data.confFiles.some((c) => c.path === confValue)) {
            confOptions.push({ value: confValue, label: confValue, detail: '(no encontrado)' });
        }
        const confCombo = createCombo({
            options: confOptions,
            value: confValue,
            placeholder: 'Buscar archivo .conf...',
            onSelect: (value) => save('confFile', value)
        });
        app.appendChild(confCombo.root);
        save('confFile', confValue);

        // ---------- Base de datos ----------
        app.appendChild(sectionLabel('Base de datos'));
        const DB_NONE = '__none__';
        const DB_CUSTOM = '__custom__';
        const dbOptions = [{ value: DB_NONE, label: '(sin base de datos)' }];
        for (const db of data.databases) {
            dbOptions.push({ value: db, label: db });
        }
        let dbValue = st.database;
        if (dbValue === '__unset__') {
            dbValue = data.databases.length > 0 ? data.databases[0] : null;
        } else if (dbValue && !data.databases.includes(dbValue)) {
            dbOptions.push({ value: dbValue, label: dbValue, detail: '(no listada)' });
        }
        dbOptions.push({ value: DB_CUSTOM, label: '✏️ Otra (escribir nombre)...' });
        const dbCombo = createCombo({
            options: dbOptions,
            value: dbValue === null ? DB_NONE : dbValue,
            placeholder: 'Buscar base de datos...',
            onSelect: (value) => {
                if (value === DB_CUSTOM) {
                    vscode.postMessage({ type: 'pickCustomDb' });
                    return;
                }
                save('database', value === DB_NONE ? null : value);
            }
        });
        app.appendChild(dbCombo.root);
        save('database', dbValue);

        // ---------- Módulos ----------
        modulesSection.appendChild(sectionLabel('Módulos'));
        const moduleFilter = el('input');
        moduleFilter.type = 'text';
        moduleFilter.placeholder = 'Filtrar módulos...';
        modulesSection.appendChild(moduleFilter);

        const storedModules = st.modules.filter((m) => data.modules.includes(m));
        const modulesList = createChecklist(
            data.modules.map((name) => ({ value: name, checked: storedModules.includes(name) })),
            (selected) => save('modules', selected)
        );
        modulesList.classList.add('spacer');
        modulesSection.appendChild(modulesList);
        app.appendChild(modulesSection);
        updateModulesVisibility(st.action);

        moduleFilter.addEventListener('input', () => {
            const needle = moduleFilter.value.toLowerCase();
            for (const label of modulesList.querySelectorAll('label')) {
                label.classList.toggle('hidden', !label.textContent.toLowerCase().includes(needle));
            }
        });

        // ---------- Modo desarrollo ----------
        app.appendChild(sectionLabel('Modo desarrollo (--dev)'));
        const devSelected = new Set(st.devMode ? st.devMode.split(',') : []);
        app.appendChild(createChecklist(
            [
                { value: 'all', desc: 'todas' },
                { value: 'reload', desc: 'recargar al cambiar .py' },
                { value: 'qweb', desc: 'depurar QWeb' },
                { value: 'xml', desc: 'vistas desde XML' },
                { value: 'werkzeug', desc: 'traceback en frontend' }
            ].map((o) => ({ ...o, checked: devSelected.has(o.value) })),
            (selected) => {
                let value = null;
                if (selected.includes('all')) {
                    value = 'all';
                } else if (selected.length > 0) {
                    value = selected.join(',');
                }
                save('devMode', value);
            }
        ));

        // ---------- Opciones avanzadas ----------
        app.appendChild(sectionLabel('Opciones avanzadas'));
        const advCustom = el('input');
        advCustom.type = 'text';
        advCustom.className = 'spacer';
        advCustom.placeholder = 'Argumentos libres: --test-tags /mi_modulo';
        advCustom.value = st.advancedCustom;

        let advFlags = st.advancedFlags.filter((f) => f !== data.customLabel);
        function saveAdvanced() {
            const flags = [...advFlags];
            if (advCustom.value.trim() !== '') {
                flags.push(data.customLabel);
            }
            save('advancedFlags', flags);
            save('advancedCustom', advCustom.value);
        }
        app.appendChild(createChecklist(
            [
                { value: '--test-enable', desc: 'tests al instalar/actualizar' },
                { value: '--log-sql', desc: 'log de SQL' },
                { value: '--log-web', desc: 'log de HTTP' },
                { value: '--log-level=debug', desc: 'nivel debug' },
                { value: '--stop-after-init', desc: 'detener tras inicializar' },
                { value: '--no-http', desc: 'sin servidor HTTP' },
                { value: '--i18n-overwrite', desc: 'sobrescribir traducciones' },
                { value: '--with-demo', desc: 'datos de demostración' },
                { value: '--skip-auto-install', desc: 'sin auto-instalar' }
            ].map((o) => ({ ...o, checked: advFlags.includes(o.value) })),
            (selected) => {
                advFlags = selected;
                saveAdvanced();
            }
        ));
        app.appendChild(advCustom);
        advCustom.addEventListener('input', saveAdvanced);

        // ---------- Shell automática y extras ----------
        app.appendChild(el('hr'));
        const shellRow = el('label', 'chkrow');
        const shellCheckbox = el('input');
        shellCheckbox.type = 'checkbox';
        shellCheckbox.checked = data.settings.openShell;
        shellCheckbox.addEventListener('change', () => {
            vscode.postMessage({ type: 'toggleAutoShell', value: shellCheckbox.checked });
        });
        shellRow.appendChild(shellCheckbox);
        shellRow.appendChild(document.createTextNode('Abrir shell automáticamente al ejecutar'));
        app.appendChild(shellRow);

        if (data.settings.extraArgs.length > 0) {
            const info = el('div', 'muted');
            info.textContent = 'Argumentos fijos (settings): ' + data.settings.extraArgs.join(' ');
            app.appendChild(info);
        }
    }
})();
