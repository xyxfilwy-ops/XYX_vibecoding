/**
 * AI配图生成模块
 * 使用云雾AI (Gemini 3 Pro Image Preview) 生成贴合文章内容的信息图
 * 支持占位符识别和自动均匀分布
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
 * 解析文章中的占位符
 * @param {string} markdown - Markdown文章内容
 * @returns {Array<{index: number, lineNumber: number, description: string}>} - 占位符信息列表
 */
function parsePlaceholders(markdown) {
  const placeholders = [];
  const lines = markdown.split("\n");

  // 匹配占位符格式: <!-- IMAGE_PLACEHOLDER_N: 描述 -->
  const placeholderRegex = /<!--\s*IMAGE_PLACEHOLDER_(\d+):\s*(.+?)\s*-->/;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(placeholderRegex);
    if (match) {
      placeholders.push({
        index: parseInt(match[1]),
        lineNumber: i,
        description: match[2].trim(),
        originalLine: lines[i],
      });
    }
  }

  // 按索引排序
  placeholders.sort((a, b) => a.index - b.index);

  return placeholders;
}

/**
 * 计算均匀分布的插入位置
 * @param {string} markdown - Markdown文章内容
 * @param {number} imageCount - 配图数量
 * @returns {Array<{lineNumber: number, context: string}>} - 插入位置列表
 */
function calculateEvenDistribution(markdown, imageCount = 3) {
  const lines = markdown.split("\n");
  const positions = [];

  // 提取所有二级标题的位置
  const h2Positions = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].match(/^##\s+/)) {
      h2Positions.push({
        lineNumber: i,
        title: lines[i].replace(/^##\s+/, "").trim(),
      });
    }
  }

  const h2Count = h2Positions.length;

  if (h2Count >= imageCount) {
    // 有足够的副标题，按间隔分布
    const interval = Math.floor(h2Count / imageCount);

    for (let i = 0; i < imageCount; i++) {
      // 计算位置：在第 (interval * (i+1)) 个副标题后，但不超过总数
      let targetIndex = Math.min(interval * (i + 1) - 1, h2Count - 1);
      // 确保不重复且递增
      if (i > 0 && positions.length > 0) {
        const lastPos = positions[positions.length - 1];
        const lastH2Index = h2Positions.findIndex(h => h.lineNumber === lastPos.lineNumber);
        if (targetIndex <= lastH2Index) {
          targetIndex = Math.min(lastH2Index + 1, h2Count - 1);
        }
      }

      const h2 = h2Positions[targetIndex];
      // 找到该副标题后的下一个段落结束位置
      let insertLine = h2.lineNumber + 1;
      // 跳过紧跟的空行和段落，找到合适的插入点
      while (insertLine < lines.length - 1 && lines[insertLine].trim() !== "") {
        insertLine++;
      }

      positions.push({
        lineNumber: insertLine,
        context: h2.title,
        afterH2Index: targetIndex,
      });
    }
  } else if (h2Count > 0) {
    // 副标题不足，尽量均匀分布
    // 先用掉所有副标题位置
    for (let i = 0; i < Math.min(imageCount, h2Count); i++) {
      const h2 = h2Positions[i];
      let insertLine = h2.lineNumber + 1;
      while (insertLine < lines.length - 1 && lines[insertLine].trim() !== "") {
        insertLine++;
      }
      positions.push({
        lineNumber: insertLine,
        context: h2.title,
        afterH2Index: i,
      });
    }

    // 如果还需要更多位置，按文章长度等分
    if (positions.length < imageCount) {
      const remaining = imageCount - positions.length;
      const totalLines = lines.length;
      const usedLines = positions.map(p => p.lineNumber);

      for (let i = 0; i < remaining; i++) {
        const targetLine = Math.floor((totalLines / (remaining + 1)) * (i + 1));
        // 找到最近的段落结尾
        let insertLine = targetLine;
        while (insertLine < totalLines - 1 && lines[insertLine].trim() !== "" && !usedLines.includes(insertLine)) {
          insertLine++;
        }
        if (!usedLines.includes(insertLine)) {
          positions.push({
            lineNumber: insertLine,
            context: `文章第${Math.floor((insertLine / totalLines) * 100)}%位置`,
            afterH2Index: -1,
          });
        }
      }
    }
  } else {
    // 没有副标题，按文章长度三等分
    const totalLines = lines.length;
    for (let i = 0; i < imageCount; i++) {
      const targetLine = Math.floor((totalLines / (imageCount + 1)) * (i + 1));
      // 找到最近的段落结尾（空行）
      let insertLine = targetLine;
      while (insertLine < totalLines - 1 && lines[insertLine].trim() !== "") {
        insertLine++;
      }
      positions.push({
        lineNumber: insertLine,
        context: `文章第${Math.floor((insertLine / totalLines) * 100)}%位置`,
        afterH2Index: -1,
      });
    }
  }

  // 按行号排序
  positions.sort((a, b) => a.lineNumber - b.lineNumber);

  return positions;
}

