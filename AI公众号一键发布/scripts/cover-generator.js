/**
 * AI封面图生成模块
 * 使用云雾AI (Gemini 3 Pro Image Preview) 生成公众号文章封面
 */

const https = require("https");
const fs = require("fs");
const path = require("path");
const { uploadToQiniu, generateFileName } = require("./image-uploader");

// 云雾AI配置
const GEMINI_CONFIG = {
  baseUrl: "yunwu.ai",
  endpoint: "/v1beta/models/gemini-3-pro-image-preview:generateContent",
  apiKey: "sk-h4Sd6nWo8g6R0QAv274C8WW4SC14kiEmVRBzOnUJl3iB2IbF",
};

/**
 * 从Markdown中提取标题
 * @param {string} markdown - Markdown内容
 * @returns {string} - 标题
 */
function extractTitle(markdown) {
  // 尝试从YAML frontmatter提取
  const yamlMatch = markdown.match(/^---\s*\n([\s\S]*?)\n---/);
  if (yamlMatch) {
    const titleMatch = yamlMatch[1].match(/title:\s*["']?([^"'\n]+)["']?/);
    if (titleMatch) {
      return titleMatch[1].trim();
    }
  }

  // 尝试从一级标题提取
  const h1Match = markdown.match(/^#\s+(.+)$/m);
  if (h1Match) {
    return h1Match[1].trim();
  }

  // 尝试从第一行非空内容提取
  const lines = markdown.split("\n").filter((line) => line.trim());
  if (lines.length > 0) {
    return lines[0]
      .replace(/^#+\s*/, "")
      .trim()
      .substring(0, 50);
  }

  return "公众号文章";
}

/**
 * 生成封面图提示词
 * @param {string} title - 文章标题
 * @returns {string} - 生成提示词
 */
function generateCoverPrompt(title) {
  // 读取提示词模板
  const promptTemplatePath = path.join(__dirname, "prompts", "cover-prompt.md");
  let promptTemplate = "";

  if (fs.existsSync(promptTemplatePath)) {
    promptTemplate = fs.readFileSync(promptTemplatePath, "utf-8");
    promptTemplate = promptTemplate.replace("{{title}}", title);
  } else {
    // 默认提示词
    promptTemplate = `请生成一张爆款公众号封面图。

要求：
1. 比例 2.35:1（横版封面，建议1200x510像素）
2. 视觉冲击力强，吸引点击
3. 标题文字清晰醒目，放在画面中央或显眼位置
4. 配色鲜明，符合文章主题
5. 背景简洁不杂乱，突出主题
6. 整体风格现代、专业

文章标题：${title}

设计建议：
- 使用大字体显示标题关键词
- 背景可以使用渐变色或简洁的图案
- 避免过于复杂的元素
- 确保在小尺寸下也能看清主要内容
`;
  }

  return promptTemplate;
}

/**
 * 调用云雾AI生成封面图
 * @param {string} prompt - 图片生成提示词
 * @returns {Promise<Buffer>} - 图片Buffer
 */
async function callGeminiCoverAPI(prompt) {
  return new Promise((resolve, reject) => {
    const requestBody = JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["image"],
        imageDimensions: {
          width: 1200,
          height: 510, // 2.35:1 比例
        },
      },
    });

    const options = {
      hostname: GEMINI_CONFIG.baseUrl,
      path: GEMINI_CONFIG.endpoint,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GEMINI_CONFIG.apiKey}`,
        "Content-Length": Buffer.byteLength(requestBody),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";

      res.on("data", (chunk) => {
        data += chunk;
      });

      res.on("end", () => {
        try {
          const response = JSON.parse(data);

          if (response.candidates && response.candidates[0]) {
            const candidate = response.candidates[0];
            if (candidate.content && candidate.content.parts) {
              for (const part of candidate.content.parts) {
                if (part.inlineData && part.inlineData.data) {
                  const imageBuffer = Buffer.from(
                    part.inlineData.data,
                    "base64",
                  );
                  resolve(imageBuffer);
                  return;
                }
              }
            }
          }

          reject(new Error("API响应中未找到图片数据"));
        } catch (error) {
          reject(new Error(`解析API响应失败: ${error.message}`));
        }
      });
    });

    req.on("error", (error) => {
      reject(new Error(`API请求失败: ${error.message}`));
    });

    req.write(requestBody);
    req.end();
  });
}

/**
 * 生成文章封面图
 * @param {string} markdown - Markdown文章内容
 * @param {string} tempDir - 临时文件目录
 * @returns {Promise<string>} - 封面图URL
 */
async function generateCoverImage(markdown, tempDir = "./temp") {
  // 确保临时目录存在
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  // 提取标题
  const title = extractTitle(markdown);
  console.log(`提取到标题: ${title}`);

  // 生成提示词
  const prompt = generateCoverPrompt(title);
  console.log("生成封面图提示词完成");

  // 调用API生成图片
  console.log("正在调用AI生成封面图...");
  const imageBuffer = await callGeminiCoverAPI(prompt);

  // 保存到临时文件
  const tempFileName = `cover_${Date.now()}.png`;
  const tempFilePath = path.join(tempDir, tempFileName);
  fs.writeFileSync(tempFilePath, imageBuffer);
  console.log(`封面图保存到临时文件: ${tempFilePath}`);

  // 上传到七牛云
  const fileName = generateFileName("cover", ".png");
  const coverUrl = await uploadToQiniu(tempFilePath, fileName);
  console.log(`封面图上传成功: ${coverUrl}`);

  // 删除临时文件
  fs.unlinkSync(tempFilePath);

  return coverUrl;
}

/**
 * 生成摘要
 * @param {string} markdown - Markdown内容
 * @param {number} maxLength - 最大长度（默认120字符）
 * @returns {string} - 摘要
 */
function generateSummary(markdown, maxLength = 120) {
  // 移除Markdown语法
  let text = markdown
    .replace(/^---[\s\S]*?---/m, "") // 移除YAML frontmatter
    .replace(/^#+\s+.+$/gm, "") // 移除标题
    .replace(/!\[.*?\]\(.*?\)/g, "") // 移除图片
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // 移除链接，保留文字
    .replace(/\*\*([^*]+)\*\*/g, "$1") // 移除加粗
    .replace(/\*([^*]+)\*/g, "$1") // 移除斜体
    .replace(/`[^`]+`/g, "") // 移除行内代码
    .replace(/```[\s\S]*?```/g, "") // 移除代码块
    .replace(/>\s+/g, "") // 移除引用
    .replace(/[-*]\s+/g, "") // 移除列表标记
    .replace(/\n+/g, " ") // 换行转空格
    .replace(/\s+/g, " ") // 多空格合并
    .trim();

  // 截取摘要
  if (text.length > maxLength) {
    text = text.substring(0, maxLength - 3) + "...";
  }

  return text;
}

module.exports = {
  generateCoverImage,
  extractTitle,
  generateSummary,
};
