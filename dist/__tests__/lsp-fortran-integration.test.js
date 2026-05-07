import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'path';
import { lspClientManager, disconnectAll, getAllServers } from '../tools/lsp/index.js';
import { lspTools } from '../tools/lsp-tools.js';
import config from './fixtures/fortran-test.config.js';
const toolsByName = new Map(lspTools.map(t => [t.name, t]));
describe('LSP Fortran Integration', () => {
    const symbolMap = new Map();
    beforeAll(async () => {
        for (const relPath of config.testFiles) {
            const filePath = path.join(config.projectRoot, relPath);
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const symbols = await client.documentSymbols(filePath);
                expect(symbols).not.toBeNull();
                expect(symbols.length).toBeGreaterThan(0);
                const first = symbols[0];
                // DocumentSymbol has 'range', SymbolInformation has 'location'
                if ('range' in first && first.range) {
                    symbolMap.set(relPath, {
                        name: first.name,
                        line: first.range.start.line,
                        character: first.range.start.character,
                    });
                }
                else if ('location' in first) {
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
            expect(fortls.installed).toBe(true);
        });
        it('[MCP] should return formatted server list via handler', async () => {
            const tool = toolsByName.get('lsp_servers');
            const result = await tool.handler({});
            expect(result.content).toBeDefined();
            expect(Array.isArray(result.content)).toBe(true);
            expect(result.content[0].type).toBe('text');
            expect(result.content[0].text).toContain('fortls');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_document_symbols', () => {
        it.each(config.testFiles)('[API] should return non-empty symbol list for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const symbols = await client.documentSymbols(filePath);
                expect(symbols).not.toBeNull();
                expect(symbols.length).toBeGreaterThan(0);
                const first = symbols[0];
                expect(first.name).toBeTruthy();
                if ('range' in first) {
                    expect(first.range.start.line).toBeGreaterThanOrEqual(0);
                }
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted symbol outline for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const tool = toolsByName.get('lsp_document_symbols');
            const result = await tool.handler({ file: filePath });
            expect(result.content[0].type).toBe('text');
            expect(result.content[0].text).toBeTruthy();
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_diagnostics', () => {
        it.each(config.testFiles)('[API] should return diagnostics array for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                await client.openDocument(filePath);
                let diags;
                if (client.supportsPullDiagnostics) {
                    diags = await client.pullDiagnostics(filePath);
                }
                else {
                    await client.waitForDiagnostics(filePath, 30_000);
                    diags = client.getDiagnostics(filePath);
                }
                expect(Array.isArray(diags)).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted diagnostics for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const tool = toolsByName.get('lsp_diagnostics');
            const result = await tool.handler({ file: filePath });
            expect(result.content[0].type).toBe('text');
            expect(result.content[0].text).toBeTruthy();
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_hover', () => {
        it.each(config.testFiles)('[API] should return type info at first symbol for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const hover = await client.hover(filePath, sym.line, sym.character);
                // hover may be null if symbol has no type info, but call should succeed
                expect(hover === null || (hover && typeof hover === 'object')).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted hover text for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_hover');
            const result = await tool.handler({
                file: filePath,
                line: sym.line + 1, // MCP handler expects 1-indexed
                character: sym.character,
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_goto_definition', () => {
        it.each(config.testFiles)('[API] should return definition location for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const locs = await client.definition(filePath, sym.line, sym.character);
                // May return null, single Location, or Location[]
                expect(locs === null || locs !== undefined).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted location for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_goto_definition');
            const result = await tool.handler({
                file: filePath,
                line: sym.line + 1,
                character: sym.character,
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_find_references', () => {
        it.each(config.testFiles)('[API] should return references list for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const refs = await client.references(filePath, sym.line, sym.character, true);
                // May be null or Location[]
                expect(refs === null || Array.isArray(refs)).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted references for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_find_references');
            const result = await tool.handler({
                file: filePath,
                line: sym.line + 1,
                character: sym.character,
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_prepare_rename', () => {
        it.each(config.testFiles)('[API] should return rename range or null for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const range = await client.prepareRename(filePath, sym.line, sym.character);
                // May be null if rename not supported at position
                expect(range === null || (range && range.start !== undefined)).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted rename check result for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_prepare_rename');
            const result = await tool.handler({
                file: filePath,
                line: sym.line + 1,
                character: sym.character,
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_code_actions', () => {
        it.each(config.testFiles)('[API] should return actions array for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const range = {
                    start: { line: sym.line, character: sym.character },
                    end: { line: sym.line, character: sym.character + sym.name.length },
                };
                const actions = await client.codeActions(filePath, range);
                // May be null or empty array
                expect(actions === null || Array.isArray(actions)).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted action list for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_code_actions');
            const result = await tool.handler({
                file: filePath,
                startLine: sym.line + 1,
                startCharacter: sym.character,
                endLine: sym.line + 1,
                endCharacter: sym.character + sym.name.length,
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_workspace_symbols', () => {
        it.each(config.testFiles)('[API] should find workspace symbols via %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                for (const symbol of config.workspaceSymbols) {
                    const symbols = await client.workspaceSymbols(symbol);
                    if (symbols && symbols.length > 0) {
                        expect(symbols[0].name).toBeTruthy();
                        return;
                    }
                }
                const symbols = await client.workspaceSymbols(config.workspaceSymbols[0]);
                expect(symbols === null || Array.isArray(symbols)).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should find workspace symbols via %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const tool = toolsByName.get('lsp_workspace_symbols');
            for (const symbol of config.workspaceSymbols) {
                const result = await tool.handler({ query: symbol, file: filePath });
                expect(result.content[0].type).toBe('text');
                expect(result.isError).toBeFalsy();
            }
        });
    });
    describe('lsp_diagnostics_directory', () => {
        it('[API] runDirectoryDiagnostics should return result', async () => {
            const { runDirectoryDiagnostics } = await import('../tools/diagnostics/index.js');
            const result = await runDirectoryDiagnostics(config.projectRoot, 'lsp');
            expect(result).toBeDefined();
            expect(result.strategy).toBeDefined();
            expect(typeof result.errorCount).toBe('number');
            expect(typeof result.warningCount).toBe('number');
        });
        it('[MCP] should return formatted directory diagnostics', async () => {
            const tool = toolsByName.get('lsp_diagnostics_directory');
            const result = await tool.handler({
                directory: config.projectRoot,
                strategy: 'lsp',
            });
            expect(result.content[0].type).toBe('text');
            expect(result.content[0].text).toContain('Directory Diagnostics');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_rename', () => {
        it.each(config.testFiles)('[API] should return edit preview without modifying file for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            await lspClientManager.runWithClientLease(filePath, async (client) => {
                const edit = await client.rename(filePath, sym.line, sym.character, sym.name + '_test');
                // May be null if rename not supported
                expect(edit === null || (edit && typeof edit === 'object')).toBe(true);
            });
        });
        it.each(config.testFiles)('[MCP] should return formatted rename preview for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            const tool = toolsByName.get('lsp_rename');
            const result = await tool.handler({
                file: filePath,
                line: sym.line + 1,
                character: sym.character,
                newName: sym.name + '_test',
            });
            expect(result.content[0].type).toBe('text');
            expect(result.isError).toBeFalsy();
        });
    });
    describe('lsp_code_action_resolve', () => {
        it.each(config.testFiles)('[API + MCP] should resolve first available action for %s', async (relPath) => {
            const filePath = path.join(config.projectRoot, relPath);
            const sym = symbolMap.get(relPath);
            expect(sym).toBeDefined();
            // First get available actions via MCP handler
            const actionsTool = toolsByName.get('lsp_code_actions');
            const actionsResult = await actionsTool.handler({
                file: filePath,
                startLine: sym.line + 1,
                startCharacter: sym.character,
                endLine: sym.line + 1,
                endCharacter: sym.character + sym.name.length,
            });
            expect(actionsResult.content[0].type).toBe('text');
            // Then resolve the first action (if any)
            const resolveTool = toolsByName.get('lsp_code_action_resolve');
            const resolveResult = await resolveTool.handler({
                file: filePath,
                startLine: sym.line + 1,
                startCharacter: sym.character,
                endLine: sym.line + 1,
                endCharacter: sym.character + sym.name.length,
                actionIndex: 1,
            });
            expect(resolveResult.content[0].type).toBe('text');
            expect(resolveResult.isError).toBeFalsy();
        });
    });
});
//# sourceMappingURL=lsp-fortran-integration.test.js.map