/**
 * 分析文章内容，提取配图主题
 * 优先使用占位符，否则自动计算均匀分布位置
 * @param {string} markdown - Markdown文章内容
 * @param {number} maxImages - 最大配图数量
 * @returns {Array<{topic: string, position: string, description: string, context: string, lineNumber: number, isPlaceholder: boolean}>}
 */
function extractImageTopics(markdown, maxImages = 3) {
  const topics = [];

  // 提取标题
  const titleMatch = markdown.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1] : "";

  // 先检查是否有占位符
  const placeholders = parsePlaceholders(markdown);

  if (placeholders.length > 0) {
    // 使用占位符
    console.log(`发现 ${placeholders.length} 个配图占位符`);

    for (let i = 0; i < Math.min(placeholders.length, maxImages); i++) {
      const ph = placeholders[i];

      // 获取占位符附近的上下文
      const lines = markdown.split("\n");
      const contextStart = Math.max(0, ph.lineNumber - 5);
      const contextEnd = Math.min(lines.length, ph.lineNumber + 5);
      const context = lines.slice(contextStart, contextEnd).join("\n").replace(/[#*\[\]()]/g, "").substring(0, 200);

      topics.push({
        topic: ph.description,
        position: `占位符${ph.index}`,
        description: ph.description,
        context: context,
        articleTitle: title,
        lineNumber: ph.lineNumber,
        isPlaceholder: true,
        originalLine: ph.originalLine,
      });
    }
  } else {
    // 自动计算均匀分布位置
    console.log(`未发现占位符，自动计算均匀分布位置`);

    const positions = calculateEvenDistribution(markdown, maxImages);

    for (let i = 0; i < positions.length; i++) {
      const pos = positions[i];

      // 获取该位置附近的上下文
      const lines = markdown.split("\n");
      const contextStart = Math.max(0, pos.lineNumber - 5);
      const contextEnd = Math.min(lines.length, pos.lineNumber + 5);
      const context = lines.slice(contextStart, contextEnd).join("\n").replace(/[#*\[\]()]/g, "").substring(0, 200);

      topics.push({
        topic: pos.context,
        position: `位置${i + 1}`,
        description: `配图${i + 1}，位于"${pos.context}"附近`,
        context: context,
        articleTitle: title,
        lineNumber: pos.lineNumber,
        isPlaceholder: false,
      });
    }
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
 * @returns {Promise<Array<{url: string, position: string, lineNumber: number, isPlaceholder: boolean}>>}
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

      // 上传到图床
      const fileName = generateFileName("article", ".png");
      const imageUrl = await uploadToQiniu(tempFilePath, fileName);

      // 删除临时文件
      fs.unlinkSync(tempFilePath);

      results.push({
        url: imageUrl,
        position: topicInfo.position,
        topic: topicInfo.topic,
        lineNumber: topicInfo.lineNumber,
        isPlaceholder: topicInfo.isPlaceholder,
        originalLine: topicInfo.originalLine,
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
 * @param {Array<{url: string, lineNumber: number, isPlaceholder: boolean, originalLine: string}>} images - 配图信息列表
 * @returns {string} - 插入配图后的Markdown
 */
function insertImagesIntoMarkdown(markdown, images) {
  if (!images || images.length === 0) {
    return markdown;
  }

  let lines = markdown.split("\n");

  // 按行号从大到小排序，从后往前插入避免索引偏移
  const sortedImages = [...images].sort((a, b) => b.lineNumber - a.lineNumber);

  for (const img of sortedImages) {
    const imageMarkdown = `\n![${img.topic}](${img.url})\n`;

    if (img.isPlaceholder && img.originalLine) {
      // 替换占位符
      const placeholderIndex = lines.findIndex(line => line === img.originalLine);
      if (placeholderIndex !== -1) {
        lines[placeholderIndex] = imageMarkdown;
      }
    } else {
      // 在计算的位置插入
      if (img.lineNumber < lines.length) {
        lines.splice(img.lineNumber + 1, 0, imageMarkdown);
      } else {
        lines.push(imageMarkdown);
      }
    }
  }

  return lines.join("\n");
}

module.exports = {
  generateArticleImages,
  insertImagesIntoMarkdown,
  extractImageTopics,
  parsePlaceholders,
  calculateEvenDistribution,
};
