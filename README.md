# 🤖 Agent IDE - VS Code Extension

A powerful VS Code extension that connects your local AI agent to VS Code, providing GitHub Copilot-like intelligent code assistance directly in your editor.

## Overview

**Agent IDE** bridges your local AI agent server with VS Code, enabling:
- Real-time code assistance through a chat interface
- Intelligent file operations (read, write, edit)
- Workspace-aware context (open files, selections, file content)
- File change detection and reloading
- Markdown rendering with code syntax highlighting
- Diff visualization for file changes

## ✨ Features

### 💬 Intelligent Chat Interface
- Real-time chat with your local AI agent
- Markdown support with **bold**, *italic*, `inline code`
- Formatted code blocks with syntax highlighting
- Copy code blocks to clipboard with one click
- Auto-scrolling chat history

### 📁 Smart File Operations
- **File Read**: View file contents with syntax highlighting
- **File Write**: Create new files with confirmation dialog
- **File Edit**: Apply changes with visual diff preview
- **Directory List**: Browse workspace with file browser
- All operations ask for user confirmation before executing

### 🔍 Workspace Awareness
The agent receives full context about your workspace:
- Current workspace root and name
- Active file path and full content
- All open files in the editor
- Currently selected text
- Supports both single and multi-folder workspaces

### 🔔 File Change Detection
- Monitors workspace for external file modifications
- Auto-reloads files when changed by the agent
- Notifies user of external changes in chat

### 🎨 Beautiful UI
- Adapts to VS Code theme (light/dark mode)
- Responsive design for sidebar
- Smooth scrolling and animations
- Visual feedback for all operations

## 🚀 Getting Started

### Prerequisites

Before using this extension, you need a local AI agent server running:

```bash
# Your agent server should be running on:
http://localhost:3000

# The server must accept POST requests to:
POST /chat
```

The server should expect a JSON payload:
```json
{
  "message": "user's message",
  "context": {
    "workspace_root": "/absolute/path/to/workspace",
    "workspace_name": "my-project",
    "current_file": "/absolute/path/to/file.py",
    "open_files": ["/path/file1.ts", "/path/file2.ts"],
    "selected_text": "selected code here",
    "full_file_content": "entire file content..."
  }
}
```

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/AdeelMalik22/agent_extension.git
   cd agent_extension
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Build the extension:**
   ```bash
   npm run compile
   ```

4. **Load in VS Code:**
   - Open VS Code
   - Press `Ctrl+Shift+D` (Debug) or `Cmd+Shift+D` (Mac)
   - Click "Run and Debug" or select the "Extension" configuration
   - This opens a new VS Code window with the extension loaded

### Development

**Watch mode** - automatically recompiles on file changes:
```bash
npm run watch
```

**Lint** code for quality:
```bash
npm run lint
```

**Type check** without emitting files:
```bash
npm run check-types
```

## 📖 Usage

### Opening the Chat Panel

1. Look for the **Agent IDE** icon in the VS Code activity bar (left sidebar)
2. Click the icon to open the chat panel
3. Or use the command palette: `Ctrl+Shift+P` → "Open Agent Chat"

### Using the Chat Interface

1. **Type your message** in the input box:
   - Use `Enter` to send
   - Use `Shift+Enter` to create a new line

2. **Agent responds with:**
   - Text messages
   - File operations (with confirmation)
   - Directory listings
   - Code suggestions

3. **Available Operations:**

   | Operation | Triggered By | Action |
   |-----------|--------------|--------|
   | **Message** | Agent response | Display text in chat |
   | **File Read** | Agent request | Show file content in chat + offer to open |
   | **File Write** | Agent request | Create/overwrite file with confirmation |
   | **File Edit** | Agent request | Show diff and apply changes with confirmation |
   | **List Files** | Agent request | Display directory structure as formatted table |
   | **Tool Call** | Agent execution | Execute tool and show results |

### Example Interactions

**Ask for code help:**
```
User: "Help me refactor this function"
Agent: Provides suggestions, or:
Agent: "I'll refactor `src/utils.ts` for you"
[Diff shown] → [User confirms] → [File updated]
```

**Create new files:**
```
User: "Create a new test file"
Agent: "I'll create `tests/unit.test.ts`"
[Code block shown] → [User confirms] → [File created]
```

**Explore workspace:**
```
User: "What files are in src/"
Agent: [Shows formatted directory listing with file sizes]
```

## 🏗️ Architecture

### Project Structure

```
agent_extension/
├── src/
│   ├── extension.ts          # Main entry point
│   ├── chatPanel.ts          # Webview UI & message handler (24KB)
│   ├── agentClient.ts        # Agent server communication
│   ├── fileManager.ts        # File operations & diff logic
│   ├── context.ts            # Workspace context gathering
│   └── test/
│       └── extension.test.ts  # Extension tests
├── resources/
│   └── icon.svg              # Extension icon
├── package.json              # Dependencies & metadata
├── tsconfig.json             # TypeScript configuration
├── esbuild.js                # Build configuration
└── README.md                 # This file
```

