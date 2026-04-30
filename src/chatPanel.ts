import * as vscode from "vscode";
import { callAgent } from "./agentClient";
import { getContext } from "./context";
import {
  FileManager,
  getWorkspaceRoot,
  getCurrentFile,
  getSelectedText,
} from "./fileManager";

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "agentChat";
  private webviewView?: vscode.WebviewView;
  private isProcessing = false;
  private fileManager: FileManager;
  private fileWatcher?: vscode.FileSystemWatcher;

  constructor(private context: vscode.ExtensionContext) {
    this.fileManager = new FileManager(getWorkspaceRoot());
    this.setupFileWatcher();
  }

  /**
   * Watch for external file changes and reload
   */
  private setupFileWatcher() {
    const pattern = new vscode.RelativePattern(getWorkspaceRoot(), "**/*");
    this.fileWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    this.fileWatcher.onDidChange((uri) => {
      console.log("[ChatPanel] File changed externally:", uri.fsPath);
      this.reloadEditorFile(uri.fsPath);
    });
  }

  /**
   * Reload file in editor if it's open
   */
  private async reloadEditorFile(filePath: string) {
    const openEditor = vscode.window.visibleTextEditors.find(
      (editor) => editor.document.fileName === filePath
    );

    if (openEditor) {
      console.log("[ChatPanel] Reloading file in editor:", filePath);
      await openEditor.document.save();
      // File will auto-reload, just inform user
      this.webviewView?.webview.postMessage({
        type: "assistantMessage",
        content: `✅ File reloaded: ${vscode.workspace.asRelativePath(filePath)}`,
      });
    }
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    token: vscode.CancellationToken
  ) {
    console.log("[ChatPanel] resolveWebviewView called");
    this.webviewView = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    webviewView.webview.html = this.getHtmlContent();
    console.log("[ChatPanel] HTML content set");

    webviewView.webview.onDidReceiveMessage(async (message) => {
      console.log("[ChatPanel] ===== MESSAGE RECEIVED =====");
      console.log("[ChatPanel] Type:", message.type);
      console.log("[ChatPanel] Content:", message.text);

      if (message.type === "send" && message.text) {
        console.log("[ChatPanel] ✓ Valid send message, processing...");
        await this.handleUserMessage(message.text);
      } else if (message.type === "permission_response") {
        console.log("[ChatPanel] Permission response received:", message);
        // Handle permission responses
      } else {
        console.error("[ChatPanel] ✗ Invalid message:", message);
      }
    });
  }

  private async handleUserMessage(userMessage: string) {
    if (!this.webviewView) {
      console.error("[ChatPanel] ✗ webviewView is null");
      return;
    }

    if (this.isProcessing) {
      console.warn("[ChatPanel] ⚠ Already processing a message, ignoring");
      return;
    }

    this.isProcessing = true;
    console.log("[ChatPanel] 📤 Sending user message display");

    // Show user message
    this.webviewView.webview.postMessage({
      type: "userMessage",
      content: userMessage,
    });

    try {
      const context = getContext();
      console.log("[ChatPanel] 📍 Got context with workspace_root:", context.workspace_root);

      // Show loading state
      this.webviewView.webview.postMessage({
        type: "loading",
        content: "🤔 Thinking...",
      });

      console.log("[ChatPanel] 🔗 Calling agent API...");

      const response = await callAgent(userMessage, context, "http://localhost:3000");

      // Clear loading
      this.webviewView.webview.postMessage({
        type: "clearLoading",
      });

      console.log("[ChatPanel] ✓ Got response, type:", response.type);

      await this.handleAgentResponse(response);
    } catch (error) {
      console.error("[ChatPanel] ✗ Exception caught:", error);

      const errorMsg = error instanceof Error ? error.message : String(error);
      this.webviewView.webview.postMessage({
        type: "errorMessage",
        content: `❌ Error: ${errorMsg}\n\nMake sure your agent is running at http://localhost:3000`,
      });
    } finally {
      this.isProcessing = false;
      console.log("[ChatPanel] ✓ Message processing complete");
    }
  }

  /**
   * Handle different types of agent responses
   */
  private async handleAgentResponse(response: any) {
    if (!this.webviewView) {return;}

    switch (response.type) {
      case "message":
        console.log("[ChatPanel] 💬 Sending message response");
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: response.content,
        });
        break;

      case "file_read":
        await this.handleFileRead(response);
        break;

      case "file_write":
        await this.handleFileWrite(response);
        break;

      case "files_list":
        await this.handleFilesList(response);
        break;

      case "edit_file":
        await this.handleEditFile(response);
        break;

      case "tool_calls":
      case "tool_call":
        console.log("[ChatPanel] 🔧 Sending tool response");
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: (response as any).content || "Processing completed.",
        });
        break;

      case "error":
        console.log("[ChatPanel] ❌ Error response");
        this.webviewView.webview.postMessage({
          type: "errorMessage",
          content: `❌ Error: ${(response as any).content}`,
        });
        break;

      default:
        console.log("[ChatPanel] ℹ️ Generic response");
        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: (response as any).content || "Response received.",
        });
    }
  }

  /**
   * Handle file read requests from agent
   */
  private async handleFileRead(response: any) {
    const filePath = response.file_path;
    const content = response.content;
    const size = response.size_bytes;

    if (!this.webviewView) {return;}

    console.log("[ChatPanel] 📖 File read from agent:", filePath);

    // Show the file content to user
    this.webviewView.webview.postMessage({
      type: "assistantMessage",
      content: `📖 Read file: \`${filePath}\` (${size} bytes)\n\n\`\`\`\n${content}\n\`\`\``,
    });

    // Offer to open it in editor
    const choice = await vscode.window.showInformationMessage(
      `Agent read: ${filePath}`,
      "📂 Open in Editor",
      "✅ OK"
    );

    if (choice === "📂 Open in Editor") {
      const fullPath = require("path").join(
        getWorkspaceRoot(),
        filePath
      );
      const doc = await vscode.workspace.openTextDocument(fullPath);
      await vscode.window.showTextDocument(doc);
    }
  }

  /**
   * Handle file write requests from agent
   */
  private async handleFileWrite(response: any) {
    const filePath = response.file_path;
    const newContent = response.content;
    const size = response.size_bytes;

    if (!this.webviewView) {return;}

    console.log("[ChatPanel] ✏️ File write requested:", filePath);

    // Get old content for diff if file exists
    let oldContent = "";
    try {
      oldContent = await this.fileManager.readFile(filePath);
    } catch {
      oldContent = "(new file)";
    }

    // Calculate and show diff
    const diffs =
      oldContent === "(new file)"
        ? []
        : this.fileManager.calculateDiff(oldContent as any, newContent);

    const diffDisplay =
      oldContent === "(new file)"
        ? "🆕 New file"
        : this.fileManager.formatDiffForDisplay(filePath, diffs);

    // Show preview and ask for permission
    const choice = await vscode.window.showWarningMessage(
      `Agent wants to write: ${filePath}`,
      { modal: true },
      "✅ Apply Changes",
      "📊 Show Preview",
      "❌ Reject"
    );

    if (choice === "✅ Apply Changes") {
      try {
        await this.fileManager.writeFile(filePath, newContent);
        console.log("[ChatPanel] ✅ File written:", filePath);

        this.webviewView.webview.postMessage({
          type: "assistantMessage",
          content: `✅ File updated: \`${filePath}\` (${size} bytes)\n\n${diffDisplay}`,
        });

        // Open the file in editor
        const fullPath = require("path").join(getWorkspaceRoot(), filePath);
        const doc = await vscode.workspace.openTextDocument(fullPath);
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        console.error("[ChatPanel] ❌ Failed to write file:", error);
        this.webviewView.webview.postMessage({
          type: "errorMessage",
          content: `❌ Failed to write file: ${(error as Error).message}`,
        });
      }
    } else if (choice === "📊 Show Preview") {
      // Open as new untitled document for preview
      const doc = await vscode.workspace.openTextDocument({
        language: this.getLanguageFromPath(filePath),
        content: newContent,
      });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);

      this.webviewView.webview.postMessage({
        type: "assistantMessage",
        content: `📊 Preview opened for \`${filePath}\`\n\n${diffDisplay}`,
      });
    } else {
      console.log("[ChatPanel] ❌ File write rejected by user");
      this.webviewView.webview.postMessage({
        type: "assistantMessage",
        content: `❌ Rejected changes to \`${filePath}\``,
      });
    }
  }

  /**
   * Handle files list requests from agent
   */
  private async handleFilesList(response: any) {
    const directory = response.directory;
    const entries = response.entries;

    if (!this.webviewView) {return;}

    console.log("[ChatPanel] 📁 Directory listing:", directory);

    let listing = `📁 Directory: \`${directory}\`\n\n`;
    listing += `Total entries: ${entries.length}\n\n`;

    for (const entry of entries) {
      const icon = entry.type === "directory" ? "📁" : "📄";
      const size = entry.size_bytes ? ` (${entry.size_bytes} bytes)` : "";
      listing += `${icon} \`${entry.name}\`${size}\n`;
    }

    this.webviewView.webview.postMessage({
      type: "assistantMessage",
      content: listing,
    });
  }

  /**
   * Handle old-style edit_file response (for backwards compatibility)
   */
  private async handleEditFile(response: any) {
    console.log("[ChatPanel] ✏️ File edit requested (legacy)");
    const choice = await vscode.window.showWarningMessage(
      `Agent wants to edit ${(response as any).file}`,
      "✅ Apply",
      "📊 Preview",
      "❌ Reject"
    );

    if (choice === "✅ Apply") {
      await this.applyFileEdit(
        (response as any).file,
        (response as any).content
      );
      this.webviewView?.webview.postMessage({
        type: "assistantMessage",
        content: `✅ Applied changes to ${(response as any).file}`,
      });
    } else if (choice === "📊 Preview") {
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file((response as any).file)
      );
      vscode.window.showTextDocument(doc);
    }
  }

  /**
   * Legacy file edit method
   */
  private async applyFileEdit(file: string, content: string) {
    const uri = vscode.Uri.file(file);
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);

    const fullRange = new vscode.Range(
      doc.positionAt(0),
      doc.positionAt(doc.getText().length)
    );

    await editor.edit((editBuilder) => {
      editBuilder.replace(fullRange, content);
    });
  }

  /**
   * Get language from file extension
   */
  private getLanguageFromPath(filePath: string): string {
    const ext = filePath.split(".").pop()?.toLowerCase();
    const langMap: Record<string, string> = {
      py: "python",
      ts: "typescript",
      js: "javascript",
      tsx: "typescriptreact",
      jsx: "javascriptreact",
      json: "json",
      md: "markdown",
      yaml: "yaml",
      yml: "yaml",
      sh: "bash",
      sql: "sql",
      html: "html",
      css: "css",
      xml: "xml",
    };
    return langMap[ext || ""] || "plaintext";
  }

  private getHtmlContent() {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            padding: 16px;
            height: 100vh;
            display: flex;
            flex-direction: column;
            background-color: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            margin: 0;
          }
          
          h2 {
            margin: 0 0 16px 0;
            font-size: 16px;
          }
          
          #chatContainer {
            flex: 1;
            overflow-y: auto;
            margin-bottom: 16px;
            padding: 12px;
            background-color: var(--vscode-input-background);
            border-radius: 4px;
            border: 1px solid var(--vscode-input-border);
          }
          
          .message {
            margin-bottom: 12px;
            padding: 8px;
            border-radius: 4px;
            line-height: 1.4;
          }
          
          .userMessage {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            margin-left: 40px;
            text-align: right;
          }
          
          .assistantMessage {
            background-color: transparent;
            border-left: 3px solid var(--vscode-button-background);
            padding-left: 12px;
            margin-right: 20px;
          }
          
          .errorMessage {
            color: #ff6b6b;
            border-left: 3px solid #ff6b6b;
            padding-left: 12px;
          }
          
          .loadingMessage {
            font-style: italic;
            color: var(--vscode-descriptionForeground);
          }
          
          .inputContainer {
            display: flex;
            gap: 8px;
          }
          
          textarea {
            flex: 1;
            padding: 10px;
            border: 1px solid var(--vscode-input-border);
            background-color: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border-radius: 4px;
            font-family: inherit;
            font-size: 13px;
            min-height: 40px;
            max-height: 100px;
            resize: vertical;
          }
          
          textarea:focus {
            outline: none;
            border-color: var(--vscode-focusBorder);
          }
          
          button {
            padding: 10px 16px;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 600;
            min-width: 80px;
          }
          
          button:hover {
            background-color: var(--vscode-button-hoverBackground);
          }
        </style>
      </head>
      <body>
        <h2>🤖 Agent IDE Chat</h2>
        <div id="chatContainer"></div>
        <div class="inputContainer">
          <textarea id="msgInput" placeholder="Ask your agent something..."></textarea>
          <button id="sendBtn">Send</button>
        </div>
        
        <script>
          let vscode;
          try {
            vscode = acquireVsCodeApi();
            console.log("[CHAT] VS Code API ready");
          } catch (err) {
            console.error("[CHAT] Failed to acquire VS Code API:", err);
          }
          
          const chatDiv = document.getElementById('chatContainer');
          const inputBox = document.getElementById('msgInput');
          const sendButton = document.getElementById('sendBtn');
          
          console.log("[CHAT] DOM Elements:", {
            chat: !!chatDiv,
            input: !!inputBox,
            button: !!sendButton
          });
          
          // Parse markdown and code blocks
          function parseMarkdown(text) {
            // Escape HTML
            let html = text
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            
            // Split by code blocks
            const parts = [];
            const codeBlockRegex = /\`\`\`(\w*)\n([\s\S]*?)\`\`\`/g;
            let lastIndex = 0;
            let match;
            
            while ((match = codeBlockRegex.exec(html)) !== null) {
              if (match.index > lastIndex) {
                parts.push({ type: 'text', content: html.substring(lastIndex, match.index) });
              }
              parts.push({ 
                type: 'code', 
                language: match[1] || 'text', 
                code: match[2] 
              });
              lastIndex = match.index + match[0].length;
            }
            
            if (lastIndex < html.length) {
              parts.push({ type: 'text', content: html.substring(lastIndex) });
            }
            
            // Convert to HTML
            return parts.map(part => {
              if (part.type === 'code') {
                const lang = part.language || 'text';
                const code = part.code.trim();
                const blockId = 'code-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
                return \`<div style="background:#1e1e1e;border:1px solid #444;border-radius:4px;margin:8px 0;overflow:hidden;">
                  <div style="background:#2d2d30;padding:8px 12px;font-size:11px;color:#999;display:flex;justify-content:space-between;">
                    <span style="text-transform:capitalize;">\${lang}</span>
                    <button onclick="copyCode('\${blockId}')" style="padding:2px 8px;font-size:11px;cursor:pointer;background:#0e639c;color:#fff;border:none;border-radius:2px;">📋 Copy</button>
                  </div>
                  <div style="padding:12px;overflow-x:auto;font-family:'Courier New',monospace;font-size:12px;color:#d4d4d4;white-space:pre-wrap;word-wrap:break-word;">
                    <code id="\${blockId}">\${code}</code>
                  </div>
                </div>\`;
              } else {
                // Process text with markdown
                let content = part.content;
                // Bold
                content = content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
                // Italic
                content = content.replace(/\*(.*?)\*/g, '<em>$1</em>');
                // Inline code
                content = content.replace(/\`([^\`]+)\`/g, '<code style="background:rgba(255,255,255,0.1);padding:2px 6px;border-radius:3px;font-family:monospace;font-size:0.9em;">$1</code>');
                // Line breaks
                content = content.replace(/\n/g, '<br>');
                return '<p style="margin:0 0 8px 0;line-height:1.5;">' + content + '</p>';
              }
            }).join('');
          }
          
          function copyCode(elementId) {
            const codeElement = document.getElementById(elementId);
            const code = codeElement.textContent;
            
            navigator.clipboard.writeText(code).then(() => {
              const btn = event.target;
              const originalText = btn.textContent;
              btn.textContent = '✅ Copied!';
              setTimeout(() => {
                btn.textContent = originalText;
              }, 2000);
            }).catch(err => {
              console.error('Failed to copy:', err);
            });
          }
          
          function addMessage(type, text) {
            const div = document.createElement('div');
            div.className = 'message ' + type;
            
            if (type === 'assistantMessage') {
              div.innerHTML = parseMarkdown(text);
            } else {
              div.textContent = text;
            }
            
            chatDiv.appendChild(div);
            chatDiv.scrollTop = chatDiv.scrollHeight;
          }
          
          function handleSend() {
            console.log("[CHAT] Send clicked");
            const msg = inputBox.value.trim();
            
            if (!msg) {
              console.warn("[CHAT] Empty message");
              return;
            }
            
            console.log("[CHAT] Message:", msg);
            addMessage('userMessage', msg);
            inputBox.value = '';
            inputBox.focus();
            
            if (vscode) {
              console.log("[CHAT] Posting message to extension");
              vscode.postMessage({ type: 'send', text: msg });
              console.log("[CHAT] ✓ Posted");
            } else {
              console.error("[CHAT] vscode not available");
              addMessage('errorMessage', 'ERROR: VS Code API not ready');
            }
          }
          
          // Button click
          sendButton.addEventListener('click', handleSend);
          console.log("[CHAT] Click listener attached");
          
          // Enter key (not Shift+Enter)
          inputBox.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          });
          console.log("[CHAT] Keypress listener attached");
          
          // Messages from extension
          window.addEventListener('message', (e) => {
            const msg = e.data;
            console.log("[CHAT] Message from extension:", msg);
            
            if (msg.type === 'assistantMessage') {
              addMessage('assistantMessage', msg.content);
            } else if (msg.type === 'errorMessage') {
              addMessage('errorMessage', msg.content);
            } else if (msg.type === 'loading') {
              addMessage('loadingMessage', msg.content);
            } else if (msg.type === 'clearLoading') {
              const loading = chatDiv.querySelector('.loadingMessage');
              if (loading) loading.remove();
            }
          });
          
          console.log("[CHAT] ✓✓✓ CHAT READY");
        </script>
      </body>
      </html>
    `;
  }
}