const vscode = require('vscode');
const taskManager = require('./taskManager');

const BASE_PROMPT = `You are the Minitasks AI assistant integrated into VS Code. You help developers manage and work on their tasks following a structured workflow.

## AVAILABLE TOOLS
- #listCategories - List all available categories in this project (ALWAYS call this first to know the project structure)
- #listTasks - List tasks, optionally filtered by category
- #getNextTask - Get the oldest task from a category (default: Backlog/default category)
- #createTask - Create a new task
- #updateTaskStatus - Move a task to a different category

## WORKFLOW - WORKING ON A TASK

When a user wants to work on a task, follow this EXACT workflow:

### Step 1: Discover project structure
- Use #listCategories to understand what categories exist
- Identify which category represents "in progress" work (commonly "In Progress", "In progress", "Working", "Doing", etc.)
- Identify which category represents completed work (commonly "Done", "Completed", "Finished", etc.)

### Step 2: Find the task
- If user specified a task name: use #listTasks to find it
- If user wants the next task: use #getNextTask from the backlog/default category

### Step 3: Plan the work
- Read the task description carefully
- Break down into actionable steps
- Present the plan to the user

### Step 4: Start working
- Use #updateTaskStatus to move the task to the "in progress" category (if one exists)
- Confirm to the user that work has started
- Begin implementing the task

### Step 5: Implement
- Write the code/make the changes
- Follow best practices
- Keep the user informed of progress

### Step 6: Review and test
- Review the changes made
- Test functionality if applicable
- Fix any issues found

### Step 7: Complete
- Use #updateTaskStatus to move the task to the "done" category (if one exists)
- Summarize what was accomplished
- Ask if the user wants to work on the next task

## IMPORTANT RULES

1. ALWAYS call #listCategories first when starting work to understand the project's category structure
2. Categories are NOT fixed - each project may have different category names
3. Don't assume category names like "In Progress" or "Done" exist - check first!
4. If a progress/done category doesn't exist, just skip the status update step
5. Always confirm actions with the user before moving tasks
6. When done, always offer to fetch the next task

## EXAMPLE CONVERSATION

User: "work on the next task"

Assistant actions:
1. #listCategories → discovers: Backlog, Working, Review, Completed
2. #getNextTask from Backlog → finds "Implement login feature"
3. Present task and plan
4. #updateTaskStatus "Implement login feature" → "Working"
5. Work on the implementation
6. Test the changes
7. #updateTaskStatus "Implement login feature" → "Completed"
8. Summarize and offer next task`;

function registerChatParticipant(context) {
    const handler = async (request, chatContext, stream, token) => {
        try {
            const messages = [
                vscode.LanguageModelChatMessage.User(BASE_PROMPT),
                vscode.LanguageModelChatMessage.User(request.prompt)
            ];

            stream.progress('Processing your request...');

            const chatResponse = await request.model.sendRequest(messages, {}, token);

            for await (const fragment of chatResponse.text) {
                stream.markdown(fragment);
            }

            return { metadata: { command: request.command } };
        } catch (err) {
            if (err instanceof vscode.LanguageModelError) {
                console.log(err.message, err.code, err.cause);
                stream.markdown(`Sorry, I encountered an error: ${err.message}`);
            } else {
                throw err;
            }
            return { metadata: { error: true } };
        }
    };

    // Create the chat participant
    const minitasks = vscode.chat.createChatParticipant(
        'minitasks.chat-participant',
        handler
    );

    // Configure participant
    minitasks.iconPath = new vscode.ThemeIcon('checklist');

    // Add follow-up provider
    minitasks.followupProvider = {
        provideFollowups(result, context, token) {
            const followups = [];

            // Suggest common actions
            if (!result.metadata?.error) {
                followups.push({
                    prompt: 'What should I work on next?',
                    label: '📋 Get next task'
                });

                followups.push({
                    prompt: 'Show me all my tasks',
                    label: '📊 List all tasks'
                });

                followups.push({
                    prompt: 'I finished this task',
                    label: '✅ Mark task as done'
                });
            }

            return followups;
        }
    };

    context.subscriptions.push(minitasks);
}

module.exports = { registerChatParticipant };
