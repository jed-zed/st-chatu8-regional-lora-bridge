# st-chatu8 多角色区域 LoRA 桥接

> 开发中。本项目当前只在隔离 Testbed 中构建，尚未连接或修改正在使用的 SillyTavern。

本项目是智绘姬 `st-chatu8` 的独立伴生桥接，用于在调用兼容的 ComfyUI 区域工作流前，规划并校验最多四个角色各自的提示词、负面提示词、LoRA、位置和互动关系。

## 当前范围

- 角色与服装 LoRA 归属于各自 Role Slot，不再全局混载。
- 全局画风 LoRA 继续单独处理。
- 支持一至四个 Role Slot，也允许同一个角色预设出现多次。
- 表达二至四人的有方向互动关系。
- 在智绘姬原图片元数据之外保存可重放的隐藏计划。
- 只通过小而可审查的 Controlled Patch 接入兼容 Testbed。
- 生图前校验带版本的 Workflow Contract。

## 仓库边界

公开仓库只包含原创桥接模块、测试、Controlled Patch 工具、文档和脱敏工作流模板。不会重新发布上游 `st-chatu8` 源码，也不会提交本地 SillyTavern 数据、API 凭据、角色预设、LoRA 文件名、私人提示词、日志或验收图片。

仓库中的 MIT License 只覆盖本项目原创文件，不覆盖作为外部依赖的上游智绘姬代码。

## 开发规则

- 开发期间不修改当前正在使用的智绘姬。
- 集成测试只在独立私有 Testbed 中进行，初始基线固定为 `8e9f436`。
- `main` 必须保持可测试；功能开发通过独立分支和 CI。
- 不发布任何 GitHub Release，也不打包上游智绘姬。
- 合并到现用安装前必须重新备份、提交 Testbed 验收报告并获得用户明确批准。

工作流仍在优化，因此当前先实现与工作流无关的 Regional Plan Module；只有 Workflow Contract 冻结后才编写具体 Adapter。

受控安装、更新和回滚命令见 [docs/controlled-update.zh-CN.md](docs/controlled-update.zh-CN.md)。

[FreeFuse 工作流模板目录](workflows/README.md)包含旧版三区随人分区模板、新版[双角色缓存优化模板](workflows/freefuse-dual-cache-optimized-api.template.json)以及[三角色缓存优化模板](workflows/freefuse-three-cache-optimized-api.template.json)，配套的 FP8、`--cache-ram` 阈值与 `218` 旁路优化说明见[性能与缓存命中率优化文档](docs/freefuse-performance-and-caching.zh-CN.md)。
