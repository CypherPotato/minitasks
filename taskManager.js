const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const configManager = require('./configManager');

class TaskManager {
    constructor() {
        this.categories = ['Backlog', 'In progress', 'Review', 'Done'];
        this.extensionPath = '.minitasks';
        this.archivePath = '_archive';
    }

    getWorkspaceRoot() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            return null;
        }
        return workspaceFolders[0].uri.fsPath;
    }

    async initialize() {
        const root = this.getWorkspaceRoot();
        if (!root) {
            vscode.window.showErrorMessage('No workspace open to initialize Minitasks.');
            return;
        }

        const minitasksPath = path.join(root, this.extensionPath);

        if (!fs.existsSync(minitasksPath)) {
            fs.mkdirSync(minitasksPath);
        }

        this.categories.forEach(category => {
            const categoryPath = path.join(minitasksPath, category);
            if (!fs.existsSync(categoryPath)) {
                fs.mkdirSync(categoryPath);
            }
        });

        const archivePath = path.join(minitasksPath, this.archivePath);
        if (!fs.existsSync(archivePath)) {
            fs.mkdirSync(archivePath);
        }

        // Copy SKILL.md to user workspace
        try {
            const skillSourcePath = path.join(__dirname, 'SKILL.md');
            const skillDestDir = path.join(root, '.minitasks');
            const skillDestPath = path.join(skillDestDir, 'SKILL.md');

            if (fs.existsSync(skillSourcePath)) {
                if (!fs.existsSync(skillDestDir)) {
                    fs.mkdirSync(skillDestDir, { recursive: true });
                }

                if (!fs.existsSync(skillDestPath)) {
                    fs.copyFileSync(skillSourcePath, skillDestPath);
                }
            }
        } catch (error) {
            console.error('Failed to copy SKILL.md:', error);
        }

        vscode.window.showInformationMessage('Minitasks initialized successfully!');
    }

    isInitialized() {
        const root = this.getWorkspaceRoot();
        if (!root) return false;
        return fs.existsSync(path.join(root, this.extensionPath));
    }

    getGitAuthor() {
        try {
            return cp.execSync('git config user.name').toString().trim() || 'Unknown';
        } catch (e) {
            return 'Unknown';
        }
    }

    normalizeName(name) {
        return name.toLowerCase().replace(/[^a-z0-9-_]/g, '');
    }

    getCategories() {
        const root = this.getWorkspaceRoot();
        if (!root) return this.categories;

        const minitasksPath = path.join(root, this.extensionPath);
        if (!fs.existsSync(minitasksPath)) return this.categories;

        const dirs = fs.readdirSync(minitasksPath, { withFileTypes: true })
            .filter(d => d.isDirectory() && !d.name.startsWith('_'))
            .map(d => d.name);

        if (dirs.length === 0) return this.categories;

        const order = configManager.getCategoryOrder();
        if (order.length > 0) {
            const ordered = [];
            for (const cat of order) {
                if (dirs.includes(cat)) ordered.push(cat);
            }
            for (const cat of dirs) {
                if (!ordered.includes(cat)) ordered.push(cat);
            }
            return ordered;
        }

        return dirs;
    }

    getDefaultCategory() {
        return configManager.getDefaultCategory();
    }

    async createTask(title, category = 'Backlog') {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const date = new Date();
        const dateStr = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
        const normalizedTitle = this.normalizeName(title);
        const folderName = `${dateStr}-${normalizedTitle}`;

        const taskPath = path.join(root, this.extensionPath, category, folderName);

        if (fs.existsSync(taskPath)) {
            vscode.window.showErrorMessage('Task already exists!');
            return;
        }

        fs.mkdirSync(taskPath, { recursive: true });

        const author = this.getGitAuthor();
        const createdAt = date.toLocaleString('pt-BR');

        const content = `------
title: ${title}
created-at: ${createdAt}
author: ${author}
------

# ${title}

Write your task details here...
`;

        fs.writeFileSync(path.join(taskPath, 'task.md'), content);

        const doc = await vscode.workspace.openTextDocument(path.join(taskPath, 'task.md'));
        await vscode.window.showTextDocument(doc);
    }

    async moveTask(taskFolderName, currentCategory, newCategory) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const oldPath = path.join(root, this.extensionPath, currentCategory, taskFolderName);
        const newCategoryPath = path.join(root, this.extensionPath, newCategory);
        const newPath = path.join(newCategoryPath, taskFolderName);

        if (!fs.existsSync(oldPath)) {
            vscode.window.showErrorMessage('Task not found!');
            return;
        }

        if (!fs.existsSync(newCategoryPath)) {
            fs.mkdirSync(newCategoryPath, { recursive: true });
        }

        if (fs.existsSync(newPath)) {
            vscode.window.showErrorMessage('Task already exists in target category!');
            return;
        }

        try {
            fs.renameSync(oldPath, newPath);
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to move task: ${error.message}`);
        }
    }

    async createCategory(name) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const categoryPath = path.join(root, this.extensionPath, name);
        if (fs.existsSync(categoryPath)) {
            vscode.window.showErrorMessage('Category already exists!');
            return;
        }

        fs.mkdirSync(categoryPath, { recursive: true });
    }

    async renameCategory(oldName, newName) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const oldPath = path.join(root, this.extensionPath, oldName);
        const newPath = path.join(root, this.extensionPath, newName);

        if (!fs.existsSync(oldPath)) {
            vscode.window.showErrorMessage('Category not found!');
            return;
        }

        if (fs.existsSync(newPath)) {
            vscode.window.showErrorMessage('A category with that name already exists!');
            return;
        }

        try {
            fs.renameSync(oldPath, newPath);
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to rename category: ${error.message}`);
        }
    }

    async deleteCategory(name) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const categoryPath = path.join(root, this.extensionPath, name);
        if (!fs.existsSync(categoryPath)) {
            vscode.window.showErrorMessage('Category not found!');
            return;
        }

        const items = fs.readdirSync(categoryPath);
        if (items.length > 0) {
            vscode.window.showErrorMessage('Cannot delete a category that contains tasks. Move or delete them first.');
            return;
        }

        try {
            fs.rmdirSync(categoryPath);
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to delete category: ${error.message}`);
        }
    }

    async cloneTask(taskFolderName, category) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const sourcePath = path.join(root, this.extensionPath, category, taskFolderName);
        if (!fs.existsSync(sourcePath)) {
            vscode.window.showErrorMessage('Task not found!');
            return;
        }

        let cloneName = `${taskFolderName}-copy`;
        let counter = 1;
        while (fs.existsSync(path.join(root, this.extensionPath, category, cloneName))) {
            cloneName = `${taskFolderName}-copy-${counter}`;
            counter++;
        }

        const destPath = path.join(root, this.extensionPath, category, cloneName);
        this.copyDirSync(sourcePath, destPath);

        const newTaskMdPath = path.join(destPath, 'task.md');
        if (fs.existsSync(newTaskMdPath)) {
            let content = fs.readFileSync(newTaskMdPath, 'utf8');
            const titleMatch = content.match(/^title:\s*(.+)$/m);
            if (titleMatch) {
                const newTitle = `${titleMatch[1]} - Copy`;
                content = content.replace(/^title:\s*.+$/m, `title: ${newTitle}`);

                // Also update the H1 header if it matches the title
                const headerMatch = content.match(/^#\s*(.+)$/m);
                if (headerMatch && headerMatch[1] === titleMatch[1]) {
                    content = content.replace(/^#\s*.+$/m, `# ${newTitle}`);
                }

                fs.writeFileSync(newTaskMdPath, content);
            }
        }
    }

    copyDirSync(src, dest) {
        fs.mkdirSync(dest, { recursive: true });
        const entries = fs.readdirSync(src, { withFileTypes: true });
        for (const entry of entries) {
            const srcPath = path.join(src, entry.name);
            const destPath = path.join(dest, entry.name);
            if (entry.isDirectory()) {
                this.copyDirSync(srcPath, destPath);
            } else {
                fs.copyFileSync(srcPath, destPath);
            }
        }
    }

    async deleteTask(taskFolderName, category) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const taskPath = path.join(root, this.extensionPath, category, taskFolderName);
        if (!fs.existsSync(taskPath)) {
            vscode.window.showErrorMessage('Task not found!');
            return;
        }

        try {
            fs.rmSync(taskPath, { recursive: true, force: true });
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to delete task: ${error.message}`);
        }
    }

    async archiveTask(taskFolderName, category) {
        const root = this.getWorkspaceRoot();
        if (!root) return;

        const sourcePath = path.join(root, this.extensionPath, category, taskFolderName);
        const archivePath = path.join(root, this.extensionPath, this.archivePath);
        const destPath = path.join(archivePath, taskFolderName);

        if (!fs.existsSync(sourcePath)) {
            vscode.window.showErrorMessage('Task not found!');
            return;
        }

        if (!fs.existsSync(archivePath)) {
            fs.mkdirSync(archivePath, { recursive: true });
        }

        const taskMdPath = path.join(sourcePath, 'task.md');
        if (fs.existsSync(taskMdPath)) {
            let content = fs.readFileSync(taskMdPath, 'utf8');
            if (!content.includes('original-category:')) {
                content = content.replace('------\n', `------\noriginal-category: ${category}\n`);
                fs.writeFileSync(taskMdPath, content);
            }
        }

        try {
            fs.renameSync(sourcePath, destPath);
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to archive task: ${error.message}`);
        }
    }

    async restoreTask(taskFolderName) {
        const root = this.getWorkspaceRoot();
        if (!root) return null;

        const archivePath = path.join(root, this.extensionPath, this.archivePath, taskFolderName);
        if (!fs.existsSync(archivePath)) {
            vscode.window.showErrorMessage('Archived task not found!');
            return null;
        }

        const taskMdPath = path.join(archivePath, 'task.md');
        let originalCategory = 'Backlog';

        if (fs.existsSync(taskMdPath)) {
            const content = fs.readFileSync(taskMdPath, 'utf8');
            const match = content.match(/^original-category:\s*(.+)$/m);
            if (match) {
                originalCategory = match[1].trim();
            }
        }

        const categoryPath = path.join(root, this.extensionPath, originalCategory);
        if (!fs.existsSync(categoryPath)) {
            fs.mkdirSync(categoryPath, { recursive: true });
        }

        const destPath = path.join(categoryPath, taskFolderName);
        if (fs.existsSync(destPath)) {
            vscode.window.showErrorMessage('A task with that name already exists in the target category!');
            return null;
        }

        try {
            fs.renameSync(archivePath, destPath);
            return originalCategory;
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to restore task: ${error.message}`);
            return null;
        }
    }

    getArchivedTasks() {
        const root = this.getWorkspaceRoot();
        if (!root) return [];

        const archivePath = path.join(root, this.extensionPath, this.archivePath);
        if (!fs.existsSync(archivePath)) return [];

        return fs.readdirSync(archivePath, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => {
                let label = d.name;
                let originalCategory = 'Unknown';
                const taskMdPath = path.join(archivePath, d.name, 'task.md');
                if (fs.existsSync(taskMdPath)) {
                    const content = fs.readFileSync(taskMdPath, 'utf8');
                    const titleMatch = content.match(/^title:\s*(.+)$/m);
                    if (titleMatch) label = titleMatch[1];
                    const catMatch = content.match(/^original-category:\s*(.+)$/m);
                    if (catMatch) originalCategory = catMatch[1].trim();
                }
                return { label, folderName: d.name, originalCategory };
            });
    }
}

module.exports = new TaskManager();
