/**
 * Chat Panel - Main Webview UI and Message Handler
 *
 * Manages the chat webview interface and handles all communication between:
 * - The VS Code extension (backend)
 * - The webview UI (frontend)
 * - The local agent server
 *
 * Features:
 * - Real-time chat interface
 * - File read/write operations with user confirmation
 * - Diff visualization
 * - File watcher for external changes
 * - Markdown rendering with syntax highlighting
 * - Code copy functionality
 */

import * as vscode from 'vscode';
import { callAgent } from './agentClient';
import { getContext } from './context';
import {
  FileManager,
  getWorkspaceRoot,
  getCurrentFile,
  getSelectedText,
} from './fileManager';

/**
 * Provides the webview UI for the agent chat interface
 *
 * Implements VS Code's WebviewViewProvider to display a chat panel
 * in the agent sidebar.
 */
export class ChatViewProvider implements vscode.WebviewViewProvider {
  /** VS Code webview view type identifier */
  public static readonly viewType = 'agentChat';

  /** Reference to the webview instance */
  private webviewView?: vscode.WebviewView;

  /** Flag to prevent concurrent message processing */
  private isProcessing = false;

  /** File system operations manager */
  private fileManager: FileManager;

  /** Watcher for external file changes */
  private fileWatcher?: vscode.FileSystemWatcher;

  constructor(private context: vscode.ExtensionContext) {
    this.fileManager = new FileManager(getWorkspaceRoot());
    this.setupFileWatcher();
    console.log('[ChatPanel] Provider initialized');
  }

  /**
   * Set up file system watcher to detect external file changes
   *
   * When files are modified outside the editor (e.g., by the agent),
   * this watcher notifies the user.
   *
   * @private
   */
  private setupFileWatcher(): void {
    const pattern = new vscode.RelativePattern(getWorkspaceRoot(), '**/*');
    this.fileWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    this.fileWatcher.onDidChange((uri) => {
      console.log('[ChatPanel] 🔔 File changed externally:', uri.fsPath);
      this.reloadEditorFile(uri.fsPath);
    });

    // Clean up on disposal
    this.context.subscriptions.push(this.fileWatcher);
  }

  /**
   * Reload a file in the editor if it's currently open
   *
   * Notifies the user when an external file modification is detected.
   *
   * @param filePath - Absolute path to the file that changed
   * @private
   */
  private async reloadEditorFile(filePath: string): Promise<void> {
    // Find if this file is open in any editor
    const openEditor = vscode.window.visibleTextEditors.find(
      (editor) => editor.document.fileName === filePath
    );

    if (openEditor) {
      console.log('[ChatPanel] 🔄 Reloading file in editor:', filePath);

      try {
        // Save the document (triggers reload)
        await openEditor.document.save();

        // Notify user via chat
        const relativePath = vscode.workspace.asRelativePath(filePath);
        this.webviewView?.webview.postMessage({
          type: 'assistantMessage',
          content: `✅ File reloaded: \`${relativePath}\``,
        });
      } catch (error) {
        console.error('[ChatPanel] Error reloading file:', error);
      }
    }
  }

