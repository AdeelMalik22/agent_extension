import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";

export interface FileOperation {
  action: "read" | "write" | "list";
  filePath: string;
  content?: string;
}

export interface DiffLineInfo {
  lineNumber: number;
  oldLine: string;
  newLine: string;
}

export class FileManager {
  constructor(private workspaceRoot: string) {}

  /**
   * Read file content
   */
  async readFile(filePath: string): Promise<string> {
    try {
      const fullPath = this.resolvePath(filePath);
      const content = fs.readFileSync(fullPath, "utf-8");
      return content;
    } catch (error) {
      throw new Error(`Failed to read file: ${(error as Error).message}`);
    }
  }

  /**
   * Write or update file content
   */
  async writeFile(filePath: string, content: string): Promise<void> {
    try {
      const fullPath = this.resolvePath(filePath);
      const dir = path.dirname(fullPath);

      // Create directories if they don't exist
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(fullPath, content, "utf-8");
    } catch (error) {
      throw new Error(`Failed to write file: ${(error as Error).message}`);
    }
  }

  /**
   * List files in directory
   */
  async listFiles(dirPath: string = "."): Promise<string[]> {
    try {
      const fullPath = this.resolvePath(dirPath);
      const entries = fs.readdirSync(fullPath);
      return entries;
    } catch (error) {
      throw new Error(`Failed to list files: ${(error as Error).message}`);
    }
  }

  /**
   * Check if file exists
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
   */
  getRelativePath(filePath: string): string {
    return path.relative(this.workspaceRoot, filePath);
  }

  /**
   * Resolve path relative to workspace root
   */
  private resolvePath(filePath: string): string {
    const fullPath = path.join(this.workspaceRoot, filePath);
    const normalized = path.normalize(fullPath);

    // Security: prevent path traversal attacks
    if (!normalized.startsWith(path.normalize(this.workspaceRoot))) {
      throw new Error("Access denied: Path outside workspace root");
    }

    return normalized;
  }

  /**
   * Calculate diff between old and new content
   */
  calculateDiff(oldContent: string, newContent: string): DiffLineInfo[] {
    const oldLines = oldContent.split("\n");
    const newLines = newContent.split("\n");
    const diffs: DiffLineInfo[] = [];

    const maxLength = Math.max(oldLines.length, newLines.length);

    for (let i = 0; i < maxLength; i++) {
      const oldLine = oldLines[i] || "";
      const newLine = newLines[i] || "";

      if (oldLine !== newLine) {
        diffs.push({
          lineNumber: i + 1,
          oldLine,
          newLine,
        });
      }
    }

    return diffs;
  }

  /**
   * Format diff for display
   */
  formatDiffForDisplay(filePath: string, diffs: DiffLineInfo[]): string {
    if (diffs.length === 0) {
      return "No changes";
    }

    let output = `📝 Changes in ${filePath}:\n\n`;

    for (const diff of diffs.slice(0, 10)) {
      // Show first 10 diffs
      output += `Line ${diff.lineNumber}:\n`;
      if (diff.oldLine) {
        output += `  ❌ ${diff.oldLine}\n`;
      }
      if (diff.newLine) {
        output += `  ✅ ${diff.newLine}\n`;
      }
      output += "\n";
    }

    if (diffs.length > 10) {
      output += `... and ${diffs.length - 10} more changes\n`;
    }

    return output;
  }
}

/**
 * Get workspace root directory
 */
export function getWorkspaceRoot(): string {
  const folders = vscode.workspace.workspaceFolders;
  if (folders && folders.length > 0) {
    return folders[0].uri.fsPath;
  }
  return process.cwd();
}

/**
 * Get list of all open file paths
 */
export function getOpenFiles(): string[] {
  return vscode.workspace.textDocuments
    .filter((doc) => !doc.isUntitled)
    .map((doc) => doc.fileName);
}

/**
 * Get currently active file path
 */
export function getCurrentFile(): string | null {
  const editor = vscode.window.activeTextEditor;
  return editor?.document.fileName || null;
}

/**
 * Get selected text in current editor
 */
export function getSelectedText(): string {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {return "";}
  return editor.document.getText(editor.selection);
}
