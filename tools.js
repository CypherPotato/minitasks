const vscode = require('vscode');
const taskManager = require('./taskManager');
const fs = require('fs');
const path = require('path');

class ListCategoriesTool {
    async prepareInvocation(options, token) {
        return {
            invocationMessage: 'Listing available categories...',
            confirmationMessages: {
                title: 'List Categories',
                message: new vscode.MarkdownString('List all available task categories in this workspace?')
            }
        };
    }

    async invoke(options, token) {
        const root = taskManager.getWorkspaceRoot();
        if (!root) {
            throw new Error('No workspace open. Please open a workspace with Minitasks initialized.');
        }

        if (!taskManager.isInitialized()) {
            throw new Error('Minitasks not initialized in this workspace. Run the "Initialize Minitasks" command first.');
        }

        const categories = taskManager.getCategories();
        const defaultCategory = taskManager.getDefaultCategory();

        const result = categories.map(cat => {
            const categoryPath = path.join(root, taskManager.extensionPath, cat);
            let taskCount = 0;
            if (fs.existsSync(categoryPath)) {
                taskCount = fs.readdirSync(categoryPath, { withFileTypes: true })
                    .filter(d => d.isDirectory()).length;
            }
            return {
                name: cat,
                taskCount,
                isDefault: cat === defaultCategory
            };
        });

        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))
        ]);
    }
}

class ListTasksTool {
    async prepareInvocation(options, token) {
        const category = options.input.category || 'all';
        const filter = options.input.filter;
        return {
            invocationMessage: `Listing tasks${category !== 'all' ? ` from ${category}` : ''}${filter ? ` matching [${filter.join(', ')}]` : ''}...`,
            confirmationMessages: {
                title: 'List Tasks',
                message: new vscode.MarkdownString(
                    `List tasks${category !== 'all' ? ` from category **${category}**` : ' from all categories'}${filter ? ` with filter **${filter.join(', ')}**` : ''}?`
                )
            }
        };
    }

    async invoke(options, token) {
        const root = taskManager.getWorkspaceRoot();
        if (!root) {
            throw new Error('No workspace open. Please open a workspace with Minitasks initialized.');
        }

        if (!taskManager.isInitialized()) {
            throw new Error('Minitasks not initialized in this workspace. Run the "Initialize Minitasks" command first.');
        }

        const categoryFilter = options.input.category;
        const keywords = options.input.filter || [];
        const categories = taskManager.getCategories();
        const result = [];

        const matchesFilter = (task, content) => {
            if (keywords.length === 0) return true;
            const searchText = `${task.title} ${task.tags.join(' ')} ${content}`.toLowerCase();
            return keywords.some(kw => searchText.includes(kw.toLowerCase()));
        };

        for (const category of categories) {
            if (categoryFilter && categoryFilter.toLowerCase() !== category.toLowerCase()) {
                continue;
            }

            const categoryPath = path.join(root, taskManager.extensionPath, category);
            if (!fs.existsSync(categoryPath)) continue;

            const tasks = fs.readdirSync(categoryPath, { withFileTypes: true })
                .filter(d => d.isDirectory())
                .map(d => {
                    const taskMdPath = path.join(categoryPath, d.name, 'task.md');
                    let title = d.name;
                    let createdAt = null;
                    let author = null;
                    let tags = [];
                    let content = '';

                    if (fs.existsSync(taskMdPath)) {
                        const fileContent = fs.readFileSync(taskMdPath, 'utf8');
                        content = fileContent;
                        const titleMatch = fileContent.match(/^title:\s*(.+)$/m);
                        if (titleMatch) title = titleMatch[1];
                        const dateMatch = fileContent.match(/^created-at:\s*(.+)$/m);
                        if (dateMatch) createdAt = dateMatch[1];
                        const authorMatch = fileContent.match(/^author:\s*(.+)$/m);
                        if (authorMatch) author = authorMatch[1];
                        const tagsMatch = fileContent.match(/^tags:\s*(.+)$/m);
                        if (tagsMatch) tags = tagsMatch[1].split(',').map(t => t.trim());
                    }

                    const taskPath = path.join(categoryPath, d.name);
                    const allFiles = fs.readdirSync(taskPath);
                    const hasAttachments = allFiles.some(f => f !== 'task.md');

                    return {
                        folderName: d.name,
                        title,
                        createdAt,
                        author,
                        tags,
                        hasAttachments,
                        _content: content
                    };
                })
                .filter(task => matchesFilter(task, task._content))
                .map(({ _content, ...task }) => task);

            if (tasks.length > 0) {
                result.push({
                    category,
                    tasks
                });
            }
        }

        if (result.length === 0) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(
                    categoryFilter
                        ? `No tasks found in category "${categoryFilter}"${keywords.length ? ` matching [${keywords.join(', ')}]` : ''}.`
                        : `No tasks found${keywords.length ? ` matching [${keywords.join(', ')}]` : ''}.`
                )
            ]);
        }

        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))
        ]);
    }
}

