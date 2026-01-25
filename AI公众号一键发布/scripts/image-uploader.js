/**
 * 图片上传模块
 * 使用 imgbb 图床
 */

const https = require("https");
const fs = require("fs");
const path = require("path");

// imgbb 配置
const IMGBB_API_KEY = "6dd63839b95554b1416d8b79f2af95ee";

/**
 * 上传本地文件到 imgbb
 * @param {string} localFilePath - 本地文件路径
 * @param {string} fileName - 文件名（可选）
 * @returns {Promise<string>} - 返回文件URL
 */
async function uploadToQiniu(localFilePath, fileName = null) {
  // 读取文件并转为 base64
  if (!fs.existsSync(localFilePath)) {
    throw new Error(`文件不存在: ${localFilePath}`);
  }

  const imageBuffer = fs.readFileSync(localFilePath);
  const base64Image = imageBuffer.toString("base64");

  return uploadBase64ToImgbb(base64Image, fileName);
}

/**
 * 上传 Buffer 到 imgbb
 * @param {Buffer} buffer - 文件Buffer
 * @param {string} fileName - 文件名（可选）
 * @returns {Promise<string>} - 返回文件URL
 */
async function uploadBufferToQiniu(buffer, fileName = null) {
  const base64Image = buffer.toString("base64");
  return uploadBase64ToImgbb(base64Image, fileName);
}

/**
 * 上传 base64 图片到 imgbb
 * @param {string} base64Image - base64 编码的图片
 * @param {string} name - 图片名称（可选）
 * @returns {Promise<string>} - 返回图片URL
 */
async function uploadBase64ToImgbb(base64Image, name = null) {
  return new Promise((resolve, reject) => {
    const postData = `key=${IMGBB_API_KEY}&image=${encodeURIComponent(base64Image)}${name ? "&name=" + encodeURIComponent(name) : ""}`;

    const options = {
      hostname: "api.imgbb.com",
      path: "/1/upload",
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const response = JSON.parse(data);
          if (response.success && response.data && response.data.url) {
            resolve(response.data.url);
          } else {
            reject(
              new Error(
                `imgbb上传失败: ${response.error ? response.error.message : "未知错误"}`,
              ),
            );
          }
        } catch (e) {
          reject(new Error(`解析imgbb响应失败: ${e.message}`));
        }
      });
    });

    req.on("error", (e) => {
      reject(new Error(`imgbb请求失败: ${e.message}`));
    });

    req.write(postData);
    req.end();
  });
}

/**
 * 处理Markdown中的本地图片，上传并替换URL
 * @param {string} markdown - Markdown内容
 * @param {string} basePath - 本地图片的基础路径
 * @returns {Promise<string>} - 处理后的Markdown
 */
async function processMarkdownImages(markdown, basePath = ".") {
  // 匹配Markdown图片语法: ![alt](path)
  const imageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  const matches = [...markdown.matchAll(imageRegex)];

  let processedMarkdown = markdown;

  for (const match of matches) {
    const [fullMatch, alt, imagePath] = match;

    // 跳过已经是URL的图片
    if (imagePath.startsWith("http://") || imagePath.startsWith("https://")) {
      continue;
    }

    // 构建完整的本地路径
    const localPath = path.isAbsolute(imagePath)
      ? imagePath
      : path.join(basePath, imagePath);

    try {
      // 上传图片
      const imageUrl = await uploadToQiniu(localPath);

      // 替换Markdown中的路径
      processedMarkdown = processedMarkdown.replace(
        fullMatch,
        `![${alt}](${imageUrl})`,
      );

      console.log(`图片上传成功: ${imagePath} -> ${imageUrl}`);
    } catch (error) {
      console.error(`图片上传失败: ${imagePath}`, error.message);
    }
  }

  return processedMarkdown;
}

/**
 * 生成唯一的文件名
 * @param {string} prefix - 文件名前缀
 * @param {string} ext - 文件扩展名
 * @returns {string} - 唯一文件名
 */
function generateFileName(prefix = "image", ext = ".png") {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `wechat/${prefix}_${timestamp}_${random}${ext}`;
}

module.exports = {
  uploadToQiniu,
  uploadBufferToQiniu,
  processMarkdownImages,
  generateFileName,
};
