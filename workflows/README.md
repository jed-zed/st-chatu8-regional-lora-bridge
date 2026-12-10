本[文档目录](.)提供三份脱敏的 ComfyUI API 工作流模板：

1. [三区随人分区模板](freefuse-three-region-api.template.json)：归档自旧版酒馆智绘姬的三角色 68 节点固定模板（139 条连线）。
2. [双角色缓存优化模板](freefuse-dual-cache-optimized-api.template.json)：基于 `FreeFuseAnchoredRegions` + `FreeFusePersonRegions` 随人分区的双角色模板，并应用了 `WeiLinPromptUI`（`218`）透传旁路——所有下游 `model`/`clip`（含 `153`、`165`、`220`、`242`、`224.retry_lookahead_model` 与 `277.clip`）直接绕过 `218` 接回共享链末端 `["193", 0]` / `["193", 1]`，`218` 仅输出文本 `[218, 0]` 给 `219`。详细原理解析与实测数据见[性能与缓存优化说明](../docs/freefuse-performance-and-caching.zh-CN.md)。
3. [三角色缓存优化模板](freefuse-three-cache-optimized-api.template.json)：基于 `FreeFuseLayoutSketch`（`274` + `VAEEncode` `275`、`start_step: 5`）、窄中缝 `12/64` `FreeFuseMaskReassemble`、`retry_min_faces: 3` / `retry_max: 2` 与 `FreeFusePersonRegions` 的 37 节点三角色随人分区模板，同样应用了 `218` 透传旁路，将全部 8 处下游 `model`/`clip` 连线直接接回 `["193", 0]` / `["193", 1]`。

# FreeFuse 三区随人分区

[三区工作流模板](freefuse-three-region-api.template.json)来自旧版酒馆智绘姬。公开副本保留 68 个节点、139 条连线、采样设置和三个角色的分区顺序。四个全局 LoRA 文件名与内置画风提示词已参数化。

三个角色分别占用 `char_a`、`char_b`、`char_c`。各自的角色 LoRA 和概念提示词进入 FreeFuse 的采样与遮罩链路。全局画风、对比度、亮度和饱和度 LoRA 由独立的共享链处理。遮罩重组按 `00:char_a`、`01:char_b`、`02:char_c` 排列。

## 双角色缓存优化模板说明

[双角色缓存优化模板](freefuse-dual-cache-optimized-api.template.json)使用随人分区节点（`FreeFuseAnchoredRegions`、`FreeFusePersonRegions`、`FreeFuseRoleTextEncode`），固定占位符如下（相比三区模板，仅使用 `A`/`B` 两组角色占位符）：

| 占位符 | 本地值 |
| --- | --- |
| `%MODEL_NAME%` | SDXL checkpoint |
| `%FREEFUSE_CHAR_A_LORA%`、`%FREEFUSE_CHAR_B_LORA%` | 双角色的 LoRA |
| `%FREEFUSE_CHAR_A_PROMPT%`、`%FREEFUSE_CHAR_B_PROMPT%` | 双角色各自的概念提示词 |
| `%GLOBAL_STYLE_LORA%`、`%GLOBAL_CONTRAST_LORA%`、`%GLOBAL_BRIGHTNESS_LORA%`、`%GLOBAL_SATURATION_LORA%` | 四枚共享 LoRA，依原图顺序应用 |
| `%GLOBAL_STYLE_PROMPT%`、`%prompt%`、`%negative_prompt%` | 画风词、正面提示词与负面提示词。当不使用 `<wlr:...>` 内联 LoRA 时，`218` 透传旁路可保持角色 LoRA 与负面编码跨提示词缓存命中。 |
| `%width%`、`%height%`、`%seed%`、`%steps%`、`%cfg_scale%` | JSON 数字。第二阶段从第 10 步开始，采样步数须大于 10。 |
| `%sampler_name%`、`%scheduler%` | 本机 ComfyUI 支持的字符串选项 |

## 三角色缓存优化模板说明

[三角色缓存优化模板](freefuse-three-cache-optimized-api.template.json)为 37 节点三角色 follow 架构：使用 `FreeFuseLayoutSketch`（`274` + `275`、`start_step: 5`）、窄中缝 `12/64` 条带 `FreeFuseMaskReassemble`、`retry_min_faces: 3` / `retry_max: 2`，以及阶段二/一两条反向 `FreeFuseLoRALoader` 链（`220/221/259` 与 `268/269/270`）。其中 `153.clip`、`165.clip`、`220.model`/`clip`、`268.model`/`clip`、`224.retry_lookahead_model` 与 `277.clip` 共 8 处连线全部绕开 `218` 直接接回 `["193", 0]` / `["193", 1]`。建议搭配 `1344x896` 等 3:2 SDXL 分辨率以避免外侧人物头肩被裁切。