class CreateTaskTool {
    async prepareInvocation(options, token) {
        const { title, category, tags } = options.input;
        const targetCategory = category || taskManager.getDefaultCategory();

        return {
            invocationMessage: `Creating task "${title}" in ${targetCategory}...`,
            confirmationMessages: {
                title: 'Create Task',
                message: new vscode.MarkdownString(
                    `Create a new task?\n\n- **Title:** ${title}\n- **Category:** ${targetCategory}${tags?.length ? `\n- **Tags:** ${tags.join(', ')}` : ''}`
                )
            }
        };
    }

    async invoke(options, token) {
        const root = taskManager.getWorkspaceRoot();
        if (!root) {
            throw new Error('No workspace open. Please open a workspace with Minitasks initialized.');
        }

        if (!taskManager.isInitialized()) {
            throw new Error('Minitasks not initialized in this workspace. Run the "Initialize Minitasks" command first.');
        }

        const { title, category, description, tags } = options.input;
        if (!title || title.trim() === '') {
            throw new Error('Task title is required.');
        }

        const targetCategory = category || taskManager.getDefaultCategory();
        const categories = taskManager.getCategories();

        if (!categories.some(c => c.toLowerCase() === targetCategory.toLowerCase())) {
            throw new Error(`Category "${targetCategory}" does not exist. Available categories: ${categories.join(', ')}`);
        }

        const actualCategory = categories.find(c => c.toLowerCase() === targetCategory.toLowerCase());

        const date = new Date();
        const dateStr = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
        const normalizedTitle = taskManager.normalizeName(title);
        const folderName = `${dateStr}-${normalizedTitle}`;

        const taskPath = path.join(root, taskManager.extensionPath, actualCategory, folderName);

        if (fs.existsSync(taskPath)) {
            throw new Error('A task with this name already exists today. Please choose a different title.');
        }

        fs.mkdirSync(taskPath, { recursive: true });

        const author = taskManager.getGitAuthor();
        const createdAt = date.toLocaleString('pt-BR');
        const tagsLine = tags?.length ? `\ntags: ${tags.join(', ')}` : '';
        const taskDescription = description || title;

        const content = `------
title: ${title}
created-at: ${createdAt}
author: ${author}${tagsLine}
------

# ${title}

${taskDescription}
`;

        fs.writeFileSync(path.join(taskPath, 'task.md'), content);

        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(
                `Task "${title}" created successfully in category "${actualCategory}".\nFolder: ${folderName}${tags?.length ? `\nTags: ${tags.join(', ')}` : ''}`
            )
        ]);
    }
}

class GetNextTaskTool {
    async prepareInvocation(options, token) {
        const category = options.input.category || taskManager.getDefaultCategory();
        return {
            invocationMessage: `Getting next task from ${category}...`,
            confirmationMessages: {
                title: 'Get Next Task',
                message: new vscode.MarkdownString(
                    `Get the oldest task from **${category}**?`
                )
            }
        };
    }

