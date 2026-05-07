import path from 'path';
const config = {
    projectRoot: process.env.FORTRAN_TEST_ROOT
        ?? path.resolve(__dirname, '../../../../NSTC'),
    testFiles: process.env.FORTRAN_TEST_FILES?.split(',').map(s => s.trim())
        ?? ['src/solver/io/IO_DATA.F90'],
    workspaceSymbols: process.env.FORTRAN_TEST_SYMBOLS?.split(',').map(s => s.trim())
        ?? ['MOD_CONFIG', 'MOD_KIND'],
};
export default config;
//# sourceMappingURL=fortran-test.config.js.map