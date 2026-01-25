/**
 * AI配图生成模块
 * 使用云雾AI (Gemini 3 Pro Image Preview) 生成贴合文章内容的信息图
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
 * 调用云雾AI生成图片（带重试机制）
 * @param {string} prompt - 图片生成提示词
 * @param {number} retries - 重试次数
 * @returns {Promise<Buffer>} - 图片Buffer
 */
async function callGeminiImageAPI(prompt, retries = 2) {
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
          width: 1280,
          height: 720,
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

      res.on("end", async () => {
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

          // 如果没有图片数据且还有重试次数，进行重试
          if (retries > 0) {
            console.log(`    重试生成图片（剩余${retries}次）...`);
            try {
              const result = await callGeminiImageAPI(prompt, retries - 1);
              resolve(result);
            } catch (retryError) {
              reject(retryError);
            }
          } else {
            // 记录详细错误信息
            const errorDetail = response.error
              ? response.error.message
              : JSON.stringify(response).substring(0, 200);
            reject(new Error(`API响应中未找到图片数据: ${errorDetail}`));
          }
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
 * 分析文章内容，提取配图主题
 * @param {string} markdown - Markdown文章内容
 * @param {number} maxImages - 最大配图数量
 * @returns {Array<{topic: string, position: string, description: string, context: string}>} - 配图主题列表
 */
function extractImageTopics(markdown, maxImages = 3) {
  const topics = [];

  // 提取标题
  const titleMatch = markdown.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1] : "";

  // 提取所有二级标题作为潜在的配图位置
  const h2Matches = [...markdown.matchAll(/^##\s+(.+)$/gm)];

  // 提取关键段落（加粗文字通常是重点）
  const strongMatches = [...markdown.matchAll(/\*\*([^*]+)\*\*/g)];
  const keyPoints = strongMatches.map((m) => m[1]).slice(0, 5);

  // 提取文章前200字作为上下文
  const contextText = markdown
    .replace(/^#.*$/gm, "")
    .replace(/[#*\[\]()]/g, "")
    .substring(0, 200);

  // 生成配图主题
  if (h2Matches.length > 0 && topics.length < maxImages) {
    // 第一张：开头引入图
    topics.push({
      topic: title || "文章主题",
      position: "开头",
      description: `文章开头引入图，主题是"${title}"，风格简洁现代，吸引读者注意力`,
      context: contextText,
    });
  }

  // 根据二级标题生成配图
  for (let i = 0; i < h2Matches.length && topics.length < maxImages; i++) {
    const h2Title = h2Matches[i][1];
    // 获取该标题后的一段内容作为上下文
    const h2Index = markdown.indexOf(`## ${h2Title}`);
    const sectionContext = markdown
      .substring(h2Index, h2Index + 300)
      .replace(/[#*\[\]()]/g, "");

    if (topics.length === 1) {
      topics.push({
        topic: h2Title,
        position: "核心论点",
        description: `核心论点配图，主题是"${h2Title}"，可以是信息图或概念图`,
        context: sectionContext,
        articleTitle: title,
      });
    } else if (topics.length === 2 && maxImages >= 3) {
      topics.push({
        topic: h2Title,
        position: "案例/结尾",
        description: `案例说明或结尾配图，主题是"${h2Title}"，风格与文章协调`,
        context: sectionContext,
        articleTitle: title,
      });
    }
  }

  // 如果主题不够，用关键点补充
  for (let i = 0; i < keyPoints.length && topics.length < maxImages; i++) {
    topics.push({
      topic: keyPoints[i],
      position: `关键点${i + 1}`,
      description: `关键观点配图，主题是"${keyPoints[i]}"`,
      context: contextText,
      articleTitle: title,
    });
  }

  return topics;
}

/**
 * 生成配图提示词
 * @param {object} topicInfo - 配图主题信息
 * @returns {string} - 生成提示词
 */
function generateImagePrompt(topicInfo) {
  // 处理疑问句标题，使其更具体
  let topic = topicInfo.topic;
  if (topic.endsWith("？") || topic.endsWith("?")) {
    topic = topicInfo.articleTitle
      ? `${topicInfo.articleTitle} - ${topic.replace(/？|\?/g, "")}`
      : topic.replace(/？|\?/g, "");
  }

  // 美漫波普艺术风格提示词
  let prompt = `根据上述文字内容制作一张信息图，主角是穿着黑色皮夹克和牛仔裤的Q版人形柴犬，正在讲解相关内容，美漫波普艺术风格，半调网点效果，色差故障艺术，背景贴合文章主题，日本漫画风格，高质量图片，16：9，图片文字为简体中文

【内容主题】${topic}
【文章标题】${topicInfo.articleTitle || ""}
【相关内容】${topicInfo.context ? topicInfo.context.substring(0, 200) : ""}
【配图位置】${topicInfo.position}
【内容描述】${topicInfo.description}
`;

  return prompt;
}

/**
 * 生成文章配图
 * @param {string} markdown - Markdown文章内容
 * @param {number} maxImages - 最大配图数量（默认3张）
 * @param {string} tempDir - 临时文件目录
 * @returns {Promise<Array<{url: string, position: string}>>} - 配图URL列表
 */
async function generateArticleImages(
  markdown,
  maxImages = 3,
  tempDir = "./temp",
) {
  const results = [];

  // 确保临时目录存在
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  // 提取配图主题
  const topics = extractImageTopics(markdown, maxImages);

  console.log(`准备生成 ${topics.length} 张配图...`);

  for (let i = 0; i < topics.length; i++) {
    const topicInfo = topics[i];
    console.log(`生成第 ${i + 1} 张配图: ${topicInfo.topic}`);

    try {
      // 生成提示词
      const prompt = generateImagePrompt(topicInfo);

      // 调用API生成图片
      const imageBuffer = await callGeminiImageAPI(prompt);

      // 保存到临时文件
      const tempFileName = `image_${Date.now()}_${i}.png`;
      const tempFilePath = path.join(tempDir, tempFileName);
      fs.writeFileSync(tempFilePath, imageBuffer);

      // 上传到七牛云
      const fileName = generateFileName("article", ".png");
      const imageUrl = await uploadToQiniu(tempFilePath, fileName);

      // 删除临时文件
      fs.unlinkSync(tempFilePath);

      results.push({
        url: imageUrl,
        position: topicInfo.position,
        topic: topicInfo.topic,
      });

      console.log(`第 ${i + 1} 张配图生成成功: ${imageUrl}`);
    } catch (error) {
      console.error(`第 ${i + 1} 张配图生成失败:`, error.message);
    }
  }

  return results;
}

/**
 * 在Markdown中插入配图
 * @param {string} markdown - 原始Markdown内容
 * @param {Array<{url: string, position: string}>} images - 配图信息列表
 * @returns {string} - 插入配图后的Markdown
 */
function insertImagesIntoMarkdown(markdown, images) {
  if (!images || images.length === 0) {
    return markdown;
  }

  let result = markdown;
  const lines = result.split("\n");
  const insertPositions = [];

  // 找到所有二级标题的位置
  const h2Positions = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].match(/^##\s+/)) {
      h2Positions.push(i);
    }
  }

  // 根据图片数量选择插入位置
  // 第1张：第1个二级标题后
  // 第2张：第2个二级标题后（如果有）
  // 第3张：第3个二级标题后（如果有）
  for (let i = 0; i < Math.min(images.length, h2Positions.length); i++) {
    insertPositions.push({
      index: h2Positions[i] + 1,
      imageIndex: i,
    });
  }

  // 从后往前插入，避免索引偏移
  insertPositions.reverse().forEach((pos) => {
    const img = images[pos.imageIndex];
    const imageMarkdown = `\n![${img.topic}](${img.url})\n`;
    lines.splice(pos.index, 0, imageMarkdown);
  });

  return lines.join("\n");
}

module.exports = {
  generateArticleImages,
  insertImagesIntoMarkdown,
  extractImageTopics,
};