  /**
   * Resolve and initialize the webview view
   *
   * Called by VS Code when the webview is first created.
   * Initializes the HTML content and sets up event listeners.
   *
   * @param webviewView - The webview instance
   * @param context - Webview context
   * @param token - Cancellation token
   */
  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    context: vscode.WebviewViewResolveContext,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    token: vscode.CancellationToken
  ): void {
    console.log('[ChatPanel] Resolving webview view...');

    this.webviewView = webviewView;

    // Configure webview options
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    // Set HTML content
    webviewView.webview.html = this.getHtmlContent();
    console.log('[ChatPanel] ✅ HTML content loaded');

    // Listen for messages from the webview
    webviewView.webview.onDidReceiveMessage(
      async (message: Record<string, unknown>) => {
        console.log('[ChatPanel] 📨 Message received:', {
          type: message.type,
          hasContent: !!message.text,
        });

        if (message.type === 'send' && typeof message.text === 'string') {
          console.log('[ChatPanel] ✅ Processing send message');
          await this.handleUserMessage(message.text);
        } else if (message.type === 'permission_response') {
          console.log('[ChatPanel] 🔐 Permission response:', message);
        } else {
          console.warn('[ChatPanel] ⚠️  Unknown message type:', message.type);
        }
      }
    );

    console.log('[ChatPanel] ✅ Webview initialized');
  }

  /**
   * Handle user message from the chat input
   *
   * Process user message by:
   * 1. Validating the message
   * 2. Checking if already processing
   * 3. Displaying user message in chat
   * 4. Calling the agent
   * 5. Handling the agent response
   *
   * @param userMessage - The message text from the user
   * @private
   */
  private async handleUserMessage(userMessage: string): Promise<void> {
    // Validate webview is ready
    if (!this.webviewView) {
      console.error('[ChatPanel] ❌ Webview not available');
      return;
    }

    // Prevent concurrent message processing
    if (this.isProcessing) {
      console.warn('[ChatPanel] ⚠️  Already processing, ignoring message');
      this.webviewView.webview.postMessage({
        type: 'assistantMessage',
        content: '⏳ Please wait for the current message to finish processing...',
      });
      return;
    }

    this.isProcessing = true;
    console.log('[ChatPanel] 🔄 Starting message processing');

    try {
      // Show user message in chat
      this.webviewView.webview.postMessage({
        type: 'userMessage',
        content: userMessage,
      });

      // Get current workspace context
      const context = getContext();
      console.log('[ChatPanel] 📍 Context gathered:', {
        workspace: context.workspace_name,
        currentFile: context.current_file ? 'yes' : 'no',
        openFiles: context.open_files.length,
      });

      // Show loading state
      this.webviewView.webview.postMessage({
        type: 'loading',
        content: '🤔 Thinking...',
      });

      // Call the agent
      console.log('[ChatPanel] 🔗 Calling agent server...');
      const response = await callAgent(
        userMessage,
        context,
        'http://localhost:3000'
      );

      // Clear loading state
      this.webviewView.webview.postMessage({
        type: 'clearLoading',
      });

      console.log('[ChatPanel] ✅ Response received:', response.type);

      // Handle the agent response
      await this.handleAgentResponse(response);
    } catch (error) {
      console.error('[ChatPanel] ❌ Error:', error);

      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Show error to user
      this.webviewView?.webview.postMessage({
        type: 'errorMessage',
        content: `❌ **Error:** ${errorMessage}\n\n**Make sure** your agent is running at \`http://localhost:3000\``,
      });
    } finally {
      this.isProcessing = false;
      console.log('[ChatPanel] ✅ Message processing complete');
    }
  }

  /**
   * Route and handle different types of agent responses
   *
   * The agent can send various response types, each requiring different handling:
   * - message: Simple text response
   * - file_read: Display file content
   * - file_write: Apply file changes
   * - files_list: Show directory listing
   * - edit_file: Edit file with diff
   * - tool_call/tool_calls: Tool invocation results
   * - error: Error messages
   *
   * @param response - The agent response object
   * @private
   */
  private async handleAgentResponse(response: Record<string, unknown>): Promise<void> {
    if (!this.webviewView) {
      console.warn('[ChatPanel] Webview not available for response');
      return;
    }

    const responseType = response.type as string;

    console.log('[ChatPanel] 📤 Handling response type:', responseType);

    switch (responseType) {
      case 'message':
        console.log('[ChatPanel] 💬 Message response');
        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content: response.content,
        });
        break;

      case 'file_read':
        console.log('[ChatPanel] 📖 File read response');
        await this.handleFileRead(response);
        break;

      case 'file_write':
        console.log('[ChatPanel] ✍️  File write response');
        await this.handleFileWrite(response);
        break;

      case 'files_list':
        console.log('[ChatPanel] 📂 Files list response');
        await this.handleFilesList(response);
        break;

      case 'edit_file':
        console.log('[ChatPanel] 🔧 Edit file response');
        await this.handleEditFile(response);
        break;

      case 'tool_call':
      case 'tool_calls':
        console.log('[ChatPanel] 🛠️  Tool response');
        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content: (response.content as string) || 'Tool execution completed.',
        });
        break;

      case 'error':
        console.log('[ChatPanel] ❌ Error response');
        this.webviewView.webview.postMessage({
          type: 'errorMessage',
          content: `❌ **Agent Error:** ${response.content}`,
        });
        break;

      default:
        console.log('[ChatPanel] ℹ️  Generic response');
        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content: (response.content as string) || 'Response received.',
        });
    }
  }

  /**
   * Handle file read request
   *
   * Displays the file content to the user and offers to open in editor.
   *
   * @param response - File read response from agent
   * @private
   */
  private async handleFileRead(response: Record<string, unknown>): Promise<void> {
    const filePath = response.file_path as string;
    const content = response.content as string;
    const sizeBytes = response.size_bytes as number;

    if (!this.webviewView) {
      return;
    }

    console.log('[ChatPanel] Reading:', filePath, `(${sizeBytes} bytes)`);

    // Display file content in chat with syntax highlighting
    const fileSize = this.formatBytes(sizeBytes);
    this.webviewView.webview.postMessage({
      type: 'assistantMessage',
      content:
        `📖 **Read file:** \`${filePath}\` (${fileSize})\n\n` +
        '```\n' +
        content +
        '\n```',
    });

    // Offer to open in editor
    const choice = await vscode.window.showInformationMessage(
      `Agent read: ${filePath}`,
      { detail: 'Would you like to open this file in the editor?' },
      '📂 Open in Editor',
      '✅ OK'
    );

    if (choice === '📂 Open in Editor') {
      try {
        const fullPath = this.fileManager.getRelativePath(filePath);
        const doc = await vscode.workspace.openTextDocument(fullPath);
        await vscode.window.showTextDocument(doc);
        console.log('[ChatPanel] Opened file in editor:', filePath);
      } catch (error) {
        console.error('[ChatPanel] Failed to open file:', error);
      }
    }
  }

  /**
   * Handle file write request
   *
   * Creates or overwrites a file after user confirmation.
   *
   * @param response - File write response from agent
   * @private
   */
  private async handleFileWrite(response: Record<string, unknown>): Promise<void> {
    const filePath = response.file_path as string;
    const content = response.content as string;
    const sizeBytes = response.size_bytes as number;
    const message = response.message as string | undefined;

    if (!this.webviewView) {
      return;
    }

    console.log('[ChatPanel] File write requested:', filePath);

    // Ask user for confirmation
    const choice = await vscode.window.showInformationMessage(
      `Agent wants to write: ${filePath}`,
      {
        detail:
          message ||
          'The agent wants to create or modify this file. Do you want to proceed?',
      },
      '✅ Write File',
      '❌ Cancel'
    );

    if (choice === '✅ Write File') {
      try {
        await this.fileManager.writeFile(filePath, content);
        const fileSize = this.formatBytes(sizeBytes);

        console.log('[ChatPanel] File written successfully:', filePath);

        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content:
            `✅ **File written:** \`${filePath}\` (${fileSize})\n\n` +
            '```\n' +
            content +
            '\n```',
        });

        // Offer to open in editor
        const openChoice = await vscode.window.showInformationMessage(
          `File created: ${filePath}`,
          '📂 Open in Editor',
          '✅ OK'
        );

        if (openChoice === '📂 Open in Editor') {
          const doc = await vscode.workspace.openTextDocument(filePath);
          await vscode.window.showTextDocument(doc);
        }
      } catch (error) {
        console.error('[ChatPanel] Failed to write file:', error);
        this.webviewView.webview.postMessage({
          type: 'errorMessage',
          content: `❌ Failed to write file: ${error}`,
        });
      }
    } else {
      console.log('[ChatPanel] File write cancelled by user');
      this.webviewView.webview.postMessage({
        type: 'assistantMessage',
        content: '⚠️  File write cancelled.',
      });
    }
  }

  /**
   * Handle directory listing response
   *
   * Formats and displays a directory structure to the user.
   *
   * @param response - Files list response from agent
   * @private
   */
  private async handleFilesList(response: Record<string, unknown>): Promise<void> {
    const directory = response.directory as string;
    const entries = response.entries as Array<{
      name: string;
      type: 'file' | 'directory';
      size_bytes?: number;
      path: string;
    }>;

    if (!this.webviewView) {
      return;
    }

    console.log('[ChatPanel] Listing directory:', directory);

    let content = `📂 **Directory: \`${directory}\`**\n\n`;
    content += '| Type | Name | Size |\n';
    content += '|------|------|------|\n';

    for (const entry of entries) {
      const typeIcon = entry.type === 'directory' ? '📁' : '📄';
      const sizeStr =
        entry.size_bytes !== undefined
          ? this.formatBytes(entry.size_bytes)
          : '—';

      content += `| ${typeIcon} ${entry.type} | \`${entry.name}\` | ${sizeStr} |\n`;
    }

    this.webviewView.webview.postMessage({
      type: 'assistantMessage',
      content,
    });
  }

  /**
   * Handle file edit request
   *
   * Shows diff of changes before applying them to the file.
   *
   * @param response - Edit file response from agent
   * @private
   */
  private async handleEditFile(response: Record<string, unknown>): Promise<void> {
    const file = response.file as string;
    const newContent = response.content as string;

    if (!this.webviewView) {
      return;
    }

    console.log('[ChatPanel] File edit requested:', file);

    try {
      // Get old content for diff
      const oldContent = await this.fileManager.readFile(file);

      // Calculate diff
      const diffs = this.fileManager.calculateDiff(oldContent, newContent);
      const diffDisplay = this.fileManager.formatDiffForDisplay(file, diffs);

      // Show diff to user
      this.webviewView.webview.postMessage({
        type: 'assistantMessage',
        content: diffDisplay,
      });

      // Ask for confirmation
      const choice = await vscode.window.showInformationMessage(
        `Agent wants to edit: ${file}`,
        {
          detail: `${diffs.length} line(s) will be changed. Do you want to proceed?`,
        },
        '✅ Apply Changes',
        '❌ Cancel'
      );

      if (choice === '✅ Apply Changes') {
        await this.fileManager.writeFile(file, newContent);

        console.log('[ChatPanel] File edited successfully:', file);

        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content: `✅ **File updated:** \`${file}\` (${diffs.length} changes applied)`,
        });

        // Offer to open in editor
        const openChoice = await vscode.window.showInformationMessage(
          `File modified: ${file}`,
          '📂 Open in Editor',
          '✅ OK'
        );

        if (openChoice === '📂 Open in Editor') {
          const doc = await vscode.workspace.openTextDocument(file);
          await vscode.window.showTextDocument(doc);
        }
      } else {
        console.log('[ChatPanel] Edit cancelled by user');
        this.webviewView.webview.postMessage({
          type: 'assistantMessage',
          content: '⚠️  Edit cancelled.',
        });
      }
    } catch (error) {
      console.error('[ChatPanel] Error handling edit:', error);
      this.webviewView.webview.postMessage({
        type: 'errorMessage',
        content: `❌ Error: ${error}`,
      });
    }
  }

  /**
   * Generate the HTML content for the webview
   *
   * Creates a self-contained chat interface with:
   * - Message display area with Markdown rendering
   * - User input textarea
   * - Send button
   * - Code syntax highlighting with copy button
   *
   * @returns HTML string for the webview
   * @private
   */
  private getHtmlContent(): string {
    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Agent IDE Chat</title>
        
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }

          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            background-color: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            display: flex;
            flex-direction: column;
            height: 100vh;
            padding: 16px;
            gap: 12px;
          }

          h2 {
            font-size: 16px;
            font-weight: 600;
            margin-bottom: 8px;
            display: flex;
            align-items: center;
            gap: 8px;
          }

          #chatContainer {
            flex: 1;
            overflow-y: auto;
            padding-right: 8px;
            display: flex;
            flex-direction: column;
            gap: 12px;
          }

          #chatContainer::-webkit-scrollbar {
            width: 8px;
          }

          #chatContainer::-webkit-scrollbar-track {
            background: transparent;
          }

          #chatContainer::-webkit-scrollbar-thumb {
            background: var(--vscode-scrollbarSlider-background);
            border-radius: 4px;
          }

          #chatContainer::-webkit-scrollbar-thumb:hover {
            background: var(--vscode-scrollbarSlider-hoverBackground);
          }

          .message {
            padding: 12px;
            border-radius: 6px;
            line-height: 1.5;
            word-wrap: break-word;
            overflow-wrap: break-word;
          }

          .message p {
            margin-bottom: 8px;
          }

          .message p:last-child {
            margin-bottom: 0;
          }

          .userMessage {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border-radius: 8px;
            padding: 12px 16px;
            align-self: flex-end;
            max-width: 85%;
            word-break: break-word;
          }

          .assistantMessage {
            background-color: transparent;
            border-left: 3px solid var(--vscode-button-background);
            padding-left: 12px;
            margin-right: 20px;
          }

          .assistantMessage code {
            background: rgba(255, 255, 255, 0.1);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
            font-size: 0.9em;
          }

          .assistantMessage table {
            border-collapse: collapse;
            margin: 12px 0;
            width: 100%;
            font-size: 0.9em;
          }

          .assistantMessage table th,
          .assistantMessage table td {
            padding: 8px;
            text-align: left;
            border-bottom: 1px solid var(--vscode-panel-border);
          }

          .assistantMessage table th {
            background-color: var(--vscode-button-background);
            font-weight: 600;
          }

          .errorMessage {
            color: #ff6b6b;
            background-color: rgba(255, 107, 107, 0.1);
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
            padding-top: 8px;
            border-top: 1px solid var(--vscode-panel-border);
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

          textarea::placeholder {
            color: var(--vscode-input-placeholderForeground);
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

          button:active {
            opacity: 0.8;
          }

          /* Code block styling */
          .codeBlock {
            background: var(--vscode-editor-background);
            border: 1px solid var(--vscode-panel-border);
            border-radius: 4px;
            margin: 8px 0;
            overflow: hidden;
          }

          .codeBlockHeader {
            background: var(--vscode-editor-inlineValuesForeground);
            padding: 8px 12px;
            font-size: 11px;
            color: var(--vscode-descriptionForeground);
            display: flex;
            justify-content: space-between;
            align-items: center;
          }

          .codeBlockContent {
            padding: 12px;
            overflow-x: auto;
            font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
            font-size: 12px;
            color: var(--vscode-editor-foreground);
            white-space: pre-wrap;
            word-wrap: break-word;
          }

          .copyBtn {
            padding: 2px 8px;
            font-size: 11px;
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 2px;
            cursor: pointer;
          }

          .copyBtn:hover {
            background: var(--vscode-button-hoverBackground);
          }
        </style>
      </head>
      <body>
        <h2>🤖 Agent IDE Chat</h2>
        <div id="chatContainer"></div>
        <div class="inputContainer">
          <textarea
            id="msgInput"
            placeholder="Ask your agent something...\\n(Shift+Enter for new line)"
          ></textarea>
          <button id="sendBtn">Send</button>
        </div>

        <script>
          // ============================================
          // VS Code API Initialization
          // ============================================
          let vscode;
          try {
            vscode = acquireVsCodeApi();
            console.log('[Chat UI] VS Code API acquired');
          } catch (err) {
            console.error('[Chat UI] Failed to acquire VS Code API:', err);
            document.body.innerHTML = '<p style="color: red;">Error: Could not initialize VS Code API</p>';
          }

          // ============================================
          // DOM Elements
          // ============================================
          const chatDiv = document.getElementById('chatContainer');
          const inputBox = document.getElementById('msgInput');
          const sendButton = document.getElementById('sendBtn');

          console.log('[Chat UI] DOM ready:', {
            chatDiv: !!chatDiv,
            inputBox: !!inputBox,
            sendButton: !!sendButton,
          });

          // ============================================
          // Markdown & Code Block Parser
          // ============================================
          /**
           * Parse Markdown text and convert to HTML
           * Supports:
           * - Code blocks with syntax highlighting
           * - Bold (**text**)
           * - Italic (*text*)
           * - Inline code (\`text\`)
           * - Line breaks
           * - Tables
           */
          function parseMarkdown(text) {
            // Escape HTML special characters
            let html = text
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');

            const parts = [];
            const codeBlockRegex = /\`\`\`(\\w*)\\n([\\s\\S]*?)\`\`\`/g;
            let lastIndex = 0;
            let match;

            // Extract code blocks
            while ((match = codeBlockRegex.exec(html)) !== null) {
              if (match.index > lastIndex) {
                parts.push({
                  type: 'text',
                  content: html.substring(lastIndex, match.index),
                });
              }
              parts.push({
                type: 'code',
                language: match[1] || 'text',
                code: match[2],
              });
              lastIndex = match.index + match[0].length;
            }

            // Add remaining text
            if (lastIndex < html.length) {
              parts.push({
                type: 'text',
                content: html.substring(lastIndex),
              });
            }

            // Convert parts to HTML
            return parts
              .map((part) => {
                if (part.type === 'code') {
                  const lang = part.language || 'text';
                  const code = part.code.trim();
                  const blockId =
                    'code-' +
                    Date.now() +
                    '-' +
                    Math.random().toString(36).substr(2, 9);

                  return \`
                    <div class="codeBlock">
                      <div class="codeBlockHeader">
                        <span style="text-transform: capitalize;">\${lang}</span>
                        <button class="copyBtn" onclick="copyCode('\${blockId}')">
                          📋 Copy
                        </button>
                      </div>
                      <div class="codeBlockContent">
                        <code id="\${blockId}">\${code}</code>
                      </div>
                    </div>
                  \`;
                } else {
                  // Process Markdown in text
                  let content = part.content;

                  // Bold
                  content = content.replace(/\\*\\*(.*?)\\*\\*/g, '<strong>$1</strong>');

                  // Italic
                  content = content.replace(/\\*(.*?)\\*/g, '<em>$1</em>');

                  // Inline code
                  content = content.replace(
                    /\`([^\`]+)\`/g,
                    '<code style="background:rgba(255,255,255,0.1);padding:2px 6px;border-radius:3px;font-family:monospace;font-size:0.9em;">$1</code>'
                  );

                  // Line breaks
                  content = content.replace(/\\n/g, '<br>');

                  return (
                    '<p style="margin: 0 0 8px 0; line-height: 1.5;">' +
                    content +
                    '</p>'
                  );
                }
              })
              .join('');
          }

          // ============================================
          // Code Copy Handler
          // ============================================
          /**
           * Copy code block content to clipboard
           */
          function copyCode(elementId) {
            const codeElement = document.getElementById(elementId);
            if (!codeElement) return;

            const code = codeElement.textContent;
            navigator.clipboard
              .writeText(code)
              .then(() => {
                // Update button text
                const btn = event.target;
                const originalText = btn.textContent;
                btn.textContent = '✅ Copied!';
                setTimeout(() => {
                  btn.textContent = originalText;
                }, 2000);
              })
              .catch((err) => {
                console.error('Copy failed:', err);
              });
          }

          // ============================================
          // Message Display
          // ============================================
          /**
           * Add a message to the chat display
           */
          function addMessage(type, text) {
            const div = document.createElement('div');
            div.className = 'message ' + type;

            if (type === 'assistantMessage') {
              div.innerHTML = parseMarkdown(text);
            } else if (type === 'userMessage') {
              div.textContent = text;
            } else {
              div.innerHTML = parseMarkdown(text);
            }

            chatDiv.appendChild(div);
            // Auto-scroll to bottom
            chatDiv.scrollTop = chatDiv.scrollHeight;
          }

          // ============================================
          // User Input & Send
          // ============================================
          /**
           * Handle send button click
           */
          function handleSend() {
            const msg = inputBox.value.trim();

            if (!msg) {
              console.warn('[Chat UI] Empty message');
              return;
            }

            console.log('[Chat UI] Sending message:', msg.substring(0, 50) + '...');

            // Display user message
            addMessage('userMessage', msg);
            inputBox.value = '';
            inputBox.focus();

            // Post to extension
            if (vscode) {
              vscode.postMessage({
                type: 'send',
                text: msg,
              });
            } else {
              addMessage('errorMessage', '❌ ERROR: VS Code API not available');
            }
          }

          // ============================================
          // Event Listeners
          // ============================================
          sendButton.addEventListener('click', handleSend);

          // Enter to send, Shift+Enter for newline
          inputBox.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          });

          // ============================================
          // Extension Messages
          // ============================================
          window.addEventListener('message', (e) => {
            const msg = e.data;
            console.log('[Chat UI] Message from extension:', msg.type);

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

          console.log('[Chat UI] ✅ Chat interface ready!');
        </script>
      </body>
      </html>
    `;
  }

  /**
   * Format bytes to human-readable size
   *
   * @param bytes - Number of bytes
   * @returns Formatted size string (e.g., "1.5 KB")
   * @private
   */
  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}