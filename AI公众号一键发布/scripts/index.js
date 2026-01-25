/**
 * 公众号爆款文章一键发布 - 主入口
 *
 * 功能：从素材到发布一条龙
 * 1. 分析素材，生成爆款文章
 * 2. AI生成配图
 * 3. 生成封面图
 * 4. 转换为微信HTML
 * 5. 发布到草稿箱
 */
import fs from "fs-extra";
import path from "path";
import dayjs from "dayjs";

import { defaultConfig } from "../config/config.js";
import {
  generateArticleImages,
  insertImagesIntoMarkdown,
} from "./image-generator.js";
import { generateCoverWithRetry } from "./cover-generator.js";
import {
  convertToWechatHtml,
  extractTitle,
  extractDigest,
} from "./converter.js";
import { publish } from "./wechat-publisher.js";

/**
 * 完整发布工作流
 * @param {Object} options
 * @param {string} options.markdown - 文章Markdown内容
 * @param {string} options.theme - 主题风格（可选，默认professional）
 * @param {boolean} options.skipImages - 是否跳过配图生成（可选）
 * @param {boolean} options.skipCover - 是否跳过封面生成（可选）
 * @param {string} options.accountId - 指定公众号ID（可选）
 * @param {string} options.saveDir - 文章保存目录（可选）
 * @returns {Promise<{success: boolean, message: string, filePath?: string, mediaId?: string}>}
 */
export async function publishArticle(options) {
  const {
    markdown,
    theme = defaultConfig.theme,
    skipImages = false,
    skipCover = false,
    accountId = null,
    saveDir = "./成品文章",
  } = options;

  console.log("========================================");
  console.log("[工作流启动] 公众号爆款文章一键发布");
  console.log("========================================");

  let processedMarkdown = markdown;

  // 1. 提取标题和摘要
  const title = extractTitle(markdown);
  const digest = extractDigest(markdown);

  console.log(`[步骤1] 标题: ${title}`);
  console.log(`[步骤1] 摘要: ${digest.slice(0, 50)}...`);

  // 2. 生成配图（如果不跳过）
  if (!skipImages) {
    console.log("[步骤2] 开始生成AI配图...");
    try {
      const images = await generateArticleImages(markdown, "./temp");
      const validImages = images.filter((img) => img !== null);

      if (validImages.length > 0) {
        console.log(`[步骤2] 成功生成 ${validImages.length} 张配图`);
        processedMarkdown = insertImagesIntoMarkdown(
          processedMarkdown,
          validImages,
        );
      } else {
        console.log("[步骤2] 配图生成失败，继续发布无图版本");
      }
    } catch (err) {
      console.error("[步骤2] 配图生成异常，继续发布:", err.message);
    }
  } else {
    console.log("[步骤2] 跳过配图生成");
  }

  // 3. 生成封面图（如果不跳过）
  let coverUrl = null;
  if (!skipCover) {
    console.log("[步骤3] 开始生成封面图...");
    try {
      const coverResult = await generateCoverWithRetry(title, "./temp");
      if (coverResult) {
        coverUrl = coverResult.url;
        console.log(`[步骤3] 封面图生成成功: ${coverUrl}`);
      }
    } catch (err) {
      console.error("[步骤3] 封面生成异常，使用默认封面:", err.message);
    }
  } else {
    console.log("[步骤3] 跳过封面生成");
  }

  // 4. 转换为微信HTML
  console.log(`[步骤4] 转换为微信HTML，主题: ${theme}`);
  const htmlContent = convertToWechatHtml(processedMarkdown, theme);

  // 5. 发布到草稿箱
  console.log("[步骤5] 发布到公众号草稿箱...");
  const publishResult = await publish({
    title,
    content: htmlContent,
    digest,
    coverUrl,
    accountId,
  });

  // 6. 保存文章到本地
  console.log("[步骤6] 保存文章到本地...");
  const fileName = `${dayjs().format("YYYY-MM-DD")}_${title.replace(/[\\/:*?"<>|]/g, "_")}.md`;
  const filePath = path.join(saveDir, fileName);

  try {
    await fs.ensureDir(saveDir);
    await fs.writeFile(filePath, processedMarkdown, "utf-8");
    console.log(`[步骤6] 文章已保存: ${filePath}`);
  } catch (err) {
    console.error("[步骤6] 保存失败:", err.message);
  }

  // 7. 返回结果
  console.log("========================================");

  if (publishResult.success) {
    const successMessage = `✅ 发布成功！已发布到「${publishResult.accountName}」草稿箱，请前往公众号后台手动发布。`;
    console.log(successMessage);
    console.log(`📄 文章已保存: ${filePath}`);
    console.log("========================================");

    return {
      success: true,
      message: successMessage,
      filePath,
      mediaId: publishResult.mediaId,
    };
  } else {
    const failMessage = `❌ 发布失败: ${publishResult.message}。文章已保存到本地，请手动发布。`;
    console.log(failMessage);
    console.log(`📄 文章已保存: ${filePath}`);
    console.log("========================================");

    return {
      success: false,
      message: failMessage,
      filePath,
    };
  }
}

/**
 * 仅转换Markdown为微信HTML（不发布）
 * @param {string} markdown - Markdown内容
 * @param {string} theme - 主题风格
 * @returns {string}
 */
export function convertOnly(markdown, theme = "professional") {
  return convertToWechatHtml(markdown, theme);
}

/**
 * 测试API连接
 * @returns {Promise<boolean>}
 */
export async function testConnection() {
  const { getAccounts } = await import("./wechat-publisher.js");
  const accounts = await getAccounts();
  return accounts.length > 0;
}

// 命令行入口
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log(`
公众号爆款文章一键发布工具

用法:
  node index.js <markdown文件路径> [选项]

选项:
  --theme <name>     主题风格 (professional|elegant|vibrant|dark)
  --skip-images      跳过配图生成
  --skip-cover       跳过封面生成
  --test             测试API连接

示例:
  node index.js ./article.md
  node index.js ./article.md --theme elegant
  node index.js --test
    `);
    return;
  }

  // 测试连接
  if (args.includes("--test")) {
    console.log("测试API连接...");
    const connected = await testConnection();
    console.log(connected ? "✅ 连接成功" : "❌ 连接失败");
    return;
  }

  // 读取文件
  const filePath = args[0];
  if (!(await fs.pathExists(filePath))) {
    console.error(`文件不存在: ${filePath}`);
    return;
  }

  const markdown = await fs.readFile(filePath, "utf-8");

  // 解析选项
  const theme = args.includes("--theme")
    ? args[args.indexOf("--theme") + 1]
    : "professional";

  const skipImages = args.includes("--skip-images");
  const skipCover = args.includes("--skip-cover");

  // 执行发布
  await publishArticle({
    markdown,
    theme,
    skipImages,
    skipCover,
  });
}

// 如果直接运行
if (process.argv[1]?.endsWith("index.js")) {
  main().catch(console.error);
}

export default {
  publishArticle,
  convertOnly,
  testConnection,
};
