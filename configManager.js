const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

class ConfigManager {
    constructor() {
        this.extensionPath = '.minitasks';
        this.configFileName = '_config.json';
        this.defaultConfig = {
            defaultCategory: 'Backlog',
            categoryOrder: [],
            categoryColors: {}
        };
    }

    getWorkspaceRoot() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            return null;
        }
        return workspaceFolders[0].uri.fsPath;
    }

    getConfigPath() {
        const root = this.getWorkspaceRoot();
        if (!root) return null;
        return path.join(root, this.extensionPath, this.configFileName);
    }

    load() {
        const configPath = this.getConfigPath();
        if (!configPath || !fs.existsSync(configPath)) {
            return { ...this.defaultConfig };
        }

        try {
            const content = fs.readFileSync(configPath, 'utf8');
            return { ...this.defaultConfig, ...JSON.parse(content) };
        } catch (e) {
            return { ...this.defaultConfig };
        }
    }

    save(config) {
        const configPath = this.getConfigPath();
        if (!configPath) return false;

        const dir = path.dirname(configPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        try {
            fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
            return true;
        } catch (e) {
            vscode.window.showErrorMessage(`Failed to save config: ${e.message}`);
            return false;
        }
    }

    getDefaultCategory() {
        return this.load().defaultCategory;
    }

    setDefaultCategory(category) {
        const config = this.load();
        config.defaultCategory = category;
        return this.save(config);
    }

    getCategoryOrder() {
        return this.load().categoryOrder;
    }

    setCategoryOrder(order) {
        const config = this.load();
        config.categoryOrder = order;
        return this.save(config);
    }

    getCategoryColor(category) {
        const config = this.load();
        return config.categoryColors[category] || null;
    }

    setCategoryColor(category, color) {
        const config = this.load();
        config.categoryColors[category] = color;
        return this.save(config);
    }

    getCategoryColors() {
        return this.load().categoryColors;
    }
}

module.exports = new ConfigManager();