    async invoke(options, token) {
        const root = taskManager.getWorkspaceRoot();
        if (!root) {
            throw new Error('No workspace open. Please open a workspace with Minitasks initialized.');
        }

        if (!taskManager.isInitialized()) {
            throw new Error('Minitasks not initialized in this workspace. Run the "Initialize Minitasks" command first.');
        }

        const category = options.input.category || taskManager.getDefaultCategory();
        const categoryPath = path.join(root, taskManager.extensionPath, category);

        if (!fs.existsSync(categoryPath)) {
            throw new Error(`Category "${category}" does not exist.`);
        }

        const tasks = fs.readdirSync(categoryPath, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => {
                const taskMdPath = path.join(categoryPath, d.name, 'task.md');
                let title = d.name;
                let createdAt = null;
                let author = null;
                let tags = [];
                let description = '';

                if (fs.existsSync(taskMdPath)) {
                    const content = fs.readFileSync(taskMdPath, 'utf8');
                    const titleMatch = content.match(/^title:\s*(.+)$/m);
                    if (titleMatch) title = titleMatch[1];
                    const dateMatch = content.match(/^created-at:\s*(.+)$/m);
                    if (dateMatch) createdAt = dateMatch[1];
                    const authorMatch = content.match(/^author:\s*(.+)$/m);
                    if (authorMatch) author = authorMatch[1];
                    const tagsMatch = content.match(/^tags:\s*(.+)$/m);
                    if (tagsMatch) tags = tagsMatch[1].split(',').map(t => t.trim());

                    const lines = content.split('\n');
                    const frontmatterEnd = lines.indexOf('------', 1);
                    if (frontmatterEnd !== -1) {
                        description = lines.slice(frontmatterEnd + 1).join('\n').trim();
                    }
                }

                const taskPath = path.join(categoryPath, d.name);
                const allFiles = fs.readdirSync(taskPath);
                const taskFiles = allFiles.filter(f => f !== 'task.md');

                return {
                    folderName: d.name,
                    title,
                    createdAt,
                    author,
                    tags,
                    description,
                    files: taskFiles
                };
            })
            .sort((a, b) => a.folderName.localeCompare(b.folderName));

        if (tasks.length === 0) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`No tasks found in category "${category}".`)
            ]);
        }

        const nextTask = tasks[0];
        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(JSON.stringify(nextTask, null, 2))
        ]);
    }
}

class UpdateTaskStatusTool {
    async prepareInvocation(options, token) {
        const { taskIdentifier, newCategory, tags, content } = options.input;
        const updates = [];
        if (newCategory) updates.push(`category → ${newCategory}`);
        if (tags) updates.push(`tags → [${tags.join(', ')}]`);
        if (content) updates.push('content');

        return {
            invocationMessage: `Updating task "${taskIdentifier}"...`,
            confirmationMessages: {
                title: 'Update Task',
                message: new vscode.MarkdownString(
                    `Update task **${taskIdentifier}**?\n\nChanges: ${updates.join(', ')}`
                )
            }
        };
    }

