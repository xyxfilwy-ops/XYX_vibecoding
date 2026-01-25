/**
 * Markdown 转 HTML 转换器
 * 专为微信公众号优化，支持4种主题风格
 */

const { marked } = require("marked");
const juice = require("juice");
const hljs = require("highlight.js");

// 主题配置
// 排版规范：正文15px，行间距1.75，字间距1px，配色不超3种，避免纯黑
const themes = {
  professional: {
    name: "简约专业",
    primaryColor: "#2e6e9e", // 专业蓝
    titleColor: "#2e6e9e", // 标题色
    bgColor: "#ffffff",
    textColor: "#595959", // 正文色（避免纯黑）
    noteColor: "#888888", // 注释色
    codeBg: "#1e1e1e",
  },
  elegant: {
    name: "优雅文艺",
    primaryColor: "#2d5a27", // 墨绿
    titleColor: "#2d5a27",
    bgColor: "#fefef9",
    textColor: "#3f3f3f",
    noteColor: "#a5a5a5",
    codeBg: "#1e1e1e",
  },
  vibrant: {
    name: "活力橙",
    primaryColor: "#f79646", // 活力橙
    titleColor: "#f79646",
    bgColor: "#ffffff",
    textColor: "#545454",
    noteColor: "#888888",
    codeBg: "#1e1e1e",
  },
  dark: {
    name: "暗黑极客",
    primaryColor: "#3daad6", // 科技青
    titleColor: "#3daad6",
    bgColor: "#1a1a2e",
    textColor: "#e0e0e0",
    noteColor: "#b2b2b2",
    codeBg: "#0d0d1a",
  },
  cyberAwakening: {
    name: "赛博觉醒",
    primaryColor: "#e040fb", // 霓虹粉紫
    secondaryColor: "#00e5ff", // 赛博青
    accentColor: "#ffab40", // 暖橙（灯笼光）
    titleColor: "#e040fb",
    bgColor: "#0d0d1a", // 深邃黑紫
    textColor: "#e8e8f0",
    noteColor: "#a0a0b0",
    codeBg: "#1a1a2e",
    gradientStart: "#1a0a2e",
    gradientEnd: "#0d1a2e",
  },
};

// 生成主题CSS
// 排版规范：正文15px，行间距1.75，字间距1px，页边距16px，两端对齐，首行不缩进
function generateCSS(theme) {
  const t = themes[theme] || themes.professional;
  const isCyber = theme === "cyberAwakening";

  // 赛博觉醒主题的特殊样式
  const cyberExtras = isCyber
    ? `
    .article-container {
      background: linear-gradient(135deg, ${t.gradientStart} 0%, ${t.bgColor} 50%, ${t.gradientEnd} 100%);
    }
    h1 {
      background: linear-gradient(90deg, ${t.primaryColor}, ${t.secondaryColor});
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      border-bottom: 2px solid transparent;
      border-image: linear-gradient(90deg, ${t.primaryColor}, ${t.secondaryColor}) 1;
      text-shadow: 0 0 20px rgba(224, 64, 251, 0.3);
    }
    h2 {
      color: ${t.secondaryColor};
      text-shadow: 0 0 10px rgba(0, 229, 255, 0.2);
    }
    strong {
      background: linear-gradient(90deg, ${t.primaryColor}, ${t.accentColor});
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    blockquote {
      border-left: 4px solid ${t.accentColor};
      background: linear-gradient(90deg, rgba(255, 171, 64, 0.1), transparent);
      box-shadow: inset 0 0 20px rgba(255, 171, 64, 0.05);
    }
    img {
      border: 1px solid rgba(224, 64, 251, 0.3);
      box-shadow: 0 0 20px rgba(224, 64, 251, 0.2), 0 0 40px rgba(0, 229, 255, 0.1);
    }
    hr {
      background: linear-gradient(to right, transparent, ${t.primaryColor}, ${t.secondaryColor}, ${t.accentColor}, transparent);
      height: 2px;
    }
    .footnotes {
      border-top: 1px solid rgba(224, 64, 251, 0.3);
    }
  `
    : "";

  return `
    .article-container {
      max-width: 100%;
      padding: 16px;
      background-color: ${t.bgColor};
      color: ${t.textColor};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 15px;
      line-height: 1.75;
      letter-spacing: 1px;
      text-align: justify;
    }
    h1 {
      font-size: 20px;
      font-weight: bold;
      color: ${t.titleColor};
      margin: 25px 0 15px 0;
      padding-bottom: 8px;
      border-bottom: 2px solid ${t.primaryColor};
      text-align: center;
      letter-spacing: 1px;
    }
    h2 {
      font-size: 18px;
      font-weight: bold;
      color: ${t.titleColor};
      margin: 20px 0 12px 0;
      letter-spacing: 1px;
    }
    h3 {
      font-size: 17px;
      font-weight: bold;
      color: ${t.textColor};
      margin: 18px 0 10px 0;
      letter-spacing: 1px;
    }
    h4 {
      font-size: 16px;
      font-weight: bold;
      color: ${t.textColor};
      margin: 15px 0 8px 0;
      letter-spacing: 1px;
    }
    p {
      margin: 15px 0;
      font-size: 15px;
      line-height: 1.75;
    }
    strong {
      color: ${t.primaryColor};
      font-weight: bold;
    }
    em {
      font-style: normal;
      color: ${isCyber ? t.secondaryColor : t.primaryColor};
    }
    code {
      background-color: ${isCyber ? "rgba(224, 64, 251, 0.1)" : "rgba(0,0,0,0.05)"};
      padding: 2px 6px;
      border-radius: 3px;
      font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
      font-size: 13px;
      ${isCyber ? "color: " + t.secondaryColor + ";" : ""}
    }
    pre {
      background-color: ${t.codeBg};
      padding: 15px;
      border-radius: 8px;
      overflow-x: auto;
      margin: 15px 0;
      ${isCyber ? "border: 1px solid rgba(0, 229, 255, 0.2);" : ""}
    }
    pre code {
      background-color: transparent;
      padding: 0;
      color: #e0e0e0;
      font-size: 13px;
      line-height: 1.5;
    }
    blockquote {
      border-left: 4px solid ${t.primaryColor};
      padding: 10px 16px;
      margin: 15px 0;
      background-color: ${isCyber ? "rgba(224, 64, 251, 0.05)" : "rgba(0,0,0,0.03)"};
      color: ${t.textColor};
      font-size: 14px;
    }
    .list-item {
      margin: 10px 0;
      padding-left: 5px;
      font-size: 15px;
      line-height: 1.75;
    }
    .list-marker {
      color: ${isCyber ? t.accentColor : t.primaryColor};
      font-weight: bold;
      margin-right: 8px;
    }
    a, .link-text {
      color: ${isCyber ? t.secondaryColor : t.primaryColor};
      text-decoration: none;
    }
    img {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 20px auto;
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.1);
    }
    hr {
      border: none;
      height: 1px;
      background: linear-gradient(to right, transparent, ${t.primaryColor}, transparent);
      margin: 25px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 15px 0;
      font-size: 14px;
    }
    th {
      background-color: ${t.primaryColor};
      color: #ffffff;
      padding: 10px;
      text-align: left;
      font-weight: bold;
    }
    td {
      padding: 10px;
      border-bottom: 1px solid ${isCyber ? "rgba(224, 64, 251, 0.2)" : "rgba(0,0,0,0.1)"};
    }
    tr:nth-child(even) {
      background-color: ${isCyber ? "rgba(224, 64, 251, 0.05)" : "rgba(0,0,0,0.02)"};
    }
    .footnotes {
      margin-top: 30px;
      padding-top: 15px;
      border-top: 1px solid rgba(0,0,0,0.1);
      font-size: 12px;
      color: ${t.noteColor};
    }
    .footnote-item {
      margin: 5px 0;
      font-size: 12px;
    }
    .footnote-number {
      color: ${t.primaryColor};
      font-weight: bold;
    }
    ${cyberExtras}
  `;
}