| 占位符 | 本地值 |
| --- | --- |
| `%MODEL_NAME%` | SDXL checkpoint |
| `%FREEFUSE_CHAR_A_LORA%`、`%FREEFUSE_CHAR_B_LORA%`、`%FREEFUSE_CHAR_C_LORA%` | 三位角色的 LoRA |
| `%FREEFUSE_CHAR_A_PROMPT%`、`%FREEFUSE_CHAR_B_PROMPT%`、`%FREEFUSE_CHAR_C_PROMPT%` | 三位角色各自的概念提示词 |
| `%GLOBAL_STYLE_LORA%`、`%GLOBAL_CONTRAST_LORA%`、`%GLOBAL_BRIGHTNESS_LORA%`、`%GLOBAL_SATURATION_LORA%` | 四枚共享 LoRA，依原图顺序应用 |
| `%GLOBAL_STYLE_PROMPT%`、`%prompt%`、`%negative_prompt%` | 画风词、正面提示词与负面提示词。当不使用 `<wlr:...>` 内联 LoRA 时，`218` 透传旁路可保持 6 个角色 LoRA 节点与负面编码跨提示词缓存命中。 |
| `%width%`、`%height%`、`%seed%`、`%steps%`、`%cfg_scale%` | JSON 数字。第二阶段从第 10 步开始，采样步数须大于 10。 |
| `%sampler_name%`、`%scheduler%` | 本机 ComfyUI 支持的字符串选项 |

## 使用三区模板

这个文件使用 ComfyUI API 工作流格式。运行环境需要 WeiLinPromptUI、Comfyroll 的 `CR Seed`、pysssss 的 `StringFunction`，以及提供图中全部节点类型的 FreeFuse 版本。特别检查 `FreeFuseMaskBankFromImages`、`FreeFuseMaskReassemble` 和 `FreeFuseTokenPositions`。

在本地填写占位符后，把得到的图交给使用 ComfyUI API 工作流的客户端。模型名使用本机 ComfyUI 节点提供的选项。

| 占位符 | 本地值 |
| --- | --- |
| `%MODEL_NAME%` | SDXL checkpoint |
| `%FREEFUSE_CHAR_A_LORA%`、`%FREEFUSE_CHAR_B_LORA%`、`%FREEFUSE_CHAR_C_LORA%` | 各角色的 LoRA |
| `%FREEFUSE_CHAR_A_PROMPT%`、`%FREEFUSE_CHAR_B_PROMPT%`、`%FREEFUSE_CHAR_C_PROMPT%` | 各角色不同的概念提示词 |
| `%GLOBAL_STYLE_LORA%`、`%GLOBAL_CONTRAST_LORA%`、`%GLOBAL_BRIGHTNESS_LORA%`、`%GLOBAL_SATURATION_LORA%` | 四枚共享 LoRA，依原图顺序应用 |
| `%GLOBAL_STYLE_PROMPT%`、`%prompt%`、`%negative_prompt%` | 画风词、场景与三组角色概念、负面提示词。画风词可为空字符串。 |
| `%width%`、`%height%`、`%seed%`、`%steps%`、`%cfg_scale%` | JSON 数字。第二阶段从第 10 步开始，采样步数须大于 10。 |
| `%sampler_name%`、`%scheduler%` | 本机 ComfyUI 支持的字符串选项 |

如需离线展开模板，把表中的完整占位符作为键写入本地 JSON。以下 Node.js 脚本可从仓库根目录运行，输出展开后的图。

```js
import { readFileSync } from 'node:fs';

const template = JSON.parse(
  readFileSync('workflows/freefuse-three-region-api.template.json', 'utf8'),
);
const bindings = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const graph = JSON.stringify(
  template,
  (_key, value) => {
    if (typeof value !== 'string' || !/^%[A-Za-z0-9_]+%$/.test(value)) return value;
    if (!Object.hasOwn(bindings, value)) throw new Error(`Missing binding: ${value}`);
    return bindings[value];
  },
  2,
);
console.log(graph);
```

本次发布验证覆盖图结构、节点连线和占位符展开。实际出图与角色一致性需用本机模型验收。
