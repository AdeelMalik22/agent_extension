/**
 * File Manager - Workspace File Operations
 *
 * Handles all file system operations within the workspace:
 * - Reading and writing files
 * - Directory listing
 * - Diff calculation and formatting
 * - Path resolution and security checks
 *
 * All operations are scoped to the workspace root for security.
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Represents a single file system operation
 */
export interface FileOperation {
  /** Type of operation: read, write, or list */
  action: 'read' | 'write' | 'list';

  /** Relative file path within workspace */
  filePath: string;

  /** Content to write (only used for write operations) */
  content?: string;
}

/**
 * Information about a single line difference
 */
export interface DiffLineInfo {
  /** Line number (1-indexed) */
  lineNumber: number;

  /** The old line content */
  oldLine: string;

  /** The new line content */
  newLine: string;
}

/**
 * Manages all file operations within the workspace
 *
 * Provides safe, scoped file access with path traversal protection
 * and proper error handling.
 */
export class FileManager {
  constructor(private workspaceRoot: string) {
    console.log('[FileManager] Initialized with root:', workspaceRoot);
  }

  /**
   * Read file content from disk
   *
   * @param filePath - Relative path from workspace root
   * @returns The file content as a string
   * @throws Error if file cannot be read or is outside workspace
   *
   * @example
   * ```typescript
   * const content = await fileManager.readFile('src/index.ts');
   * ```
   */
  async readFile(filePath: string): Promise<string> {
    try {
      const fullPath = this.resolvePath(filePath);
      console.log('[FileManager] 📖 Reading file:', filePath);

      const content = fs.readFileSync(fullPath, 'utf-8');
      console.log('[FileManager] ✅ File read successfully');

      return content;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[FileManager] ❌ Read failed:', message);
      throw new Error(`Failed to read file "${filePath}": ${message}`);
    }
  }

