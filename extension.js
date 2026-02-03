const vscode = require('vscode');
const MinitasksTreeDataProvider = require('./taskProvider');
const taskManager = require('./taskManager');
const configManager = require('./configManager');
const { registerTools } = require('./tools');
const path = require('path');
const fs = require('fs');

const COLORS = [
    { label: '🔴 Red', value: 'red', emoji: '🔴' },
    { label: '🟠 Orange', value: 'orange', emoji: '🟠' },
    { label: '🟡 Yellow', value: 'yellow', emoji: '🟡' },
    { label: '🟢 Green', value: 'green', emoji: '🟢' },
    { label: '🔵 Blue', value: 'blue', emoji: '🔵' },
    { label: '🟣 Purple', value: 'purple', emoji: '🟣' },
    { label: '⚪ White', value: 'white', emoji: '⚪' },
    { label: '⚫ Black', value: 'black', emoji: '⚫' },
    { label: '❌ Remove Color', value: null, emoji: null }
];

function activate(context) {
    registerTools(context);

    const minitasksProvider = new MinitasksTreeDataProvider();

    const treeView = vscode.window.createTreeView('minitasks-view', {
        treeDataProvider: minitasksProvider,
        dragAndDropController: minitasksProvider,
        canSelectMany: false
    });

    const root = taskManager.getWorkspaceRoot();
    if (root) {
        const minitasksPath = path.join(root, taskManager.extensionPath);
        if (fs.existsSync(minitasksPath)) {
            const watcher = vscode.workspace.createFileSystemWatcher(
                new vscode.RelativePattern(minitasksPath, '**/*')
            );
            watcher.onDidChange(() => minitasksProvider.refresh());
            watcher.onDidCreate(() => minitasksProvider.refresh());
            watcher.onDidDelete(() => minitasksProvider.refresh());
            context.subscriptions.push(watcher);
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.initialize', async () => {
            await taskManager.initialize();
            minitasksProvider.refresh();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.refresh', () => {
            minitasksProvider.refresh();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.collapseAll', () => {
            vscode.commands.executeCommand('workbench.actions.treeView.minitasks-view.collapseAll');
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.createTask', async (context) => {
            let defaultCategory;
            if (context && context.label) {
                defaultCategory = context.label;
            } else {
                defaultCategory = taskManager.getDefaultCategory();
            }

            const title = await vscode.window.showInputBox({
                placeHolder: 'Task Title',
                prompt: 'Enter the name of the new task'
            });
            if (title) {
                await taskManager.createTask(title, defaultCategory);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.openTask', async (taskItem) => {
            if (!taskItem) return;

            const root = taskManager.getWorkspaceRoot();
            const filePath = path.join(root, taskManager.extensionPath, taskItem.category, taskItem.folderName, 'task.md');

            if (fs.existsSync(filePath)) {
                const doc = await vscode.workspace.openTextDocument(filePath);
                await vscode.window.showTextDocument(doc);
            } else {
                vscode.window.showErrorMessage('Task file not found!');
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.setCategory', async (taskItem) => {
            if (!taskItem) return;

            const categories = taskManager.getCategories();
            const newCategory = await vscode.window.showQuickPick(categories, {
                placeHolder: 'Select new category'
            });

            if (newCategory && newCategory !== taskItem.category) {
                await taskManager.moveTask(taskItem.folderName, taskItem.category, newCategory);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.createCategory', async () => {
            const name = await vscode.window.showInputBox({
                placeHolder: 'Category Name',
                prompt: 'Enter the name of the new category'
            });
            if (name) {
                await taskManager.createCategory(name);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.viewArchive', () => {
            minitasksProvider.toggleArchive();
            if (minitasksProvider.showArchive) {
                vscode.window.showInformationMessage('Viewing archived tasks. Click again to return to normal view.');
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.renameCategory', async (categoryItem) => {
            if (!categoryItem) return;

            const newName = await vscode.window.showInputBox({
                placeHolder: 'New Category Name',
                prompt: 'Enter the new name for this category',
                value: categoryItem.label
            });

            if (newName && newName !== categoryItem.label) {
                await taskManager.renameCategory(categoryItem.label, newName);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.deleteCategory', async (categoryItem) => {
            if (!categoryItem) return;

            const confirm = await vscode.window.showWarningMessage(
                `Are you sure you want to delete the category "${categoryItem.label}"?`,
                { modal: true },
                'Delete'
            );

            if (confirm === 'Delete') {
                await taskManager.deleteCategory(categoryItem.label);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.cloneTask', async (taskItem) => {
            if (!taskItem) return;

            await taskManager.cloneTask(taskItem.folderName, taskItem.category);
            minitasksProvider.refresh();
            vscode.window.showInformationMessage('Task cloned successfully!');
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.deleteTask', async (taskItem) => {
            if (!taskItem) return;

            const confirm = await vscode.window.showWarningMessage(
                `Are you sure you want to permanently delete this task?`,
                { modal: true },
                'Delete'
            );

            if (confirm === 'Delete') {
                await taskManager.deleteTask(taskItem.folderName, taskItem.category);
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.archiveTask', async (taskItem) => {
            if (!taskItem) return;

            await taskManager.archiveTask(taskItem.folderName, taskItem.category);
            minitasksProvider.refresh();
            vscode.window.showInformationMessage('Task archived!');
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.restoreTask', async (taskItem) => {
            if (!taskItem) return;

            const restoredCategory = await taskManager.restoreTask(taskItem.folderName);
            if (restoredCategory) {
                minitasksProvider.setShowArchive(false);
                vscode.window.showInformationMessage(`Task restored to "${restoredCategory}"!`);
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.setDefaultCategory', async (categoryItem) => {
            if (!categoryItem) {
                const categories = taskManager.getCategories();
                const selected = await vscode.window.showQuickPick(categories, {
                    placeHolder: 'Select default category for new tasks'
                });
                if (selected) {
                    configManager.setDefaultCategory(selected);
                    vscode.window.showInformationMessage(`Default category set to "${selected}"`);
                }
            } else {
                configManager.setDefaultCategory(categoryItem.label);
                vscode.window.showInformationMessage(`Default category set to "${categoryItem.label}"`);
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.setCategoryColor', async (categoryItem) => {
            if (!categoryItem) return;

            const selected = await vscode.window.showQuickPick(COLORS, {
                placeHolder: 'Select a color for this category'
            });

            if (selected !== undefined) {
                if (selected.value === null) {
                    const config = configManager.load();
                    delete config.categoryColors[categoryItem.label];
                    configManager.save(config);
                } else {
                    configManager.setCategoryColor(categoryItem.label, selected.emoji);
                }
                minitasksProvider.refresh();
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.openTaskFolder', async (taskItem) => {
            if (!taskItem) return;

            const root = taskManager.getWorkspaceRoot();
            const folderPath = path.join(root, taskManager.extensionPath, taskItem.category, taskItem.folderName);
            const folderUri = vscode.Uri.file(folderPath);

            await vscode.commands.executeCommand('revealInExplorer', folderUri);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.copyTaskId', async (taskItem) => {
            if (!taskItem) return;

            await vscode.env.clipboard.writeText(taskItem.folderName);
            vscode.window.showInformationMessage(`Task ID copied: ${taskItem.folderName}`);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('minitasks.copyTask', async (taskItem) => {
            if (!taskItem) return;

            const root = taskManager.getWorkspaceRoot();
            const filePath = path.join(root, taskManager.extensionPath, taskItem.category, taskItem.folderName, 'task.md');

            if (fs.existsSync(filePath)) {
                const content = fs.readFileSync(filePath, 'utf8');
                await vscode.env.clipboard.writeText(content);
                vscode.window.showInformationMessage('Task content copied to clipboard!');
            } else {
                vscode.window.showErrorMessage('Task file not found!');
            }
        })
    );
}

function deactivate() { }

module.exports = {
    activate,
    deactivate
};
