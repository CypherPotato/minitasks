const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const taskManager = require('./taskManager');
const configManager = require('./configManager');

class MinitasksTreeDataProvider {
    constructor() {
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.showArchive = false;

        this.dragMimeType = 'application/vnd.code.tree.minitasks-view';
    }

    get dragAndDropController() {
        return this;
    }

    get dropMimeTypes() {
        return [this.dragMimeType];
    }

    get dragMimeTypes() {
        return [this.dragMimeType];
    }

    handleDrag(source, dataTransfer, token) {
        if (source.length === 1) {
            const item = source[0];
            if (item instanceof CategoryItem) {
                dataTransfer.set(this.dragMimeType, new vscode.DataTransferItem({
                    type: 'category',
                    label: item.label
                }));
            } else if (item instanceof TaskItem) {
                dataTransfer.set(this.dragMimeType, new vscode.DataTransferItem({
                    type: 'task',
                    label: item.label,
                    folderName: item.folderName,
                    category: item.category
                }));
            }
        }
    }

    async handleDrop(target, dataTransfer, token) {
        const transferItem = dataTransfer.get(this.dragMimeType);
        if (!transferItem) return;

        const draggedItem = transferItem.value;

        // Handle Category Reordering
        if (draggedItem.type === 'category' && target instanceof CategoryItem) {
            if (draggedItem.label === target.label) return;

            const categories = taskManager.getCategories();
            const draggedIndex = categories.indexOf(draggedItem.label);
            const targetIndex = categories.indexOf(target.label);

            if (draggedIndex === -1 || targetIndex === -1) return;

            categories.splice(draggedIndex, 1);
            categories.splice(targetIndex, 0, draggedItem.label);

            configManager.setCategoryOrder(categories);
            this.refresh();
            return;
        }

        // Handle Task Moving
        if (draggedItem.type === 'task') {
            let targetCategory;
            if (target instanceof CategoryItem) {
                targetCategory = target.label;
            } else if (target instanceof TaskItem) {
                targetCategory = target.category;
            } else {
                return;
            }

            // If same category, just return (no-op), but don't error.
            if (draggedItem.category === targetCategory) return;

            await taskManager.moveTask(draggedItem.folderName, draggedItem.category, targetCategory);
            this.refresh();
        }
    }

    refresh() {
        this._onDidChangeTreeData.fire();
    }

    toggleArchive() {
        this.showArchive = !this.showArchive;
        this.refresh();
    }

    setShowArchive(value) {
        this.showArchive = value;
        this.refresh();
    }

    getTreeItem(element) {
        return element;
    }

    getChildren(element) {
        if (!element) {
            if (!taskManager.isInitialized()) {
                return [];
            }

            if (this.showArchive) {
                const archived = taskManager.getArchivedTasks();
                const items = [new ArchiveHeaderItem()];
                if (archived.length === 0) {
                    items.push(new MessageItem('No archived tasks'));
                } else {
                    items.push(...archived.map(t => new ArchivedTaskItem(t.label, t.folderName, t.originalCategory)));
                }
                return items;
            }

            const categories = taskManager.getCategories();
            return categories.map(cat => new CategoryItem(cat, vscode.TreeItemCollapsibleState.Expanded));

        } else if (element instanceof CategoryItem) {
            const root = taskManager.getWorkspaceRoot();
            if (!root) return [];

            const categoryLabel = typeof element.label === 'string' ? element.label : element.label.label;
            const categoryPath = path.join(root, taskManager.extensionPath, categoryLabel);
            if (!fs.existsSync(categoryPath)) return [];

            const tasks = fs.readdirSync(categoryPath, { withFileTypes: true })
                .filter(dirent => dirent.isDirectory())
                .map(dirent => {
                    let label = dirent.name;
                    let firstTag = null;
                    const taskMdPath = path.join(categoryPath, dirent.name, 'task.md');
                    if (fs.existsSync(taskMdPath)) {
                        const content = fs.readFileSync(taskMdPath, 'utf8');
                        const match = content.match(/^title:\s*(.+)$/m);
                        if (match) {
                            label = match[1];
                        }
                        const tagMatch = content.match(/^tags:\s*(.+)$/m);
                        if (tagMatch) {
                            const tags = tagMatch[1].split(',').map(t => t.trim());
                            if (tags.length > 0) {
                                firstTag = tags[0];
                            }
                        }
                    }
                    return new TaskItem(label, dirent.name, categoryLabel, vscode.TreeItemCollapsibleState.None, firstTag);
                });

            return tasks;
        }
        return [];
    }
}

class CategoryItem extends vscode.TreeItem {
    constructor(label, collapsibleState) {
        super(label, collapsibleState);
        this.contextValue = 'category';
        this.iconPath = new vscode.ThemeIcon('folder');

        const color = configManager.getCategoryColor(label);
        if (color) {
            this.description = color;
        }
    }
}

class TaskItem extends vscode.TreeItem {
    constructor(label, folderName, category, collapsibleState, firstTag) {
        super(label, collapsibleState);
        this.folderName = folderName;
        this.category = category;
        this.contextValue = 'task';
        this.command = {
            command: 'minitasks.openTask',
            title: 'Open task',
            arguments: [this]
        };

        this.iconPath = new vscode.ThemeIcon('file-text');

        if (firstTag) {
            this.description = firstTag;
            const lowerTag = firstTag.toLowerCase();
            if (['bug', 'fix', 'hotfix'].includes(lowerTag)) {
                this.iconPath = new vscode.ThemeIcon('bug');
            } else if (['feat', 'feature'].includes(lowerTag)) {
                this.iconPath = new vscode.ThemeIcon('symbol-property');
            } else if (lowerTag === 'test') {
                this.iconPath = new vscode.ThemeIcon('beaker');
            }
        }
    }
}

class ArchiveHeaderItem extends vscode.TreeItem {
    constructor() {
        super('Archive', vscode.TreeItemCollapsibleState.None);
        this.contextValue = 'archiveHeader';
    }
}

class ArchivedTaskItem extends vscode.TreeItem {
    constructor(label, folderName, originalCategory) {
        super(label, vscode.TreeItemCollapsibleState.None);
        this.folderName = folderName;
        this.category = '_archive';
        this.originalCategory = originalCategory;
        this.contextValue = 'archivedTask';
        this.iconPath = new vscode.ThemeIcon('archive');
        this.tooltip = `Originally in: ${originalCategory}`;
        this.description = `(${originalCategory})`;
    }
}

class MessageItem extends vscode.TreeItem {
    constructor(message) {
        super(message, vscode.TreeItemCollapsibleState.None);
        this.contextValue = 'message';
    }
}

module.exports = MinitasksTreeDataProvider;
