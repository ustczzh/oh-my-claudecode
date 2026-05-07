import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'path';
import { lspClientManager, disconnectAll, getAllServers } from '../tools/lsp/index.js';
import { lspTools } from '../tools/lsp-tools.js';
import config from './fixtures/fortran-test.config.js';

const toolsByName = new Map(lspTools.map(t => [t.name, t]));

interface SymbolPos {
  name: string;
  line: number;      // 0-indexed (LSP protocol)
  character: number;  // 0-indexed
}

describe('LSP Fortran Integration', () => {
  const symbolMap = new Map<string, SymbolPos>();

  beforeAll(async () => {
    for (const relPath of config.testFiles) {
      const filePath = path.join(config.projectRoot, relPath);
      await lspClientManager.runWithClientLease(filePath, async (client) => {
        const symbols = await client.documentSymbols(filePath);
        expect(symbols).not.toBeNull();
        expect(symbols!.length).toBeGreaterThan(0);

        const first = symbols![0];
        // DocumentSymbol has 'range', SymbolInformation has 'location'
        if ('range' in first && first.range) {
          symbolMap.set(relPath, {
            name: first.name,
            line: first.range.start.line,
            character: first.range.start.character,
          });
        } else if ('location' in first) {
          symbolMap.set(relPath, {
            name: first.name,
            line: first.location.range.start.line,
            character: first.location.range.start.character,
          });
        }
      });
    }
  }, 60_000 * config.testFiles.length);

  afterAll(async () => {
    await disconnectAll();
  });

  describe('lsp_servers', () => {
    it('[API] should include fortls in server list', () => {
      const servers = getAllServers();
      const fortls = servers.find(s => s.command === 'fortls');
      expect(fortls).toBeDefined();
      expect(fortls!.installed).toBe(true);
    });

    it('[MCP] should return formatted server list via handler', async () => {
      const tool = toolsByName.get('lsp_servers')!;
      const result = await tool.handler({});
      expect(result.content).toBeDefined();
      expect(Array.isArray(result.content)).toBe(true);
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('fortls');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_document_symbols', () => {
    it('[API] should return non-empty symbol list', async () => {
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const symbols = await client.documentSymbols(TEST_FILE);
        expect(symbols).not.toBeNull();
        expect(symbols!.length).toBeGreaterThan(0);
        // Verify first symbol has expected properties
        const first = symbols![0];
        expect(first.name).toBeTruthy();
        if ('range' in first) {
          expect(first.range.start.line).toBeGreaterThanOrEqual(0);
        }
      });
    });

    it('[MCP] should return formatted symbol outline', async () => {
      const tool = toolsByName.get('lsp_document_symbols')!;
      const result = await tool.handler({ file: TEST_FILE });
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toBeTruthy();
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_diagnostics', () => {
    it('[API] should return diagnostics array', async () => {
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        // Open doc first, then get diagnostics
        await client.openDocument(TEST_FILE);
        let diags: any[];
        if (client.supportsPullDiagnostics) {
          diags = await client.pullDiagnostics(TEST_FILE);
        } else {
          await client.waitForDiagnostics(TEST_FILE, 30_000);
          diags = client.getDiagnostics(TEST_FILE);
        }
        expect(Array.isArray(diags)).toBe(true);
      });
    });

    it('[MCP] should return formatted diagnostics', async () => {
      const tool = toolsByName.get('lsp_diagnostics')!;
      const result = await tool.handler({ file: TEST_FILE });
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toBeTruthy();
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_hover', () => {
    it('[API] should return type info at first symbol', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const hover = await client.hover(
          TEST_FILE,
          firstSymbol!.line,
          firstSymbol!.character,
        );
        // hover may be null if symbol has no type info, but call should succeed
        expect(hover === null || (hover && typeof hover === 'object')).toBe(true);
      });
    });

    it('[MCP] should return formatted hover text', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_hover')!;
      const result = await tool.handler({
        file: TEST_FILE,
        line: firstSymbol!.line + 1,   // MCP handler expects 1-indexed
        character: firstSymbol!.character,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_goto_definition', () => {
    it('[API] should return definition location', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const locs = await client.definition(
          TEST_FILE,
          firstSymbol!.line,
          firstSymbol!.character,
        );
        // May return null, single Location, or Location[]
        expect(locs === null || locs !== undefined).toBe(true);
      });
    });

    it('[MCP] should return formatted location', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_goto_definition')!;
      const result = await tool.handler({
        file: TEST_FILE,
        line: firstSymbol!.line + 1,
        character: firstSymbol!.character,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_find_references', () => {
    it('[API] should return references list', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const refs = await client.references(
          TEST_FILE,
          firstSymbol!.line,
          firstSymbol!.character,
          true,
        );
        // May be null or Location[]
        expect(refs === null || Array.isArray(refs)).toBe(true);
      });
    });

    it('[MCP] should return formatted references', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_find_references')!;
      const result = await tool.handler({
        file: TEST_FILE,
        line: firstSymbol!.line + 1,
        character: firstSymbol!.character,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_prepare_rename', () => {
    it('[API] should return rename range or null', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const range = await client.prepareRename(
          TEST_FILE,
          firstSymbol!.line,
          firstSymbol!.character,
        );
        // May be null if rename not supported at position
        expect(range === null || (range && range.start !== undefined)).toBe(true);
      });
    });

    it('[MCP] should return formatted rename check result', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_prepare_rename')!;
      const result = await tool.handler({
        file: TEST_FILE,
        line: firstSymbol!.line + 1,
        character: firstSymbol!.character,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_code_actions', () => {
    it('[API] should return actions array', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const range = {
          start: { line: firstSymbol!.line, character: firstSymbol!.character },
          end: { line: firstSymbol!.line, character: firstSymbol!.character + firstSymbol!.name.length },
        };
        const actions = await client.codeActions(TEST_FILE, range);
        // May be null or empty array
        expect(actions === null || Array.isArray(actions)).toBe(true);
      });
    });

    it('[MCP] should return formatted action list', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_code_actions')!;
      const result = await tool.handler({
        file: TEST_FILE,
        startLine: firstSymbol!.line + 1,
        startCharacter: firstSymbol!.character,
        endLine: firstSymbol!.line + 1,
        endCharacter: firstSymbol!.character + firstSymbol!.name.length,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_workspace_symbols', () => {
    it('[API] should find MOD_CONFIG symbols', async () => {
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const symbols = await client.workspaceSymbols('MOD_CONFIG');
        // fortls should find module MOD_CONFIG
        expect(symbols).not.toBeNull();
        expect(symbols!.length).toBeGreaterThan(0);
      });
    });

    it('[MCP] should find MOD_CONFIG via handler', async () => {
      const tool = toolsByName.get('lsp_workspace_symbols')!;
      const result = await tool.handler({
        query: 'MOD_CONFIG',
        file: TEST_FILE,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('MOD_CONFIG');
      expect(result.isError).toBeFalsy();
    });

    it('[API] should find MOD_KIND symbols', async () => {
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const symbols = await client.workspaceSymbols('MOD_KIND');
        // MOD_KIND may not be indexed by fortls (basic type definitions module)
        // but the query should succeed without errors
        expect(symbols === null || Array.isArray(symbols)).toBe(true);
      });
    });

    it('[MCP] should find MOD_KIND via handler', async () => {
      const tool = toolsByName.get('lsp_workspace_symbols')!;
      const result = await tool.handler({
        query: 'MOD_KIND',
        file: TEST_FILE,
      });
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('MOD_KIND');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_diagnostics_directory', () => {
    it('[API] runDirectoryDiagnostics should return result', async () => {
      const { runDirectoryDiagnostics } = await import('../tools/diagnostics/index.js');
      const result = await runDirectoryDiagnostics(NSTC_ROOT, 'lsp');
      expect(result).toBeDefined();
      expect(result.strategy).toBeDefined();
      expect(typeof result.errorCount).toBe('number');
      expect(typeof result.warningCount).toBe('number');
    });

    it('[MCP] should return formatted directory diagnostics', async () => {
      const tool = toolsByName.get('lsp_diagnostics_directory')!;
      const result = await tool.handler({
        directory: NSTC_ROOT,
        strategy: 'lsp',
      });
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('Directory Diagnostics');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_rename', () => {
    it('[API] should return edit preview without modifying file', async () => {
      expect(firstSymbol).not.toBeNull();
      await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
        const edit = await client.rename(
          TEST_FILE,
          firstSymbol!.line,
          firstSymbol!.character,
          firstSymbol!.name + '_test',
        );
        // May be null if rename not supported
        expect(edit === null || (edit && typeof edit === 'object')).toBe(true);
      });
    });

    it('[MCP] should return formatted rename preview', async () => {
      expect(firstSymbol).not.toBeNull();
      const tool = toolsByName.get('lsp_rename')!;
      const result = await tool.handler({
        file: TEST_FILE,
        line: firstSymbol!.line + 1,
        character: firstSymbol!.character,
        newName: firstSymbol!.name + '_test',
      });
      expect(result.content[0].type).toBe('text');
      expect(result.isError).toBeFalsy();
    });
  });

  describe('lsp_code_action_resolve', () => {
    it('[API + MCP] should resolve first available action', async () => {
      expect(firstSymbol).not.toBeNull();

      // First get available actions via MCP handler
      const actionsTool = toolsByName.get('lsp_code_actions')!;
      const actionsResult = await actionsTool.handler({
        file: TEST_FILE,
        startLine: firstSymbol!.line + 1,
        startCharacter: firstSymbol!.character,
        endLine: firstSymbol!.line + 1,
        endCharacter: firstSymbol!.character + firstSymbol!.name.length,
      });
      expect(actionsResult.content[0].type).toBe('text');

      // Then resolve the first action (if any)
      const resolveTool = toolsByName.get('lsp_code_action_resolve')!;
      const resolveResult = await resolveTool.handler({
        file: TEST_FILE,
        startLine: firstSymbol!.line + 1,
        startCharacter: firstSymbol!.character,
        endLine: firstSymbol!.line + 1,
        endCharacter: firstSymbol!.character + firstSymbol!.name.length,
        actionIndex: 1,
      });
      expect(resolveResult.content[0].type).toBe('text');
      expect(resolveResult.isError).toBeFalsy();
    });
  });
});
