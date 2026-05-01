/**
 * Agent IDE - VS Code Extension
 * Main entry point for the extension
 *
 * This module handles:
 * - Extension activation and deactivation
 * - Webview provider registration
 * - Command registration
 */

import * as vscode from 'vscode';
import { ChatViewProvider } from './chatPanel';

/**
 * Activates the Agent IDE extension
 *
 * Called when the extension is activated. Initializes the chat provider
 * and registers necessary commands and event handlers.
 *
 * @param context - The extension context provided by VS Code
 */
export function activate(context: vscode.ExtensionContext): void {
  console.log('🚀 Agent IDE extension activating...');

  // Initialize the chat view provider
  const chatProvider = new ChatViewProvider(context);

  // Register the webview view provider for the chat panel
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      'agentChat',
      chatProvider,
      {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
      }
    )
  );

  // Register the "Open Chat" command
  const openChat = vscode.commands.registerCommand(
    'agent-ide.openChat',
    () => {
      vscode.commands.executeCommand('agentChat.focus');
    }
  );

  context.subscriptions.push(openChat);

  console.log('✅ Agent IDE extension activated successfully!');
}

/**
 * Deactivates the Agent IDE extension
 *
 * Called when the extension is deactivated. Perform cleanup operations here.
 */
export function deactivate(): void {
  console.log('👋 Agent IDE extension deactivating...');
}