    async invoke(options, token) {
        const root = taskManager.getWorkspaceRoot();
        if (!root) {
            throw new Error('No workspace open. Please open a workspace with Minitasks initialized.');
        }

        if (!taskManager.isInitialized()) {
            throw new Error('Minitasks not initialized in this workspace. Run the "Initialize Minitasks" command first.');
        }

        const { taskIdentifier, newCategory, tags, content } = options.input;

        if (!taskIdentifier) {
            throw new Error('Task identifier is required. Provide the folder name or task title.');
        }

        if (!newCategory && !tags && !content) {
            throw new Error('At least one update field (newCategory, tags, or content) must be provided.');
        }

        const categories = taskManager.getCategories();

        if (newCategory) {
            const targetCategory = categories.find(c => c.toLowerCase() === newCategory.toLowerCase());
            if (!targetCategory) {
                throw new Error(`Category "${newCategory}" does not exist. Available categories: ${categories.join(', ')}`);
            }
        }

        let foundTask = null;
        let foundCategory = null;

        for (const category of categories) {
            const categoryPath = path.join(root, taskManager.extensionPath, category);
            if (!fs.existsSync(categoryPath)) continue;

            const tasks = fs.readdirSync(categoryPath, { withFileTypes: true })
                .filter(d => d.isDirectory());

            for (const task of tasks) {
                if (task.name.toLowerCase() === taskIdentifier.toLowerCase()) {
                    foundTask = task.name;
                    foundCategory = category;
                    break;
                }

                const taskMdPath = path.join(categoryPath, task.name, 'task.md');
                if (fs.existsSync(taskMdPath)) {
                    const fileContent = fs.readFileSync(taskMdPath, 'utf8');
                    const titleMatch = fileContent.match(/^title:\s*(.+)$/m);
                    if (titleMatch && titleMatch[1].toLowerCase() === taskIdentifier.toLowerCase()) {
                        foundTask = task.name;
                        foundCategory = category;
                        break;
                    }
                }
            }

            if (foundTask) break;
        }

        if (!foundTask) {
            throw new Error(`Task "${taskIdentifier}" not found. Make sure the task exists and the name is correct.`);
        }

        const changes = [];

        if (tags !== undefined || content !== undefined) {
            const taskMdPath = path.join(root, taskManager.extensionPath, foundCategory, foundTask, 'task.md');
            if (fs.existsSync(taskMdPath)) {
                let fileContent = fs.readFileSync(taskMdPath, 'utf8');

                if (tags !== undefined) {
                    if (fileContent.match(/^tags:\s*.+$/m)) {
                        fileContent = fileContent.replace(/^tags:\s*.+$/m, `tags: ${tags.join(', ')}`);
                    } else {
                        fileContent = fileContent.replace(/^(------\n(?:.*\n)*?)(------)/, `$1tags: ${tags.join(', ')}\n$2`);
                    }
                    changes.push(`tags updated to [${tags.join(', ')}]`);
                }

                if (content !== undefined) {
                    const lines = fileContent.split('\n');
                    const frontmatterEnd = lines.indexOf('------', 1);
                    if (frontmatterEnd !== -1) {
                        const titleMatch = fileContent.match(/^title:\s*(.+)$/m);
                        const taskTitle = titleMatch ? titleMatch[1] : foundTask;
                        fileContent = lines.slice(0, frontmatterEnd + 1).join('\n') + `\n\n# ${taskTitle}\n\n${content}\n`;
                    }
                    changes.push('content updated');
                }

                fs.writeFileSync(taskMdPath, fileContent);
            }
        }

        if (newCategory) {
            const targetCategory = categories.find(c => c.toLowerCase() === newCategory.toLowerCase());
            if (foundCategory !== targetCategory) {
                await taskManager.moveTask(foundTask, foundCategory, targetCategory);
                changes.push(`moved from "${foundCategory}" to "${targetCategory}"`);
            }
        }

        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(
                `Task "${foundTask}" updated successfully.\nChanges: ${changes.join('; ')}`
            )
        ]);
    }
}

function registerTools(context) {
    context.subscriptions.push(
        vscode.lm.registerTool('minitasks_listCategories', new ListCategoriesTool())
    );

    context.subscriptions.push(
        vscode.lm.registerTool('minitasks_listTasks', new ListTasksTool())
    );

    context.subscriptions.push(
        vscode.lm.registerTool('minitasks_createTask', new CreateTaskTool())
    );

    context.subscriptions.push(
        vscode.lm.registerTool('minitasks_updateTaskStatus', new UpdateTaskStatusTool())
    );

    context.subscriptions.push(
        vscode.lm.registerTool('minitasks_getNextTask', new GetNextTaskTool())
    );
}

module.exports = { registerTools };