### Key Components

#### `extension.ts`
- Extension activation/deactivation
- Registers webview view provider
- Registers commands

#### `chatPanel.ts` ⭐ **Largest file**
- Implements the webview UI
- Handles all message routing
- File operations with user confirmation
- HTML/CSS/JavaScript for the chat interface
- Markdown parser with code highlighting

#### `agentClient.ts`
- HTTP client for agent server
- Defines response types
- Error handling and logging

#### `fileManager.ts`
- File read/write/list operations
- Diff calculation
- Path resolution with security checks
- File system watcher setup

#### `context.ts`
- Gathers workspace context
- Provides current file, selections, open files
- Sent with every agent request

### Communication Flow

```
User Input
    ↓
ChatPanel (webview)
    ↓
extension.ts (handleUserMessage)
    ↓
agentClient.ts (callAgent)
    ↓
Agent Server (http://localhost:3000/chat)
    ↓
AgentResponse
    ↓
ChatPanel (handleAgentResponse)
    ↓
Show in Chat UI / Execute File Operation
```

## 🔒 Security

### Path Traversal Protection
The `FileManager` uses `resolvePath()` to prevent access outside the workspace:

```typescript
// ✅ Allowed: `src/index.ts`
// ✅ Allowed: `./src/../src/index.ts` (normalized to `src/index.ts`)
// ❌ Blocked: `../../../etc/passwd`
// ❌ Blocked: `/etc/passwd`
```

### Operation Confirmation
All file operations require explicit user confirmation:
- **File Write**: "Agent wants to write file X"
- **File Edit**: Shows diff with line count before applying
- **Operations**: User must click "✅ Confirm" button

### No Arbitrary Code Execution
- The agent cannot directly run shell commands
- Only file operations within workspace scope
- Agent responses are parsed and validated

## 🐛 Troubleshooting

### "Agent is not responding"
```
❌ Error: Failed to communicate with agent server
Make sure your agent is running at http://localhost:3000
```

**Solution:**
1. Start your agent server: `python agent_server.py` (or your command)
2. Verify it's listening on port 3000
3. Check if there are any firewall issues

### "Cannot write file"
```
❌ Error: Failed to write file "src/new.ts": EACCES permission denied
```

**Solution:**
1. Check file permissions in the workspace directory
2. Ensure VS Code has write access
3. Try creating a new file manually in VS Code first

### "Extension not loaded"
1. Check `Extensions` panel for error messages
2. Open VS Code Developer Tools: `Ctrl+Shift+I`
3. Check the `Console` tab for errors
4. Reload VS Code: `Ctrl+Shift+P` → "Developer: Reload Window"

### "No type errors but lint fails"
```bash
# Run linter
npm run lint

# Fix auto-fixable issues
npm run lint -- --fix
```

## 📊 Statistics

| Metric | Value |
|--------|-------|
| Main Extension File | ~24 KB |
| TypeScript Source | ~10 files |
| Language | TypeScript 5.9+ |
| VS Code Compatibility | 1.117.0+ |
| Required Node.js | 14+ |

## 📝 Development Tips

### Debugging the Extension
1. Press `F5` or select "Run Extension" in debug panel
2. A new VS Code window opens with the extension loaded
3. Set breakpoints in your code
4. Errors appear in the Debug Console

### Testing File Operations Locally
Create a test agent server in Python:

```python
from http.server import HTTPServer, BaseHTTPRequestHandler
import json

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == '/chat':
            content_length = int(self.headers['Content-Length'])
            body = self.rfile.read(content_length)
            data = json.loads(body)
            
            response = {
                'type': 'message',
                'content': f"Echo: {data['message']}"
            }
            
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response).encode())

HTTPServer(('localhost', 3000), Handler).serve_forever()
```

Then start it:
```bash
python test_server.py
```

### Adding New Features

1. **New file operation type:** Add case to `handleAgentResponse()` in `chatPanel.ts`
2. **New agent response type:** Add to `AgentResponse` type in `agentClient.ts`
3. **New UI element:** Edit HTML in `getHtmlContent()` in `chatPanel.ts`
4. **New command:** Register in `extension.ts` and package.json

## 📦 Dependencies

**Runtime:**
- `vscode` ^1.117.0 - VS Code API

**Development:**
- `typescript` ^5.9.3
- `esbuild` ^0.27.3
- `eslint` ^9.39.3
- `@types/vscode` ^1.116.0
- `@types/node` 22.x

## 📄 License

Add your license information here.

## 🤝 Contributing

Contributions welcome! Please:
1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run `npm run lint` and `npm run check-types`
5. Submit a pull request

## 📧 Support & Contact

For issues or questions:
- GitHub Issues: [agent_extension/issues](https://github.com/AdeelMalik22/agent_extension/issues)
- Discussions: [GitHub Discussions](https://github.com/AdeelMalik22/agent_extension/discussions)

## 🙌 Acknowledgments

Built with ❤️ for developers who want AI-powered coding assistance in their own environment.

---

**Happy coding!** 🚀
