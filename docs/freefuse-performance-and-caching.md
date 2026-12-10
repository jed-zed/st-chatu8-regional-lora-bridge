# FreeFuse SDXL Performance and Cache Optimization

This note summarizes the three-layer optimization documented alongside [freefuse-dual-cache-optimized-api.template.json](../workflows/freefuse-dual-cache-optimized-api.template.json) and [freefuse-three-cache-optimized-api.template.json](../workflows/freefuse-three-cache-optimized-api.template.json) for multi-character FreeFuse SDXL workflows in ComfyUI.

## 1. ComfyUI Startup Flags (`--fp8_e4m3fn-unet` and `--cache-ram 2 6`)

- **`--fp8_e4m3fn-unet`**: Compresses the SDXL UNet weight footprint from ~4.9 GB (FP16) to ~2.5 GB, fitting cleanly inside an 8 GB VRAM GPU alongside sampling activations and eliminating PCIe weight offloading stalls, while FreeFuse bypass LoRA adapters remain in higher precision (`FP16`/float).
- **`--cache-ram 2 6`**: By default, ComfyUI enables `RAMPressureCache` with `ram_inactive` set to 100% of physical RAM (capped at 128 GiB). Because available host memory on desktop systems stays below total physical RAM, ComfyUI evicts inactive node caches from the previous prompt on every execution step—causing base checkpoints, global style LoRAs, and character LoRAs to reload whenever switching between scenes or character pairs. Setting `--cache-ram 2 6` preserves inactive cross-prompt caches whenever at least 6 GiB of RAM is available and only trims active caches below 2 GiB headroom.

## 2. Bypassing WeiLin (`218`) Model/CLIP Passthrough Links

In WeiLin-based ComfyUI graphs, downstream `FreeFuseLoRALoader` chains and negative conditioning (`CLIPTextEncode` node `153`) traditionally read `model` (`[218, 3]`) and `clip` (`[218, 2]`) from `WeiLinPromptUI` (`218`). Because `218` also takes the per-generation `positive` prompt string as an input, ComfyUI's ancestor-signature cache key invalidates every downstream LoRA loader and negative encoder whenever a single word changes in `positive`.

When `WeiLinPromptUI` is strictly acting as a model/CLIP passthrough—no `<wlr:...>` inline LoRA tags in `positive` or `opt_text`, `lora_str`/`temp_lora_str` empty or LoRA-free, `positive` is not a LoRA-carrying JSON payload, and `auto_random` is disabled—reconnecting downstream `model`/`clip` links directly to `218`'s upstream `opt_model`/`opt_clip` (`["193", 0]` / `["193", 1]`) isolates text edits to the `218 -> 219 -> 165/277` branch. Role LoRAs, `FreeFuseConceptMap`, and negative conditioning stay cached across prompt edits, while graphs that use inline `<wlr:...>` tags keep the original `218` connections.

## 3. `ComfyUI-FreeFuse` Node Optimizations

- **Skip redundant non-collect attention work**: When an existing region attention patch handles the forward pass, non-collect steps invoke the region attention directly without computing and discarding an extra collector output.
- **Reuse Stage-1 face detections**: Lookahead face detections validated during Stage-1 anchoring are reused by `FreeFusePersonRegions` when pixel buffer, model, confidence threshold, and device match.
- **Module-level LoRA LRU & parse reuse**: `FreeFuseLoRALoader` and `FreeFuseLoRALoaderSimple` share a module-level LRU cache (`FREEFUSE_LORA_CACHE_SIZE`, default `8`, `0` to disable) keyed by file path, nanosecond `mtime`, and byte size, reusing converted/mapped LoRA patches while returning isolated downstream objects.

## Measured Results (8 GB Ampere GPU, `1216x832`, 36-step Dual-LoRA SDXL)

- **Warm FP16 vs `--fp8_e4m3fn-unet`**: Median execution dropped from `80.32s` to `35.12s` (`-56.27%`) with identical upstream node cache hits.
- **4-step cache sequence** (with `--cache-ram 2 6`, `218` passthrough bypass, and LoRA LRU cache):
  - `A1` (cold prompt): `47.33s`
  - `A2` (same roles, edited positive prompt): `37.01s` (`19` cached nodes, including role LoRAs `220/221/242/243`, `222`, and negative `153`)
  - `B` (swapped role LoRAs & concepts): `40.43s` (`14` cached nodes; base checkpoint, global LoRAs, and negative preserved)
  - `A3` (switch back to A + new positive prompt): `34.94s` (`19` cached nodes retained across the intervening `B` run)