  /**
   * Write or overwrite file content
   *
   * Creates parent directories if they don't exist.
   *
   * @param filePath - Relative path from workspace root
   * @param content - Content to write
   * @throws Error if file cannot be written or is outside workspace
   *
   * @example
   * ```typescript
   * await fileManager.writeFile('src/new-file.ts', 'export const x = 1;');
   * ```
   */
  async writeFile(filePath: string, content: string): Promise<void> {
    try {
      const fullPath = this.resolvePath(filePath);
      const dir = path.dirname(fullPath);

      console.log('[FileManager] 📝 Writing file:', filePath);

      // Create parent directories if needed
      if (!fs.existsSync(dir)) {
        console.log('[FileManager] 📁 Creating directories:', dir);
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(fullPath, content, 'utf-8');
      console.log('[FileManager] ✅ File written successfully');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[FileManager] ❌ Write failed:', message);
      throw new Error(`Failed to write file "${filePath}": ${message}`);
    }
  }

  /**
   * List files and directories in a directory
   *
   * @param dirPath - Relative directory path (default: current directory)
   * @returns Array of entry names
   * @throws Error if directory cannot be read or is outside workspace
   *
   * @example
   * ```typescript
   * const entries = await fileManager.listFiles('src');
   * // Returns: ['index.ts', 'utils', 'types.ts', ...]
   * ```
   */
  async listFiles(dirPath: string = '.'): Promise<string[]> {
    try {
      const fullPath = this.resolvePath(dirPath);
      console.log('[FileManager] 📂 Listing directory:', dirPath);

      const entries = fs.readdirSync(fullPath);
      console.log('[FileManager] ✅ Listed', entries.length, 'entries');

      return entries;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[FileManager] ❌ List failed:', message);
      throw new Error(`Failed to list directory "${dirPath}": ${message}`);
    }
  }

  /**
   * Check if a file or directory exists
   *
   * @param filePath - Relative path to check
   * @returns true if the path exists, false otherwise
   *
   * @example
   * ```typescript
   * if (fileManager.fileExists('package.json')) {
   *   // Process Node.js project
   * }
   * ```
   */
  fileExists(filePath: string): boolean {
    try {
      const fullPath = this.resolvePath(filePath);
      return fs.existsSync(fullPath);
    } catch {
      return false;
    }
  }

  /**
   * Get relative path from workspace root
   *
   * Useful for displaying paths to the user.
   *
   * @param filePath - Absolute file path
   * @returns Relative path from workspace root
   *
   * @example
   * ```typescript
   * const rel = fileManager.getRelativePath('/home/user/project/src/index.ts');
   * // Returns: 'src/index.ts'
   * ```
   */
  getRelativePath(filePath: string): string {
    return path.relative(this.workspaceRoot, filePath);
  }

  /**
   * Resolve a relative path to absolute, with security checks
   *
   * Normalizes the path and verifies it's within the workspace root.
   * This prevents path traversal attacks.
   *
   * @param filePath - Relative path to resolve
   * @returns Absolute path within workspace
   * @throws Error if path is outside workspace root
   * @private
   */
  private resolvePath(filePath: string): string {
    const fullPath = path.join(this.workspaceRoot, filePath);
    const normalized = path.normalize(fullPath);
    const workspaceNormalized = path.normalize(this.workspaceRoot);

    // Security check: ensure path is within workspace
    if (!normalized.startsWith(workspaceNormalized)) {
      console.error('[FileManager] 🚫 Path traversal attempt detected');
      throw new Error(
        `Access denied: Path "${filePath}" is outside workspace root`
      );
    }

    return normalized;
  }

  /**
   * Calculate line-by-line differences between two versions
   *
   * Compares old and new content and returns information about
   * which lines changed.
   *
   * @param oldContent - Original content
   * @param newContent - Updated content
   * @returns Array of line differences
   *
   * @example
   * ```typescript
   * const diffs = fileManager.calculateDiff(old, new);
   * diffs.forEach(d => {
   *   console.log(`Line ${d.lineNumber}: "${d.oldLine}" → "${d.newLine}"`);
   * });
   * ```
   */
  calculateDiff(oldContent: string, newContent: string): DiffLineInfo[] {
    const oldLines = oldContent.split('\n');
    const newLines = newContent.split('\n');
    const diffs: DiffLineInfo[] = [];

    const maxLength = Math.max(oldLines.length, newLines.length);

    for (let i = 0; i < maxLength; i++) {
      const oldLine = oldLines[i] ?? '';
      const newLine = newLines[i] ?? '';

      if (oldLine !== newLine) {
        diffs.push({
          lineNumber: i + 1,
          oldLine,
          newLine,
        });
      }
    }

    console.log('[FileManager] 📊 Calculated', diffs.length, 'differences');
    return diffs;
  }

  /**
   * Format diff information for display to the user
   *
   * Creates a readable summary of changes with visual indicators.
   * Shows up to 10 diffs, indicates if there are more.
   *
   * @param filePath - The file path (for display)
   * @param diffs - Array of line differences
   * @returns Formatted string ready for display
   *
   * @example
   * ```typescript
   * const formatted = fileManager.formatDiffForDisplay('src/main.ts', diffs);
   * console.log(formatted);
   * // Output:
   * // 📝 Changes in src/main.ts:
   * // 
   * // Line 5:
   * //   ❌ const x = 10;
   * //   ✅ const x = 20;
   * ```
   */
  formatDiffForDisplay(filePath: string, diffs: DiffLineInfo[]): string {
    if (diffs.length === 0) {
      return '✅ No changes detected';
    }

    let output = `📝 Changes in \`${filePath}\`:\n\n`;

    // Display first 10 differences
    const displayDiffs = diffs.slice(0, 10);

    for (const diff of displayDiffs) {
      output += `**Line ${diff.lineNumber}:**\n`;

      if (diff.oldLine) {
        output += `  ❌ \`${diff.oldLine}\`\n`;
      }

      if (diff.newLine) {
        output += `  ✅ \`${diff.newLine}\`\n`;
      }

      output += '\n';
    }

    // Indicate if there are more changes
    if (diffs.length > 10) {
      output += `... and **${diffs.length - 10} more changes**\n`;
    }

    return output;
  }
}

/**
 * Get the root directory of the current workspace
 *
 * Returns the first workspace folder if available,
 * otherwise falls back to current working directory.
 *
 * @returns Absolute path to workspace root
 *
 * @example
 * ```typescript
 * const root = getWorkspaceRoot();
 * // Returns: '/home/user/my-project'
 * ```
 */
export function getWorkspaceRoot(): string {
  const folders = vscode.workspace.workspaceFolders;

  if (folders && folders.length > 0) {
    return folders[0].uri.fsPath;
  }

  return process.cwd();
}

/**
 * Get array of all currently open file paths
 *
 * Filters out untitled/unsaved documents.
 *
 * @returns Array of absolute file paths
 *
 * @example
 * ```typescript
 * const openFiles = getOpenFiles();
 * // Returns: ['/home/user/project/src/index.ts', '/home/user/project/README.md']
 * ```
 */
export function getOpenFiles(): string[] {
  return vscode.workspace.textDocuments
    .filter((doc) => !doc.isUntitled)
    .map((doc) => doc.fileName);
}

/**
 * Get the path of the currently active file
 *
 * @returns Absolute path to active file, or null if no file is active
 *
 * @example
 * ```typescript
 * const currentFile = getCurrentFile();
 * if (currentFile) {
 *   console.log(`Editing: ${currentFile}`);
 * }
 * ```
 */
export function getCurrentFile(): string | null {
  const editor = vscode.window.activeTextEditor;
  return editor?.document.fileName ?? null;
}

/**
 * Get the currently selected text in the active editor
 *
 * @returns Selected text string, empty string if nothing is selected
 *
 * @example
 * ```typescript
 * const selected = getSelectedText();
 * if (selected) {
 *   console.log(`Selected: ${selected}`);
 * } else {
 *   console.log('No text selected');
 * }
 * ```
 */
export function getSelectedText(): string {
  const editor = vscode.window.activeTextEditor;

  if (!editor) {
    return '';
  }

  return editor.document.getText(editor.selection);
}