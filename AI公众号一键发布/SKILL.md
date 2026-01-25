---
name: wechat-article-publisher
description: "AI生成公众号爆款文章并一键发布。触发词：一键发布、写文章发公众号、发布到公众号、公众号文章。当用户需要创作公众号文章、生成配图、发布到微信公众号草稿箱时使用此skill。"
---

# 公众号爆款文章一键发布

## 执行前检查

1. 确认用户提供了什么素材/主题
2. 禁止直接发布旧文章，必须先写新文章

## 工作流程

```
确认素材 → 写文章(3600字) → 用户确认风格 → 智能排版 → 执行发布脚本
```

**只询问一次**：文章写完后询问用户选择风格，确认后自动执行排版和发布。

## 写作规范

详见 [references/writing-guide.md](references/writing-guide.md)

**核心要点**：

- 字数：3600字（±200）
- 开头：极端台词/极端画面/悬念钩子（三选一）
- 禁用：破折号、"不是…而是…"、"想象一下…"、小标题序号、英文标点

## 配图占位符

写文章时必须插入3个配图占位符，均匀分布在副标题之间：

**语法**：
```markdown
<!-- IMAGE_PLACEHOLDER_1: 描述配图内容 -->
<!-- IMAGE_PLACEHOLDER_2: 描述配图内容 -->
<!-- IMAGE_PLACEHOLDER_3: 描述配图内容 -->
```

**分布规则**：
- 统计副标题数量 N，间隔 = N ÷ 3
- 例如9个副标题：在第3、6、9个副标题后插入占位符
- 特殊情况：副标题不足或不是3的倍数时，按文章长度大致三等分
- 占位符描述应包含：上下文主题 + 期望画面/情绪

## 智能排版

文章确认后、发布前，根据 [references/markdown-formatting.md](references/markdown-formatting.md) 进行智能排版：

1. **内容分析**：识别文章类型（教程/观点/叙事/营销等）
2. **策略选择**：匹配最佳排版模式
3. **应用排版**：优化标题层级、段落、强调、列表等
4. **输出报告**：先输出分析报告，再输出排版后内容

**排版输出格式**：
```
📋 内容分析报告
├── 类型识别: [观点/叙事/...]
├── 目标受众: [普通读者/...]
├── 信息密度: [高/中/低]
├── 情感基调: [轻松/正式/...]
└── 排版策略: [简要说明]

---
[排版后的Markdown内容]
```

## 输入处理

| 输入类型 | 处理方式  |
| -------- | --------- |
| 网页链接 | WebFetch  |
| 图片     | Read      |
| 话题     | WebSearch |
| 文本     | 直接使用  |

## 发布命令

排版完成后，保存到 `generated_article.md`，然后执行：

```bash
cd "D:\Vibe coding\claude skills\AI公众号一键发布"
node scripts/wechat-publisher.js ./generated_article.md
```

此命令自动完成：生成3张配图 → 生成封面 → 发布到草稿箱

## 返回格式

```
✅ 发布成功！
草稿ID：[mediaId]
公众号后台：https://mp.weixin.qq.com
```

## 参考文档

- [写作指南](references/writing-guide.md) - 文章写作规范
- [智能排版指南](references/markdown-formatting.md) - Markdown排版策略
- [封面提示词](references/cover-prompt.md) - 封面图生成模板
- [配图提示词](references/image-prompt.md) - 文章配图生成模板
