/**
 * Agent Context Manager
 *
 * Collects and structures the current workspace context to send to the agent.
 * This includes information about open files, current selection, and workspace details.
 */

import * as vscode from 'vscode';
import {
  getWorkspaceRoot,
  getOpenFiles,
  getCurrentFile,
  getSelectedText,
} from './fileManager';

/**
 * Structure representing the agent's execution context
 *
 * This is sent with every message to the agent to provide awareness of
 * the current workspace state.
 */
export interface AgentContext {
  /** Absolute path to the workspace root directory */
  workspace_root: string;

  /** Display name of the workspace */
  workspace_name: string;

  /** Path to the currently active file (null if no file is open) */
  current_file: string | null;

  /** Array of all open file paths in the editor */
  open_files: string[];

  /** Currently selected text in the active editor */
  selected_text: string;

  /** (Optional) Full content of the currently active file */
  full_file_content?: string;
}

/**
 * Gathers the current workspace context
 *
 * Collects information about:
 * - The workspace root directory
 * - The workspace name
 * - Currently active file
 * - All open files
 * - Selected text in the current editor
 * - Full content of the current file
 *
 * @returns Object containing the complete current context
 *
 * @example
 * ```typescript
 * const context = getContext();
 * console.log(`Working in: ${context.workspace_name}`);
 * console.log(`Current file: ${context.current_file}`);
 * ```
 */
export function getContext(): AgentContext {
  const editor = vscode.window.activeTextEditor;
  const workspaceRoot = getWorkspaceRoot();
  const openFiles = getOpenFiles();
  const currentFile = getCurrentFile();
  const selectedText = getSelectedText();

  // Get full file content if editor is active
  const fullFileContent = editor?.document.getText();

  return {
    workspace_root: workspaceRoot,
    workspace_name: vscode.workspace.name || 'untitled',
    current_file: currentFile,
    open_files: openFiles,
    selected_text: selectedText,
    full_file_content: fullFileContent,
  };
}