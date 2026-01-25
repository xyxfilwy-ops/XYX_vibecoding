/**
 * 微信公众号文章发布主模块
 * 整合文章转换、图片生成、封面生成和发布功能
 */

const fs = require("fs");
const path = require("path");
const https = require("https");
const { convertToWechatHTML, getThemes } = require("./converter");
const {
  processMarkdownImages,
  uploadToQiniu,
  generateFileName,
} = require("./image-uploader");
const {
  generateArticleImages,
  insertImagesIntoMarkdown,
} = require("./image-generator");
const {
  generateCoverImage,
  extractTitle,
  generateSummary,
} = require("./cover-generator");
const wechatConfig = require("../config/wechat-config");

/**
 * 发送HTTPS请求
 * @param {string} url - 请求URL
 * @param {object} options - 请求选项
 * @param {string} body - 请求体
 * @returns {Promise<object>} - 响应数据
 */
function httpsRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const reqOptions = {
      hostname: urlObj.hostname,
      path: urlObj.pathname,
      method: options.method || "POST",
      headers: options.headers || {},
    };

    const req = https.request(reqOptions, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve({ raw: data });
        }
      });
    });

    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

/**
 * 获取公众号列表
 * @returns {Promise<Array>} - 公众号列表
 */
async function getWechatAccounts() {
  const result = await httpsRequest(`${wechatConfig.apiBase}/wechat-accounts`, {
    method: "POST",
    headers: {
      "X-API-Key": wechatConfig.apiKey,
      "Content-Type": "application/json",
    },
  });

  if (result.success) {
    return result.data.accounts;
  }
  throw new Error(result.error || "获取公众号列表失败");
}

/**
 * 发布文章到草稿箱
 * @param {object} article - 文章信息
 * @returns {Promise<object>} - 发布结果
 */
async function publishToDraft(article) {
  const payload = {
    wechatAppid: wechatConfig.wechatAppid,
    title: article.title,
    content: article.content,
    contentFormat: article.contentFormat || "markdown",
    articleType: article.articleType || "news",
  };

  // 只在有值时添加可选字段
  if (article.summary) payload.summary = article.summary;
  if (article.coverImage) payload.coverImage = article.coverImage;
  if (article.author) payload.author = article.author;

  const requestBody = JSON.stringify(payload);

  const result = await httpsRequest(
    `${wechatConfig.apiBase}/wechat-publish`,
    {
      method: "POST",
      headers: {
        "X-API-Key": wechatConfig.apiKey,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(requestBody),
      },
    },
    requestBody,
  );

  if (result.success) {
    return result.data;
  }
  throw new Error(result.error || "发布失败");
}

/**
 * 完整发布流程
 * @param {string} markdown - Markdown文章内容
 * @param {object} options - 发布选项
 * @returns {Promise<object>} - 发布结果
 */
async function publishArticle(markdown, options = {}) {
  const {
    theme = "professional",
    generateImages = true,
    maxImages = 3,
    author = wechatConfig.author || "",
    useHtml = false,
    articleType = "news",
  } = options;

  console.log("========================================");
  console.log("   公众号爆款文章一键发布");
  console.log("========================================\n");

  // 1. 提取标题和摘要
  const title = extractTitle(markdown);
  const summary = generateSummary(markdown, 120);
  console.log(`【标题】${title}`);
  console.log(`【摘要】${summary}\n`);

  // 2. 生成AI配图（可选）
  let processedMarkdown = markdown;
  if (generateImages) {
    console.log("【步骤1】生成AI配图...");
    try {
      const images = await generateArticleImages(markdown, maxImages);
      processedMarkdown = insertImagesIntoMarkdown(markdown, images);
      console.log(`✓ 生成了 ${images.length} 张配图\n`);
    } catch (error) {
      console.log(`✗ 配图生成失败: ${error.message}\n`);
    }
  }

  // 3. 生成封面图
  let coverUrl = "";
  console.log("【步骤2】生成封面图...");
  try {
    coverUrl = await generateCoverImage(markdown);
    console.log(`✓ 封面图: ${coverUrl}\n`);
  } catch (error) {
    console.log(`✗ 封面图生成失败: ${error.message}\n`);
  }

  // 4. 处理文章内容
  let finalContent = processedMarkdown;
  let contentFormat = "markdown";

  if (useHtml) {
    console.log(`【步骤3】转换HTML（主题: ${theme}）...`);
    finalContent = convertToWechatHTML(processedMarkdown, theme);
    contentFormat = "html";
    console.log("✓ HTML转换完成\n");
  } else {
    console.log("【步骤3】使用Markdown格式...");
    console.log("✓ 保持Markdown格式（API会自动转换）\n");
  }

  // 5. 发布到草稿箱
  console.log("【步骤4】发布到草稿箱...");
  try {
    const result = await publishToDraft({
      title,
      content: finalContent,
      summary,
      coverImage: coverUrl,
      author,
      contentFormat,
      articleType,
    });

    console.log("✓ 发布成功！\n");
    console.log("========================================");
    console.log("   发布完成");
    console.log("========================================");
    console.log(`草稿ID: ${result.mediaId}`);
    console.log(`状态: ${result.status}`);
    console.log(`消息: ${result.message}`);
    console.log("");
    console.log("【查看文章】");
    console.log(
      `草稿箱: https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77`,
    );
    console.log(`公众号后台: https://mp.weixin.qq.com`);

    return {
      success: true,
      title,
      summary,
      coverUrl,
      mediaId: result.mediaId,
      status: result.status,
      links: {
        draft:
          "https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77",
        admin: "https://mp.weixin.qq.com",
      },
    };
  } catch (error) {
    console.log(`✗ 发布失败: ${error.message}\n`);
    throw error;
  }
}

/**
 * 预览文章（不发布，仅转换）
 * @param {string} markdown - Markdown内容
 * @param {string} theme - 主题
 * @returns {string} - HTML内容
 */
function previewArticle(markdown, theme = "professional") {
  return convertToWechatHTML(markdown, theme);
}

/**
 * 获取可用主题列表
 */
function listThemes() {
  return getThemes();
}

module.exports = {
  publishArticle,
  publishToDraft,
  previewArticle,
  listThemes,
  getWechatAccounts,
  generateCoverImage,
  generateArticleImages,
  convertToWechatHTML,
  extractTitle,
  generateSummary,
};

// 命令行使用
if (require.main === module) {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log("微信公众号文章发布工具\n");
    console.log("用法:");
    console.log("  node wechat-publisher.js <markdown文件路径> [选项]");
    console.log("\n选项:");
    console.log("  --theme=<主题>     指定主题（需配合--html使用）");
    console.log("  --html             使用HTML格式（默认Markdown）");
    console.log("  --no-images        不生成AI配图");
    console.log("\n可用主题:");
    listThemes().forEach((t) => {
      console.log(`  ${t.id}: ${t.name} - ${t.description}`);
    });
    process.exit(0);
  }

  const filePath = args[0];
  const useHtml = args.includes("--html");
  const noImages = args.includes("--no-images");
  const themeArg = args.find((a) => a.startsWith("--theme="));
  const theme = themeArg ? themeArg.split("=")[1] : "professional";

  if (!fs.existsSync(filePath)) {
    console.error(`文件不存在: ${filePath}`);
    process.exit(1);
  }

  const markdown = fs.readFileSync(filePath, "utf-8");

  publishArticle(markdown, {
    theme,
    useHtml,
    generateImages: !noImages,
  })
    .then((result) => {
      console.log("\n发布完成!");
    })
    .catch((err) => {
      console.error("发布失败:", err.message);
      process.exit(1);
    });
}
