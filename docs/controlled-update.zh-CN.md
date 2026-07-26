# 受控安装、更新与回滚

本项目不允许 SillyTavern 的普通扩展更新接口直接覆盖已接入桥接的智绘姬。更新流程固定为：

1. 在独立 Testbed 中更新一份上游快照。
2. 对候选文件执行精确锚点补丁；锚点必须恰好匹配一次。
3. 在临时文件上执行语法检查、单元测试和契约检查。
4. 校验通过后才交换目标文件，并保留带时间戳的原始备份。
5. Testbed 全链路验收通过且用户明确批准后，才允许对现用安装重复同一流程。

## Testbed 干运行

```powershell
npm run patch -- dry-run `
  --manifest "<PATCH_MANIFEST>" `
  --approved-root "<TESTBED_EXTENSION_ROOT>" `
  --target-kind testbed `
  --active-root "<ACTIVE_EXTENSION_ROOT>"
```

干运行不会写入目标文件。缺少锚点、锚点重复、补丁标记损坏或候选语法错误都会直接失败。

## Testbed 应用

```powershell
npm run patch -- apply `
  --manifest "<PATCH_MANIFEST>" `
  --approved-root "<TESTBED_EXTENSION_ROOT>" `
  --target-kind testbed `
  --active-root "<ACTIVE_EXTENSION_ROOT>" `
  --backup-dir "<BACKUP_DIRECTORY_INSIDE_TESTBED_ROOT>"
```

备份目录必须位于 `approved-root` 内部，目录联接或符号链接也不能逃逸。成功输出中的 `backupFile` 是精确回滚文件，`backupSha256` 是其完整性凭据。请同时保留这两个值。

## 回滚

```powershell
npm run patch -- rollback `
  --manifest "<PATCH_MANIFEST>" `
  --approved-root "<TESTBED_EXTENSION_ROOT>" `
  --target-kind testbed `
  --active-root "<ACTIVE_EXTENSION_ROOT>" `
  --backup-file "<BACKUP_FILE>" `
  --backup-sha256 "<BACKUP_SHA256>"
```

回滚先验证备份哈希和候选语法，再交换目标文件；备份内容有任何变化都会拒绝回滚。

如果文件交换失败且自动恢复也失败，工具会返回 `RECOVERY_REQUIRED` 并保留候选文件与被移开的原文件路径，避免为了清理而删除仅存副本。此时停止操作，按输出路径人工恢复。

## 现用安装门禁

`active-root` 是独立的强制参数，Testbed 模式会自动把它加入禁区；任意无关的 `forbid-root` 都不能替代它。

现用安装在开发期间不得作为目标。最终验收后，即使已经获得用户批准，命令仍要求同时声明：

```text
--target-kind active --active-root "<ACTIVE_EXTENSION_ROOT>" --active-approval APPLY_TO_ACTIVE
```

缺少任一项都会失败。这个技术门禁不能替代用户批准；执行记录必须附带 Testbed 验收报告和准确备份路径。

## 上游更新冲突

补丁只依赖少量明确接缝，不保存或重新分发上游完整源码。若上游改变了接缝，锚点会变成零次或多次匹配，更新自动停止。此时应针对新的上游提交创建新补丁清单并重新跑全套 Testbed 验收，禁止放宽为模糊替换。
