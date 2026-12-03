# FreeFuse 三区随人分区

[工作流模板](freefuse-three-region-api.template.json)来自旧版酒馆智绘姬。公开副本保留 68 个节点、139 条连线、采样设置和三个角色的分区顺序。四个全局 LoRA 文件名与内置画风提示词已参数化。

三个角色分别占用 `char_a`、`char_b`、`char_c`。各自的角色 LoRA 和概念提示词进入 FreeFuse 的采样与遮罩链路。全局画风、对比度、亮度和饱和度 LoRA 由独立的共享链处理。遮罩重组按 `00:char_a`、`01:char_b`、`02:char_c` 排列。

## 使用模板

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
