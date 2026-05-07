import path from 'path';

/**
 * Fortran LSP 测试配置
 *
 * 通过环境变量覆盖（优先级更高）：
 *   FORTRAN_TEST_ROOT     - 项目根目录
 *   FORTRAN_TEST_FILES    - 测试文件列表（逗号分隔）
 *   FORTRAN_TEST_SYMBOLS  - workspace_symbols 查询符号（逗号分隔）
 *
 * 示例 vitest 配置（vitest.config.ts）：
 *   environmentGroup: {
 *     FORTRAN_TEST_ROOT: '/path/to/my-fortran-project',
 *     FORTRAN_TEST_FILES: 'src/main.f90,src/utils.f90',
 *     FORTRAN_TEST_SYMBOLS: 'my_module,my_function',
 *   }
 */
export interface FortranTestConfig {
  /** Fortran 项目根目录，fortls 将以此作为 workspace root */
  projectRoot: string;

  /**
   * 用于 LSP 测试的 Fortran 源文件，相对于 projectRoot 的路径。
   * 建议选择含有 module/subroutine 定义的文件以确保
   * document_symbols、hover、goto_definition 等测试有意义。
   *
   * 示例：['src/solver/io/IO_DATA.F90', 'src/solver/MODULE/MOD_CONFIG.F90']
   */
  testFiles: string[];

  /**
   * 用于 lsp_workspace_symbols 测试的符号名。
   * 这些符号必须存在于项目的 Fortran 源码中（通过 USE 语句引用的 module 名最可靠）。
   *
   * 示例：['MOD_CONFIG', 'MOD_KIND']
   */
  workspaceSymbols: string[];
}

const config: FortranTestConfig = {
  projectRoot: process.env.FORTRAN_TEST_ROOT
    ?? path.resolve(__dirname, '../../../../NSTC'),
  testFiles: process.env.FORTRAN_TEST_FILES?.split(',').map(s => s.trim())
    ?? ['src/solver/io/IO_DATA.F90'],
  workspaceSymbols: process.env.FORTRAN_TEST_SYMBOLS?.split(',').map(s => s.trim())
    ?? ['MOD_CONFIG', 'MOD_KIND'],
};
export default config;
