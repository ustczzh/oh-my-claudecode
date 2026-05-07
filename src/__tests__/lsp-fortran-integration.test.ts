import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'path';
import { lspClientManager, disconnectAll, getAllServers } from '../tools/lsp/index.js';
import { lspTools } from '../tools/lsp-tools.js';

const NSTC_ROOT = process.env.NSTC_PROJECT_ROOT
  ?? path.resolve(__dirname, '../../../NSTC');
const TEST_FILE = path.join(NSTC_ROOT, 'src/solver/io/IO_DATA.F90');

const toolsByName = new Map(lspTools.map(t => [t.name, t]));

interface SymbolPos {
  name: string;
  line: number;      // 0-indexed (LSP protocol)
  character: number;  // 0-indexed
}

describe('LSP Fortran Integration - fortls on IO_DATA.F90', () => {
  let firstSymbol: SymbolPos | null = null;

  beforeAll(async () => {
    // Discover first symbol position for later tests
    await lspClientManager.runWithClientLease(TEST_FILE, async (client) => {
      const symbols = await client.documentSymbols(TEST_FILE);
      expect(symbols).not.toBeNull();
      expect(symbols!.length).toBeGreaterThan(0);

      const first = symbols![0];
      // DocumentSymbol has 'range', SymbolInformation has 'location'
      if ('range' in first && first.range) {
        firstSymbol = {
          name: first.name,
          line: first.range.start.line,
          character: first.range.start.character,
        };
      } else if ('location' in first) {
        firstSymbol = {
          name: first.name,
          line: first.location.range.start.line,
          character: first.location.range.start.character,
        };
      }
    });
  }, 60_000);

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
});
