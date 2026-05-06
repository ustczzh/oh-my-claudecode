#!/bin/bash
# patch-fortls.sh
# 将 fortls 支持补丁到 oh-my-claudecode 插件缓存
# 需要补丁 3 个位置：dist/ (2 files) + bridge/mcp-server.cjs
# 每次通过 /plugin 更新后需要重新运行此脚本

set -e

FORK_DIR="/home/zzh/Jobs/workspace/oh-my-claudecode"
CACHE_BASE="/home/zzh/.claude-remote/plugins/cache/omc/oh-my-claudecode"

# 查找最新版本
VERSION=$(ls "$CACHE_BASE" 2>/dev/null | sort -V | tail -1)
if [ -z "$VERSION" ]; then
    echo "ERROR: 未找到 oh-my-claudecode 插件缓存"
    exit 1
fi

TARGET="$CACHE_BASE/$VERSION"
BRIDGE="$TARGET/bridge/mcp-server.cjs"

echo "目标版本: $VERSION"
echo "Fork 目录: $FORK_DIR"

# 检查 fork 是否已构建
if [ ! -f "$FORK_DIR/dist/tools/lsp/servers.js" ]; then
    echo "ERROR: Fork 仓库未构建，请先运行: cd $FORK_DIR && npm run build"
    exit 1
fi

# 检查是否已包含 fortls
if grep -q "fortran" "$TARGET/dist/tools/lsp/servers.js" && grep -q "fortran" "$BRIDGE"; then
    echo "fortls 支持已存在，无需补丁"
    exit 0
fi

# 1. 复制 dist 文件
cp "$FORK_DIR/dist/tools/lsp/servers.js" "$TARGET/dist/tools/lsp/servers.js"
cp "$FORK_DIR/dist/tools/lsp/client.js" "$TARGET/dist/tools/lsp/client.js"

# 2. 补丁 bridge/mcp-server.cjs（MCP 工具实际加载的文件）
#    a. 在 LSP_SERVERS 的 verilog 条目后插入 fortran 条目
#    b. 在 getLanguageId 的 langMap 中添加 Fortran 映射
if ! grep -q "fortran" "$BRIDGE"; then
    # 插入 fortran LSP_SERVERS 条目
    sed -i '/installHint: "Download from https:\/\/github.com\/chipsalliance\/verible\/releases"/{
N
s/  }\n};/  },\n  fortran: {\n    name: "fortls (Fortran Language Server)",\n    command: "fortls",\n    args: [],\n    extensions: [".f", ".for", ".f90", ".f95", ".f03", ".f08",\n                 ".F", ".FOR", ".F90", ".F95"],\n    installHint: "pip install fortls (or: uv tool install fortls)"\n  }\n};/
}' "$BRIDGE"

    # 插入 getLanguageId fortran 映射
    sed -i 's/"cs": "csharp"/"cs": "csharp",\n      "f": "fortran",\n      "for": "fortran",\n      "f90": "fortran",\n      "f95": "fortran",\n      "f03": "fortran",\n      "f08": "fortran"/' "$BRIDGE"

    echo "✓ 已补丁 bridge/mcp-server.cjs"
fi

echo "✓ 已将 fortls 支持补丁到 $TARGET"
echo "  - dist/tools/lsp/servers.js"
echo "  - dist/tools/lsp/client.js"
echo "  - bridge/mcp-server.cjs"
echo ""
echo "请运行 /reload-plugins 或重启 Claude Code 以生效"