// 收集链接用于生成脚注
let links = [];
let linkIndex = 0;

// 自定义渲染器
function createRenderer(theme) {
  const t = themes[theme] || themes.professional;
  links = [];
  linkIndex = 0;

  const renderer = new marked.Renderer();

  // 列表：使用section替代ul/ol/li
  renderer.list = function (body, ordered) {
    return body;
  };

  renderer.listitem = function (text) {
    linkIndex++;
    const marker = `<span class="list-marker">•</span>`;
    return `<section class="list-item">${marker}${text}</section>`;
  };

  // 链接：转换为脚注形式
  renderer.link = function (href, title, text) {
    links.push({ href, text });
    const index = links.length;
    return `<span class="link-text">${text}</span><sup style="color:${t.primaryColor}">[${index}]</sup>`;
  };

  // 图片：居中显示
  renderer.image = function (href, title, text) {
    const alt = text || title || "";
    return `<img src="${href}" alt="${alt}" />`;
  };

  // 代码块：语法高亮
  renderer.code = function (code, language) {
    let highlighted;
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(code, { language }).value;
    } else {
      highlighted = hljs.highlightAuto(code).value;
    }
    return `<pre><code class="hljs">${highlighted}</code></pre>`;
  };

  return renderer;
}

// 生成脚注区域
function generateFootnotes(theme) {
  if (links.length === 0) return "";

  const t = themes[theme] || themes.professional;
  let html = '<section class="footnotes"><p><strong>参考链接</strong></p>';

  links.forEach((link, index) => {
    html += `<section class="footnote-item"><span class="footnote-number">[${index + 1}]</span> ${link.text}: ${link.href}</section>`;
  });

  html += "</section>";
  return html;
}

/**
 * 将Markdown转换为微信公众号兼容的HTML
 * @param {string} markdown - Markdown内容
 * @param {string} theme - 主题: professional/elegant/vibrant/dark
 * @returns {string} - 内联样式的HTML
 */
function convertToWechatHTML(markdown, theme = "professional") {
  // 重置链接收集器
  links = [];
  linkIndex = 0;

  // 配置marked
  marked.setOptions({
    renderer: createRenderer(theme),
    gfm: true,
    breaks: true,
  });

  // 转换Markdown
  let html = marked.parse(markdown);

  // 添加脚注
  html += generateFootnotes(theme);

  // 包裹容器
  html = `<section class="article-container">${html}</section>`;

  // 生成完整HTML（含CSS）
  const css = generateCSS(theme);
  const fullHTML = `<style>${css}</style>${html}`;

  // 使用juice内联CSS
  let inlinedHTML = juice(fullHTML);

  // 移除换行符，防止微信渲染空行
  inlinedHTML = inlinedHTML.replace(/>\s*\n\s*</g, "><");

  // 移除style标签（已内联）
  inlinedHTML = inlinedHTML.replace(/<style>[\s\S]*?<\/style>/g, "");

  return inlinedHTML;
}

/**
 * 获取可用主题列表
 * @returns {Array} - 主题信息数组
 */
function getThemes() {
  return Object.keys(themes).map((key) => ({
    id: key,
    name: themes[key].name,
    primaryColor: themes[key].primaryColor,
    description:
      key === "professional"
        ? "适合技术文章"
        : key === "elegant"
          ? "适合散文随笔"
          : key === "vibrant"
            ? "适合营销活动"
            : "适合程序员文章",
  }));
}

module.exports = {
  convertToWechatHTML,
  getThemes,
  themes,
};
