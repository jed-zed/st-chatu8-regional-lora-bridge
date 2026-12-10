# FreeFuse SDXL 性能与缓存命中率优化说明

本文记录与[双角色缓存优化模板](../workflows/freefuse-dual-cache-optimized-api.template.json)和[三角色缓存优化模板](../workflows/freefuse-three-cache-optimized-api.template.json)配套的三层优化方案，用于在 ComfyUI 中提升多角色 FreeFuse SDXL 工作流的出图速度与跨提示词缓存命中率。

## 1. ComfyUI 启动参数（`--fp8_e4m3fn-unet` 与 `--cache-ram 2 6`）

- **`--fp8_e4m3fn-unet`**：将 SDXL UNet 权重显存占用从约 4.9 GB（FP16）压缩到约 2.5 GB，配合 8 GB 显存显卡的采样激活张量也能完全驻留显存，消除 PCIe 换页瓶颈；同时 FreeFuse bypass LoRA 仍保持较高精度（`FP16`/float）以维持人物细节。
- **`--cache-ram 2 6`**：ComfyUI 默认开启 `RAMPressureCache`，并将非活跃缓存阈值（`ram_inactive`）设为系统总内存的 100%（上限 128 GiB）。桌面系统可用内存几乎不可能大于等于总物理内存，导致每执行完一个节点就会清掉上一张图的非活跃缓存——切换角色、单双人模式或提示词后，底模、全局 LoRA 和角色 LoRA 需要反复重跑。配置 `--cache-ram 2 6` 后，可用内存高于 6 GiB 时会保留跨图非活跃缓存，仅在低于 2 GiB 时才会主动清理活跃缓存。

## 2. 绕开 `WeiLinPromptUI`（节点 `218`）的连坐失效

在基于 WeiLin 的工作流里，下游各 `FreeFuseLoRALoader` 以及负面提示词编码（节点 `153`）原本接在 `WeiLinPromptUI`（`218`）的 `model`（`[218, 3]`）和 `clip`（`[218, 2]`）输出上。由于 `218` 同时接收每张图都会变化的 `positive` 文本，按照 ComfyUI 基于完整祖先输入签名的缓存机制，只要修改一个正面提示词标签，所有下游角色 LoRA 和负面编码都会连带失效重算。

当确认 `218` 本次仅作原样透传（`positive` 与 `opt_text` 中均无 `<wlr:...>` 内联标签、`lora_str`/`temp_lora_str` 为空或不含 LoRA、`positive` 非带 LoRA 的 JSON 且未开启 `auto_random`）时，将下游的 `model`/`clip` 连线直接改接回 `218` 自己的上游 `opt_model`/`opt_clip`（即 `["193", 0]` 与 `["193", 1]`），`218` 只保留文本输出 `[218, 0]` 传给 `219`。这样仅在切换内联 `<wlr:...>` 时才回退原连线；普通剧情对话期间无论怎么改提示词，角色 LoRA、概念映射与负面编码都稳吃缓存。

## 3. `ComfyUI-FreeFuse` 节点与缓存改造

- **非采集步直通区域注意力**：已有区域 attention patch 时，非 `collect_step` 不再多算一遍无用 collector 输出再丢弃。
- **阶段一人脸检测复用**：`FreeFusePersonRegions` 在像素内容、模型、阈值与设备完全一致时，直接复用阶段一 lookahead 的人脸检测结果。
- **模块级 LoRA 内存 LRU 与解析去重**：`FreeFuseLoRALoader` 与 `FreeFuseLoRALoaderSimple` 共享按文件路径、纳秒 `mtime` 和字节大小分键的模块级 LRU 缓存（`FREEFUSE_LORA_CACHE_SIZE`，默认 `8`，设为 `0` 关闭），复用映射与转换后的补丁并隔离返回对象。

## 实测结果（8 GB Ampere 显卡，`1216×832`，36 步双 LoRA SDXL）

- **热机 FP16 对比 `--fp8_e4m3fn-unet`**：上游缓存条件相同下，中位耗时从 `80.32 秒` 降至 `35.12 秒`（提速 56.27%）。
- **四步跨场景缓存序列**（开启 `--cache-ram 2 6`、`218` 透传旁路与 LoRA LRU 缓存）：
  - `A1`（首次运行）：`47.33 秒`
  - `A2`（同角色仅改正面提示词）：`37.01 秒`，命中 `19` 个缓存节点（包含角色 LoRA `220/221/242/243`、`222` 与负面 `153`）
  - `B`（互换双角色顺序与 LoRA）：`40.43 秒`，命中 `14` 个缓存节点（底模、全局 LoRA 与负面编码继续复用）
  - `A3`（切回角色 A + 新正面提示词）：`34.94 秒`，仍完整保留切换前的 `19` 个缓存节点
