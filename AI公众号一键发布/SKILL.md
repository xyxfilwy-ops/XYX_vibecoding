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
确认素材 → 写文章(3600字) → 用户确认 → 执行发布脚本
```

**只询问一次**：文章写完后询问用户确认，确认后自动执行发布。

## 写作规范

详见 [references/writing-guide.md](references/writing-guide.md)

**核心要点**：

- 字数：3600字（±200）
- 开头：极端台词/极端画面/悬念钩子（三选一）
- 禁用：破折号、"不是…而是…"、"想象一下…"、小标题序号、英文标点

## 输入处理

| 输入类型 | 处理方式  |
| -------- | --------- |
| 网页链接 | WebFetch  |
| 图片     | Read      |
| 话题     | WebSearch |
| 文本     | 直接使用  |

## 发布命令

文章确认后，保存到 `generated_article.md`，然后执行：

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
- [封面提示词](references/cover-prompt.md) - 封面图生成模板
- [配图提示词](references/image-prompt.md) - 文章配图生成模板
